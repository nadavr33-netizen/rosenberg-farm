// Admin reads and writes. Every caller must already have checked currentAdmin() (see src/app/api/admin/).
import { db, expireHolds, fix, nowIso } from "./db";
import { hashPassword, setPassword, type Admin } from "./auth";
import type { AdminData } from "@/components/admin/types";

type R = Record<string, unknown>;
export class AdminError extends Error {}
const bad = (m: string): never => { throw new AdminError(m); };

export async function loadAdminData(me: Admin): Promise<AdminData & { me: Admin }> {
  const d = db();
  await expireHolds(d);
  const [farm, areas, products, dists, stock, orders, items, admins] = await d.batch([
    d.prepare("SELECT * FROM farm_settings WHERE id = 1"),
    d.prepare("SELECT * FROM areas ORDER BY sort, name_he"),
    d.prepare("SELECT * FROM products ORDER BY sort, name_he"),
    d.prepare("SELECT * FROM distributions ORDER BY date DESC"),
    d.prepare("SELECT * FROM stock"),
    d.prepare("SELECT * FROM orders ORDER BY created_at DESC LIMIT 3000"),
    d.prepare(`SELECT oi.* FROM order_items oi WHERE oi.order_id IN (SELECT id FROM orders ORDER BY created_at DESC LIMIT 3000)`),
    d.prepare("SELECT email, name, phone, is_owner, added_at, password_hash IS NOT NULL AS has_password FROM admins ORDER BY added_at"),
  ]);
  const byOrder: Record<string, R[]> = {};
  for (const i of items.results as R[]) (byOrder[i.order_id as string] ??= []).push(fix(i, ["vat"]));
  return {
    me,
    farm: fix((farm.results as R[])[0], ["online_payments_enabled"]),
    areas: (areas.results as R[]).map((x) => fix(x, ["active"])),
    products: (products.results as R[]).map((x) => fix(x, ["vat", "active"])),
    dists: (dists.results as R[]).map((x) => fix(x, ["active"], ["area_ids"])),
    stock: stock.results as never,
    orders: (orders.results as R[]).map((o) => ({ ...fix<R>(o, ["sms_opt_in"]), order_items: byOrder[o.id as string] ?? [] })) as never,
    admins: (admins.results as R[]).map((x) => fix(x, ["is_owner", "has_password"])),
  };
}

// Columns an admin may set, per table, with how to store each value.
type Kind = "text" | "num" | "int" | "bool" | "json" | "date";
const COLS: Record<string, Record<string, Kind>> = {
  distributions: { type: "text", date: "date", time_label: "text", name_he: "text", name_en: "text", place_he: "text", place_en: "text",
    phone: "text", whatsapp: "text", area_ids: "json", active: "bool" },
  areas: { name_he: "text", name_en: "text", fee: "num", sort: "int", active: "bool" },
  products: { cat: "text", name_he: "text", name_en: "text", unit_he: "text", unit_en: "text", note_he: "text", note_en: "text",
    price: "num", vat: "bool", sort: "int", active: "bool" },
  farm_settings: { name_he: "text", name_en: "text", addr_he: "text", addr_en: "text", dealer_no: "text", contact_phone: "text",
    bank_benef_he: "text", bank_benef_en: "text", bank_name_he: "text", bank_name_en: "text", bank_branch: "text", bank_account: "text",
    transfer_hold_hours: "int", online_payments_enabled: "bool" },
};
const PREFIX: Record<string, string> = { distributions: "d", areas: "a", products: "p" };

function values(table: string, input: unknown) {
  const cols = COLS[table] ?? bad("unknown table");
  const v = (input && typeof input === "object" ? input : {}) as R;
  const out: [string, unknown][] = [];
  for (const [k, kind] of Object.entries(cols)) {
    if (!(k in v)) continue;
    const x = v[k];
    if (kind === "text") out.push([k, String(x ?? "").trim().slice(0, 500)]);
    else if (kind === "date") out.push([k, /^\d{4}-\d{2}-\d{2}$/.test(String(x)) ? String(x) : bad("bad date")]);
    else if (kind === "num") out.push([k, Number.isFinite(Number(x)) ? Math.round(Number(x) * 100) / 100 : bad(`bad ${k}`)]);
    else if (kind === "int") out.push([k, Number.isInteger(Number(x)) ? Number(x) : bad(`bad ${k}`)]);
    else if (kind === "bool") out.push([k, x ? 1 : 0]);
    else if (kind === "json") out.push([k, JSON.stringify(Array.isArray(x) ? x.map(String) : [])]);
  }
  return out;
}

const STATUSES = ["await", "paid", "closed", "cancelled"];
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Runs one admin action. Returns extra data for the browser, if any. */
export async function runAction(me: Admin, action: string, a: R): Promise<R> {
  const d = db();
  switch (action) {
    case "setStatus": {
      const status = String(a.status);
      if (!STATUSES.includes(status)) bad("bad status");
      const now = nowIso();
      await d.prepare(`UPDATE orders SET status = ?1,
          paid_at = CASE WHEN ?1 = 'paid' AND paid_at IS NULL THEN ?2 ELSE paid_at END,
          closed_at = CASE WHEN ?1 = 'closed' THEN ?2 ELSE closed_at END,
          hold_until = CASE WHEN ?1 = 'cancelled' THEN hold_until ELSE NULL END
        WHERE id = ?3`).bind(status, now, String(a.id)).run();
      return {};
    }
    case "setInvoice":
      await d.prepare("UPDATE orders SET invoice_no = ? WHERE id = ?").bind(String(a.invoice_no ?? "").trim().slice(0, 60), String(a.id)).run();
      return {};
    case "setStock": {
      const n = Number(a.allocated);
      if (!Number.isInteger(n) || n < 0) bad("bad amount");
      await d.prepare(`INSERT INTO stock (distribution_id, product_id, allocated) VALUES (?, ?, ?)
        ON CONFLICT (distribution_id, product_id) DO UPDATE SET allocated = excluded.allocated`)
        .bind(String(a.distribution_id), String(a.product_id), n).run();
      return {};
    }
    case "save": {
      const table = String(a.table);
      if (!PREFIX[table]) bad("unknown table");
      const v = values(table, a.values);
      if (!v.length) bad("nothing to save");
      if (a.id) {
        await d.prepare(`UPDATE ${table} SET ${v.map(([k]) => `${k} = ?`).join(", ")} WHERE id = ?`).bind(...v.map(([, x]) => x), String(a.id)).run();
        return { id: a.id };
      }
      const id = PREFIX[table] + crypto.randomUUID().replace(/-/g, "").slice(0, 8);
      await d.prepare(`INSERT INTO ${table} (id, ${v.map(([k]) => k).join(", ")}) VALUES (?, ${v.map(() => "?").join(", ")})`)
        .bind(id, ...v.map(([, x]) => x)).run();
      return { id };
    }
    case "remove": {
      const table = String(a.table);
      if (!PREFIX[table]) bad("unknown table");
      try {
        await d.prepare(`DELETE FROM ${table} WHERE id = ?`).bind(String(a.id)).run();
        return { archived: false };
      } catch (e) {
        // Orders still point at it: hide it from customers instead.
        if (!String((e as Error).message).includes("FOREIGN KEY")) throw e;
        await d.prepare(`UPDATE ${table} SET active = 0 WHERE id = ?`).bind(String(a.id)).run();
        return { archived: true };
      }
    }
    case "saveFarm": {
      const v = values("farm_settings", a.values);
      await d.prepare(`UPDATE farm_settings SET ${[...v.map(([k]) => `${k} = ?`), "updated_at = ?"].join(", ")} WHERE id = 1`)
        .bind(...v.map(([, x]) => x), nowIso()).run();
      return {};
    }
    case "addAdmin": {
      const email = String(a.email ?? "").trim().toLowerCase();
      const pw = String(a.password ?? "");
      if (!EMAIL.test(email)) bad("bad email");
      if (pw.length < 8) bad("password_short");
      await d.prepare("INSERT INTO admins (email, name, phone, password_hash) VALUES (?, ?, ?, ?)")
        .bind(email, String(a.name ?? "").trim().slice(0, 120), String(a.phone ?? "").trim().slice(0, 40), await hashPassword(pw)).run();
      return {};
    }
    case "resetAdminPassword": {
      // The owner can give any admin a new password; others only their own (setMyPassword).
      if (!me.is_owner) bad("owner_only");
      const pw = String(a.password ?? "");
      if (pw.length < 8) bad("password_short");
      await setPassword(String(a.email), pw);
      await d.prepare("DELETE FROM sessions WHERE email = ?").bind(String(a.email)).run();
      return {};
    }
    case "removeAdmin": {
      const email = String(a.email ?? "");
      if (email === me.email) bad("cannot remove yourself");
      await d.prepare("DELETE FROM admins WHERE email = ?").bind(email).run();
      return {};
    }
    case "setMyPassword": {
      const pw = String(a.password ?? "");
      if (pw.length < 8) bad("password_short");
      await setPassword(me.email, pw);
      return {};
    }
    default:
      return bad("unknown action");
  }
}

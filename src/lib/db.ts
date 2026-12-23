// Server-only database access (Cloudflare D1). Customers reach the data only through
// getCatalog, getOrder and placeOrder; prices, fees and stock are checked here, never trusted from the browser.
import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { D1Database } from "@cloudflare/workers-types";
import type { Catalog, OrderView } from "./types";

export function db(): D1Database {
  return getCloudflareContext().env.DB;
}

type R = Record<string, unknown>;
export const r2 = (n: number) => Math.round(n * 100) / 100;
export const nowIso = () => new Date().toISOString();
/** Today's date in Israel, 'YYYY-MM-DD'. */
export const todayIL = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(new Date());

/** SQLite stores booleans as 0/1 and arrays as JSON text; turn them back into JS values. */
export function fix<T>(row: R, bools: string[] = [], json: string[] = []): T {
  const out: R = { ...row };
  for (const k of bools) if (k in out) out[k] = Boolean(out[k]);
  for (const k of json) if (k in out) { try { out[k] = JSON.parse(String(out[k] ?? "[]")); } catch { out[k] = []; } }
  return out as T;
}

/** Bank-transfer orders not paid in time give their stock back. */
export async function expireHolds(d = db()) {
  await d.prepare("UPDATE orders SET status = 'cancelled' WHERE status = 'await' AND hold_until IS NOT NULL AND hold_until < ?")
    .bind(nowIso()).run();
}

const FARM_PUBLIC = `name_he, name_en, addr_he, addr_en, contact_phone, dealer_no, bank_benef_he, bank_benef_en,
  bank_name_he, bank_name_en, bank_branch, bank_account, transfer_hold_hours, online_payments_enabled`;

/** Everything the shop needs. Stock is sent capped at 20 so exact counts stay private. */
export async function getCatalog(): Promise<Catalog> {
  const d = db();
  await expireHolds(d);
  const [farm, areas, products, dists, avail] = await d.batch([
    d.prepare(`SELECT ${FARM_PUBLIC} FROM farm_settings WHERE id = 1`),
    d.prepare("SELECT id, name_he, name_en, fee FROM areas WHERE active = 1 ORDER BY sort, name_he"),
    d.prepare(`SELECT id, cat, name_he, name_en, unit_he, unit_en, note_he, note_en, price, vat, image_path
      FROM products WHERE active = 1 ORDER BY sort, name_he`),
    d.prepare(`SELECT id, type, date, time_label, name_he, name_en, place_he, place_en, phone, area_ids
      FROM distributions WHERE active = 1 AND date >= ? ORDER BY date, time_label`).bind(todayIL()),
    d.prepare(`SELECT s.distribution_id, s.product_id,
        MIN(20, MAX(0, s.allocated - COALESCE(x.qty, 0))) AS n
      FROM stock s JOIN products p ON p.id = s.product_id AND p.active = 1
      LEFT JOIN sold x ON x.distribution_id = s.distribution_id AND x.product_id = s.product_id
      WHERE s.allocated > 0`),
  ]);
  const byDist: Record<string, Record<string, number>> = {};
  for (const a of avail.results as R[]) (byDist[a.distribution_id as string] ??= {})[a.product_id as string] = Number(a.n);
  return {
    farm: fix((farm.results as R[])[0], ["online_payments_enabled"]),
    areas: areas.results as never,
    products: (products.results as R[]).map((p) => fix(p, ["vat"])),
    distributions: (dists.results as R[]).map((x) => ({ ...fix<R>(x, [], ["area_ids"]), avail: byDist[x.id as string] ?? {} })) as never,
  };
}

/** The farm details shown on an order page. */
export async function getFarmPublic() {
  const row = await db().prepare(`SELECT ${FARM_PUBLIC} FROM farm_settings WHERE id = 1`).first<R>();
  return row ? fix<Catalog["farm"]>(row, ["online_payments_enabled"]) : null;
}

/** A customer's own order, for the confirmation page (needs the private token from the order link). */
export async function getOrder(orderNo: string, token: string): Promise<OrderView | null> {
  const d = db();
  await expireHolds(d);
  const o = await d.prepare(`SELECT id, order_no, status, pay_method, lang, cust_name, address, city, subtotal, delivery_fee, total,
      vat_amount, invoice_no, hold_until, created_at, area_id, distribution_id
    FROM orders WHERE order_no = ? AND public_token = ?`).bind(orderNo, token).first<R>();
  if (!o) return null;
  const [area, dist, items] = await d.batch([
    d.prepare("SELECT name_he, name_en FROM areas WHERE id = ?").bind(o.area_id ?? ""),
    d.prepare(`SELECT type, date, time_label, name_he, name_en, place_he, place_en, phone, whatsapp
      FROM distributions WHERE id = ?`).bind(o.distribution_id),
    d.prepare(`SELECT qty, unit_price, vat, name_he, name_en, unit_he, unit_en FROM order_items
      WHERE order_id = ? ORDER BY name_he`).bind(o.id),
  ]);
  const { id: _id, area_id: _a, distribution_id: _d, ...rest } = o;
  return {
    ...rest,
    area: ((area.results as R[])[0] as never) ?? null,
    distribution: (dist.results as R[])[0] as never,
    items: (items.results as R[]).map((i) => fix(i, ["vat"])),
  } as unknown as OrderView;
}

export class OrderError extends Error {}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const s = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);

/** Place an order. Throws OrderError with a code the shop understands (out_of_stock, details_required, …). */
export async function placeOrder(payload: R): Promise<{ order_no: string; token: string }> {
  const d = db();
  await expireHolds(d);
  const fail = (code: string): never => { throw new OrderError(code); };
  const cust = (payload.customer && typeof payload.customer === "object" ? payload.customer : {}) as R;

  const fs = await d.prepare("SELECT transfer_hold_hours, online_payments_enabled FROM farm_settings WHERE id = 1").first<R>();
  if (!fs) fail("not_configured");
  const pay = String(payload.pay_method ?? "");
  if (!["bit", "paybox", "transfer"].includes(pay)) fail("bad_payment_method");
  if (pay !== "transfer" && !fs!.online_payments_enabled) fail("payment_method_unavailable");

  const dist = await d.prepare("SELECT id, type, date, area_ids FROM distributions WHERE id = ? AND active = 1")
    .bind(String(payload.distribution_id ?? "")).first<R>();
  if (!dist || String(dist.date) < todayIL()) fail("distribution_unavailable");

  let areaId: string | null = null, fee = 0;
  if (dist!.type === "delivery") {
    areaId = String(payload.area_id ?? "");
    const a = await d.prepare("SELECT fee FROM areas WHERE id = ? AND active = 1").bind(areaId).first<R>();
    const allowed = fix<{ area_ids: string[] }>(dist!, [], ["area_ids"]).area_ids;
    if (!a || !allowed.includes(areaId)) fail("area_unavailable");
    fee = Number(a!.fee);
    if (!s(cust.address, 200) || !s(cust.city, 80)) fail("address_required");
  }
  if (!s(cust.name, 120) || !s(cust.phone, 40) || !EMAIL.test(s(cust.email, 160))) fail("details_required");

  const wanted = Object.entries((payload.items && typeof payload.items === "object" ? payload.items : {}) as R)
    .map(([pid, q]) => [pid, Number(q)] as const)
    .filter(([, q]) => Number.isInteger(q) && q > 0);
  if (!wanted.length) fail("empty_order");
  if (wanted.length > 50 || wanted.some(([, q]) => q > 1000)) fail("bad_quantity");

  const ids = wanted.map(([pid]) => pid);
  const { results: prods } = await d.prepare(`SELECT p.id, p.price, p.vat, p.name_he, p.name_en, p.unit_he, p.unit_en,
      COALESCE(st.allocated, 0) - COALESCE(x.qty, 0) AS left_qty
    FROM products p
    LEFT JOIN stock st ON st.product_id = p.id AND st.distribution_id = ?1
    LEFT JOIN sold x ON x.product_id = p.id AND x.distribution_id = ?1
    WHERE p.active = 1 AND p.id IN (${ids.map((_, i) => `?${i + 2}`).join(",")})`).bind(dist!.id, ...ids).all<R>();
  const P = Object.fromEntries(prods.map((p) => [p.id as string, p]));

  let sub = 0, taxable = 0;
  for (const [pid, q] of wanted) {
    const p = P[pid];
    if (!p) fail(`product_unavailable:${pid}`);
    if (Number(p.left_qty) < q) fail(`out_of_stock:${pid}`);
    sub += Number(p.price) * q;
    if (p.vat) taxable += Number(p.price) * q;
  }
  taxable += fee;
  const id = crypto.randomUUID(), token = crypto.randomUUID();
  const hours = pay === "transfer" ? Number(fs!.transfer_hold_hours) : 0.5;
  const hold = new Date(Date.now() + hours * 3600_000).toISOString();

  const insertOrder = d.prepare(`INSERT INTO orders (id, seq, order_no, public_token, distribution_id, area_id, status, pay_method,
      cust_name, cust_phone, cust_email, address, city, notes, biz_name, biz_id, sms_opt_in, lang,
      subtotal, delivery_fee, total, vat_amount, hold_until, created_at)
    SELECT ?1, n, 'RF-' || n, ?2, ?3, ?4, 'await', ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21
    FROM (SELECT COALESCE(MAX(seq), 1000) + 1 AS n FROM orders)
    RETURNING order_no`).bind(
    id, token, dist!.id, areaId, pay,
    s(cust.name, 120), s(cust.phone, 40), s(cust.email, 160).toLowerCase(),
    s(cust.address, 200), s(cust.city, 80), String(cust.notes ?? "").slice(0, 500),
    s(cust.biz_name, 120), s(cust.biz_id, 20), cust.sms_opt_in === true ? 1 : 0,
    payload.lang === "en" ? "en" : "he",
    r2(sub), r2(fee), r2(sub + fee), r2(taxable - taxable / 1.18), hold, nowIso(),
  );
  const insertItems = wanted.map(([pid, q]) => {
    const p = P[pid];
    return d.prepare(`INSERT INTO order_items (order_id, product_id, qty, unit_price, vat, name_he, name_en, unit_he, unit_en)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(id, pid, q, p.price, p.vat ? 1 : 0, p.name_he, p.name_en, p.unit_he, p.unit_en);
  });

  // One transaction: if the stock trigger fires (someone took the last box a moment ago), nothing is saved.
  try {
    const [res] = await d.batch([insertOrder, ...insertItems]);
    return { order_no: String((res.results as R[])[0].order_no), token };
  } catch (e) {
    if (String((e as Error).message).includes("out_of_stock")) fail("out_of_stock");
    throw e;
  }
}

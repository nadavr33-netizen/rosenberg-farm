// Admin sign-in: email + password, checked against public `admins` rows. Sessions are random tokens in an
// HttpOnly cookie; only their SHA-256 is stored, so a leaked database can't be used to sign in.
import { cookies, headers } from "next/headers";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { db, nowIso } from "./db";

export const COOKIE = "rf_admin";
const SESSION_DAYS = 30;
const ITER = 100_000; // the most PBKDF2 iterations Cloudflare Workers allow
const MAX_FAILS = 8; // per email per 15 minutes

const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

async function pbkdf2(password: string, salt: Uint8Array<ArrayBuffer>, iter: number) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iter }, key, 256));
}

/** Format: pbkdf2$<iterations>$<salt b64>$<hash b64>. scripts/set-password.mjs writes the same format. */
export async function hashPassword(password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${ITER}$${b64(salt)}$${b64(await pbkdf2(password, salt, ITER))}`;
}

async function verifyPassword(password: string, stored: string | null) {
  const [kind, iter, salt, want] = (stored || "").split("$");
  if (kind !== "pbkdf2" || !salt || !want) return false;
  const got = await pbkdf2(password, unb64(salt), Number(iter));
  const w = unb64(want);
  if (got.length !== w.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got[i] ^ w[i];
  return diff === 0;
}

const sha256 = async (s: string) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));

export type Admin = { email: string; name: string; is_owner: boolean };

/** Returns "ok", "bad" (wrong email or password) or "locked" (too many tries). Sets the session cookie on "ok". */
export async function signIn(emailRaw: string, password: string): Promise<"ok" | "bad" | "locked"> {
  const email = emailRaw.trim().toLowerCase().slice(0, 160);
  if (await tooManyFails(email)) return "locked";

  const row = await db().prepare("SELECT password_hash FROM admins WHERE email = ?").bind(email).first<{ password_hash: string | null }>();
  // Hash even when the email is unknown, so timing doesn't reveal which emails are admins.
  const ok = await verifyPassword(password, row?.password_hash ?? "pbkdf2$100000$AAAAAAAAAAAAAAAAAAAAAA==$AAAA");
  if (!row || !ok) { await recordFail(email); return "bad"; }

  await startSession(email);
  return "ok";
}

async function tooManyFails(email: string) {
  const since = new Date(Date.now() - 15 * 60_000).toISOString();
  const r = await db().prepare("SELECT COUNT(*) AS n FROM login_failures WHERE email = ? AND at > ?").bind(email, since).first<{ n: number }>();
  return (r?.n ?? 0) >= MAX_FAILS;
}
async function recordFail(email: string) {
  const d = db();
  await d.batch([
    d.prepare("INSERT INTO login_failures (email, at) VALUES (?, ?)").bind(email, nowIso()),
    d.prepare("DELETE FROM login_failures WHERE at < ?").bind(new Date(Date.now() - 86_400_000).toISOString()),
  ]);
}

async function startSession(email: string) {
  const d = db();
  const token = b64(crypto.getRandomValues(new Uint8Array(32))).replace(/[+/=]/g, (c) => ({ "+": "-", "/": "_", "=": "" })[c]!);
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await d.batch([
    d.prepare("INSERT INTO sessions (token_hash, email, expires_at) VALUES (?, ?, ?)").bind(await sha256(token), email, expires.toISOString()),
    d.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(nowIso()),
    d.prepare("DELETE FROM login_failures WHERE email = ?").bind(email),
  ]);
  (await cookies()).set(COOKIE, token, { httpOnly: true, secure: true, sameSite: "lax", path: "/", expires });
}

/**
 * First sign-in for the owner: sets their password using the SETUP_CODE secret from the Cloudflare dashboard.
 * Works only while the owner has no password yet, so the code is useless afterwards.
 * Returns "ok", "bad" (wrong code or email), "done" (owner already has a password), "locked" or "no_code" (secret not set).
 */
export async function setupOwner(emailRaw: string, code: string, password: string): Promise<"ok" | "bad" | "done" | "locked" | "no_code" | "short"> {
  const email = emailRaw.trim().toLowerCase().slice(0, 160);
  const want = String(getCloudflareContext().env.SETUP_CODE ?? "");
  if (want.length < 8) return "no_code";
  if (password.length < 8) return "short";
  if (await tooManyFails(email)) return "locked";
  const owner = await db().prepare("SELECT password_hash FROM admins WHERE email = ? AND is_owner = 1").bind(email).first<{ password_hash: string | null }>();
  const codeOk = (await sha256(code.trim())) === (await sha256(want.trim())); // compare digests, not the secret itself
  if (!owner || !codeOk) { await recordFail(email); return "bad"; }
  if (owner.password_hash) return "done";
  const r = await db().prepare("UPDATE admins SET password_hash = ? WHERE email = ? AND password_hash IS NULL")
    .bind(await hashPassword(password), email).run();
  if (!r.meta.changes) return "done";
  await startSession(email);
  return "ok";
}

export async function signOut() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await db().prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256(token)).run();
  jar.delete(COOKIE);
}

/** The signed-in admin, or null. */
export async function currentAdmin(): Promise<Admin | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const row = await db().prepare(`SELECT a.email, a.name, a.is_owner FROM sessions s JOIN admins a ON a.email = s.email
    WHERE s.token_hash = ? AND s.expires_at > ?`).bind(await sha256(token), nowIso()).first<{ email: string; name: string; is_owner: number }>();
  return row ? { email: row.email, name: row.name, is_owner: Boolean(row.is_owner) } : null;
}

/** Refuse admin writes sent from another site (on top of the SameSite cookie). */
export async function sameOrigin() {
  const h = await headers();
  const origin = h.get("origin");
  if (!origin) return true; // same-origin fetch from older browsers; the SameSite=Lax cookie still applies
  try { return new URL(origin).host === h.get("host"); } catch { return false; }
}

export async function setPassword(email: string, password: string) {
  await db().prepare("UPDATE admins SET password_hash = ? WHERE email = ?").bind(await hashPassword(password), email).run();
}

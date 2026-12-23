import { NextResponse } from "next/server";
import { currentAdmin, sameOrigin, type Admin } from "@/lib/auth";
import { AdminError } from "@/lib/admin";

/** Runs fn for a signed-in admin; answers 401/403 otherwise, and turns errors into { error }. */
export async function asAdmin(fn: (me: Admin) => Promise<unknown>, write = true) {
  if (write && !(await sameOrigin())) return NextResponse.json({ error: "bad_origin" }, { status: 403 });
  const me = await currentAdmin();
  if (!me) return NextResponse.json({ error: "signed_out" }, { status: 401 });
  try {
    return NextResponse.json((await fn(me)) ?? {});
  } catch (e) {
    const msg = String((e as Error).message || e);
    if (!(e instanceof AdminError)) console.error("admin action failed", e);
    // Database guards (stock below sold, owner protection) come back as readable messages.
    const clean = msg.replace(/^.*?D1_ERROR:\s*/, "").replace(/:?\s*SQLITE_[A-Z_]+.*$/s, "").trim();
    return NextResponse.json({ error: clean || "error" }, { status: 400 });
  }
}

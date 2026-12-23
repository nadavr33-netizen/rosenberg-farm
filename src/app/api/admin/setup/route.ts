import { NextResponse } from "next/server";
import { sameOrigin, setupOwner } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** The owner's first password, using the SETUP_CODE secret. See setupOwner in src/lib/auth.ts. */
export async function POST(req: Request) {
  if (!(await sameOrigin())) return NextResponse.json({ error: "bad_origin" }, { status: 403 });
  const { email, code, password } = (await req.json().catch(() => ({}))) as Record<string, string | undefined>;
  const r = await setupOwner(String(email ?? ""), String(code ?? ""), String(password ?? ""));
  return NextResponse.json(r === "ok" ? { ok: true } : { error: r }, { status: r === "ok" ? 200 : 400 });
}

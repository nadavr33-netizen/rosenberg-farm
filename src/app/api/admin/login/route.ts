import { NextResponse } from "next/server";
import { sameOrigin, signIn } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!(await sameOrigin())) return NextResponse.json({ error: "bad_origin" }, { status: 403 });
  const { email, password } = (await req.json().catch(() => ({}))) as { email?: string; password?: string };
  if (!email || !password) return NextResponse.json({ error: "bad" }, { status: 400 });
  const r = await signIn(email, password);
  return NextResponse.json(r === "ok" ? { ok: true } : { error: r }, { status: r === "ok" ? 200 : r === "locked" ? 429 : 401 });
}

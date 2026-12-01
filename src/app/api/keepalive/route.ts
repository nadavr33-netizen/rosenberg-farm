import { NextResponse } from "next/server";
import { configured, serverClient } from "@/lib/supabase";

export const dynamic = "force-dynamic";

/**
 * Called once a day by Vercel Cron (see vercel.json). Running a small query keeps
 * the free Supabase project from pausing after a week without visitors.
 */
export async function GET() {
  if (!configured) return NextResponse.json({ ok: false, reason: "not configured" }, { status: 503 });
  const { error } = await serverClient().rpc("get_catalog");
  return NextResponse.json({ ok: !error, at: new Date().toISOString() }, { status: error ? 502 : 200 });
}

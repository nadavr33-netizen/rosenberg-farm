import { NextResponse } from "next/server";
import { OrderError, placeOrder } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let payload: Record<string, unknown>;
  try { payload = await req.json(); } catch { return NextResponse.json({ error: "bad_request" }, { status: 400 }); }
  try {
    return NextResponse.json(await placeOrder(payload));
  } catch (e) {
    if (e instanceof OrderError) return NextResponse.json({ error: e.message }, { status: 409 });
    console.error("place order failed", e);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}

import { runAction } from "@/lib/admin";
import { asAdmin } from "../guard";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { action?: string; args?: Record<string, unknown> };
  return asAdmin((me) => runAction(me, String(body.action ?? ""), body.args ?? {}));
}

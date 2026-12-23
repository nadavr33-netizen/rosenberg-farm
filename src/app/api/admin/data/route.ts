import { loadAdminData } from "@/lib/admin";
import { asAdmin } from "../guard";

export const dynamic = "force-dynamic";

export async function GET() {
  return asAdmin((me) => loadAdminData(me), false);
}

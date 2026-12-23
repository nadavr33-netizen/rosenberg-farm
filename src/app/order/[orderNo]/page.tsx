import OrderPage from "@/components/OrderPage";
import { getFarmPublic, getOrder } from "@/lib/db";
import type { OrderView } from "@/lib/types";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function Order({ params, searchParams }: {
  params: Promise<{ orderNo: string }>;
  searchParams: Promise<{ t?: string }>;
}) {
  const { orderNo } = await params;
  const { t } = await searchParams;
  let order: OrderView | null = null;
  let farm = null;
  if (t && UUID.test(t)) {
    [order, farm] = await Promise.all([getOrder(decodeURIComponent(orderNo), t), getFarmPublic()]);
  }
  return <OrderPage order={order} farm={farm as never} />;
}

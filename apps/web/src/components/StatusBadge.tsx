import { orderStatusLabel, type OrderStatus } from "@remeras/shared";
import { STATUS_STYLES } from "../lib/orders";

export function StatusBadge({ status, pickup = false }: { status: OrderStatus; pickup?: boolean }) {
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLES[status]}`}>{orderStatusLabel(status, pickup)}</span>;
}

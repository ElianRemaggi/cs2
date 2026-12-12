import { ORDER_STATUS_LABELS, type OrderStatus } from "@remeras/shared";
import { STATUS_STYLES } from "../lib/orders";

export function StatusBadge({ status }: { status: OrderStatus }) {
  return <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLES[status]}`}>{ORDER_STATUS_LABELS[status]}</span>;
}

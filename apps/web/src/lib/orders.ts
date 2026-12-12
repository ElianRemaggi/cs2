import type { Design, OrderStatus, PriceBreakdown } from "@remeras/shared";

export type OrderShipping = {
  optionId: string;
  name: string;
  address?: { street: string; number: string; apartment?: string; city: string; province: string; postalCode: string };
};

export const STATUS_STYLES: Record<OrderStatus, string> = {
  PENDING_PAYMENT: "bg-amber-500/15 text-amber-300",
  PAID: "bg-emerald-500/15 text-emerald-300",
  IN_PRODUCTION: "bg-sky-500/15 text-sky-300",
  SHIPPED: "bg-violet-500/15 text-violet-300",
  DELIVERED: "bg-zinc-500/20 text-zinc-300",
  CANCELLED: "bg-red-500/15 text-red-300",
};

export const formatAddress = (a: NonNullable<OrderShipping["address"]>) =>
  `${a.street} ${a.number}${a.apartment ? ` ${a.apartment}` : ""}, ${a.city}, ${a.province} (${a.postalCode})`;

export const formatDate = (iso: string) =>
  new Date(iso).toLocaleString("es-AR", { dateStyle: "medium", timeStyle: "short" });

export type TrackedOrder = {
  id: number;
  status: OrderStatus;
  createdAt: string;
  paidAt: string | null;
  customerName: string;
  shipping: OrderShipping;
  shippingCost: number;
  itemsTotal: number;
  total: number;
  trackingCode: string | null;
  canPay: boolean;
  items: { id: number; product: { name: string; slug: string }; design: Design; size: string; quantity: number; unitPrice: number; price: PriceBreakdown }[];
};

import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { priceItem, PricingError, ZONE_LABELS, type CheckoutInput, type ShippingOption } from "@remeras/shared";
import { api, ApiError, money, type PrintTier, type Product } from "../lib/api";
import { cart, useCart, type CartItem } from "../lib/cart";

type OrderCreated = { id: number; trackingToken: string; total: number; paymentUrl: string | null };

const field = "w-full rounded border border-zinc-700 bg-zinc-950 px-3 py-2";

export function CartPage() {
  const items = useCart();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const products = useQuery({ queryKey: ["products"], queryFn: () => api<Product[]>("/products") });
  const tiers = useQuery({ queryKey: ["print-tiers"], queryFn: () => api<PrintTier[]>("/print-tiers") });
  const shipping = useQuery({ queryKey: ["shipping-options"], queryFn: () => api<ShippingOption[]>("/shipping-options") });
  const config = useQuery({ queryKey: ["checkout-config"], queryFn: () => api<{ mercadoPago: boolean }>("/checkout/config") });

  const [customer, setCustomer] = useState({ name: "", email: "", phone: "" });
  const [optionId, setOptionId] = useState<string>();
  const [address, setAddress] = useState({ street: "", number: "", apartment: "", city: "", province: "", postalCode: "" });
  const [notes, setNotes] = useState("");

  const checkout = useMutation({
    mutationFn: (input: CheckoutInput) => api<OrderCreated>("/orders", { method: "POST", json: input }),
    onSuccess: (order) => {
      cart.clear();
      if (order.paymentUrl) window.location.assign(order.paymentUrl);
      else navigate(`/pedido/${order.trackingToken}`);
    },
    // Puede haber cambiado un precio, un talle o una opción de envío: se muestra lo actual
    onError: () => {
      for (const key of ["products", "print-tiers", "shipping-options"]) queryClient.invalidateQueries({ queryKey: [key] });
    },
  });

  if (!items.length) {
    return (
      <div className="mx-auto max-w-md space-y-3 py-16 text-center">
        <h1 className="text-2xl font-bold">Tu carrito está vacío</h1>
        <Link to="/disenar" className="inline-block rounded bg-accent px-4 py-2 font-semibold text-zinc-950">Diseñar una remera</Link>
      </div>
    );
  }

  const priced = items.map((item) => {
    const product = products.data?.find((p) => p.id === item.design.productId);
    if (product && (!product.sizes.includes(item.size) || !product.colors.some((c) => c.hex.toLowerCase() === item.design.color.toLowerCase()))) {
      return { item, product, price: undefined, invalid: true };
    }
    try {
      return { item, product, price: product && tiers.data ? priceItem(product.basePrice, item.design.layers, tiers.data, item.quantity, product.zones) : undefined };
    } catch (err) {
      if (err instanceof PricingError) return { item, product, price: undefined, invalid: true };
      throw err;
    }
  });
  const unavailable = products.data && priced.some((p) => !p.product || p.invalid);
  const option = shipping.data?.find((o) => o.id === optionId);
  const itemsTotal = priced.reduce((sum, p) => sum + (p.price?.total ?? 0), 0);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!option) return;
    checkout.mutate({
      customer,
      shipping: {
        optionId: option.id,
        ...(option.needsAddress ? { address: { ...address, apartment: address.apartment || undefined } } : {}),
      },
      notes: notes || undefined,
      expectedTotal: itemsTotal + option.price,
      items: items.map((i) => ({ design: i.design, size: i.size, quantity: i.quantity })),
    });
  }

  const apiError = checkout.error instanceof ApiError ? checkout.error : undefined;
  const fieldError = (path: string) => apiError?.fields?.[path]?.[0];

  return (
    <form onSubmit={submit} className="grid gap-8 lg:grid-cols-[1fr_380px]">
      <section className="space-y-3">
        <h1 className="text-2xl font-bold">Carrito</h1>
        {unavailable && <p className="text-sm text-amber-400">Alguna prenda ya no está disponible o cambió: quitála para continuar.</p>}
        <ul className="space-y-3">
          {priced.map(({ item, product, price }) => (
            <CartRow key={item.id} item={item} unavailable={!!products.data && (!product || !price)} total={price?.total} unit={price?.unit} />
          ))}
        </ul>
        <Link to="/disenar" className="inline-block text-sm text-accent underline">+ Diseñar otra prenda</Link>
      </section>

      <aside className="space-y-5">
        <section className="space-y-3 rounded-lg border border-zinc-800 p-4">
          <h2 className="font-semibold">Tus datos</h2>
          <input required placeholder="Nombre y apellido" autoComplete="name" className={field}
            value={customer.name} onChange={(e) => setCustomer({ ...customer, name: e.target.value })} />
          <input required type="email" placeholder="Email" autoComplete="email" className={field}
            value={customer.email} onChange={(e) => setCustomer({ ...customer, email: e.target.value })} />
          <input required type="tel" placeholder="Teléfono (WhatsApp)" autoComplete="tel" className={field}
            value={customer.phone} onChange={(e) => setCustomer({ ...customer, phone: e.target.value })} />
        </section>

        <section className="space-y-2 rounded-lg border border-zinc-800 p-4">
          <h2 className="font-semibold">Entrega</h2>
          {shipping.data?.map((o) => (
            <label key={o.id} className={`flex cursor-pointer items-start gap-2 rounded border p-2 text-sm ${o.id === optionId ? "border-accent" : "border-zinc-800"}`}>
              <input type="radio" name="shipping" required checked={o.id === optionId} onChange={() => setOptionId(o.id)} className="mt-1" />
              <span className="flex-1">
                <span className="block">{o.name}</span>
                {o.description && <span className="block text-xs text-zinc-500">{o.description}</span>}
              </span>
              <span>{o.price ? money(o.price) : "Gratis"}</span>
            </label>
          ))}
          {option?.needsAddress && (
            <div className="grid grid-cols-6 gap-2 pt-2">
              <input required placeholder="Calle" autoComplete="address-line1" className={`${field} col-span-4`}
                value={address.street} onChange={(e) => setAddress({ ...address, street: e.target.value })} />
              <input required placeholder="Número" className={`${field} col-span-2`}
                value={address.number} onChange={(e) => setAddress({ ...address, number: e.target.value })} />
              <input placeholder="Piso / depto" className={`${field} col-span-2`}
                value={address.apartment} onChange={(e) => setAddress({ ...address, apartment: e.target.value })} />
              <input required placeholder="Localidad" autoComplete="address-level2" className={`${field} col-span-4`}
                value={address.city} onChange={(e) => setAddress({ ...address, city: e.target.value })} />
              <input required placeholder="Provincia" autoComplete="address-level1" className={`${field} col-span-4`}
                value={address.province} onChange={(e) => setAddress({ ...address, province: e.target.value })} />
              <input required placeholder="CP" autoComplete="postal-code" className={`${field} col-span-2`}
                value={address.postalCode} onChange={(e) => setAddress({ ...address, postalCode: e.target.value })} />
            </div>
          )}
          <textarea placeholder="Notas para el pedido (opcional)" rows={2} maxLength={500} className={field}
            value={notes} onChange={(e) => setNotes(e.target.value)} />
        </section>

        <section className="space-y-1 rounded-lg border border-zinc-800 p-4 text-sm">
          <div className="flex justify-between text-zinc-400"><span>Prendas</span><span>{money(itemsTotal)}</span></div>
          <div className="flex justify-between text-zinc-400"><span>Envío</span><span>{option ? (option.price ? money(option.price) : "Gratis") : "—"}</span></div>
          <div className="flex justify-between border-t border-zinc-800 pt-1 text-lg font-semibold"><span>Total</span><span>{money(itemsTotal + (option?.price ?? 0))}</span></div>
          {checkout.error && (
            <div className="pt-2 text-sm text-red-400" role="alert">
              <p>{checkout.error.message}</p>
              {["customer.name", "customer.email", "customer.phone", "shipping.address.postalCode"].map((f) => fieldError(f) && <p key={f}>{fieldError(f)}</p>)}
            </div>
          )}
          <button
            disabled={checkout.isPending || !!unavailable || !products.data || !tiers.data}
            className="mt-3 w-full rounded bg-accent px-3 py-2.5 font-semibold text-zinc-950 disabled:opacity-50"
          >
            {checkout.isPending ? "Creando pedido…" : config.data?.mercadoPago ? "Pagar con Mercado Pago" : "Confirmar pedido"}
          </button>
          {config.data && !config.data.mercadoPago && (
            <p className="pt-1 text-xs text-zinc-500">El pago online todavía no está habilitado: te contactamos para coordinar el pago.</p>
          )}
        </section>
      </aside>
    </form>
  );
}

function CartRow({ item, unavailable, total, unit }: { item: CartItem; unavailable: boolean; total?: number; unit?: number }) {
  const zones = [...new Set(item.design.layers.map((l) => ZONE_LABELS[l.zone]))].join(", ");
  return (
    <li className={`flex gap-3 rounded-lg border p-3 ${unavailable ? "border-amber-500/60" : "border-zinc-800"}`}>
      {item.preview ? (
        <img src={item.preview} alt="" className="h-28 w-24 shrink-0 rounded bg-zinc-900 object-cover" />
      ) : (
        <div className="h-28 w-24 shrink-0 rounded" style={{ backgroundColor: item.design.color }} />
      )}
      <div className="min-w-0 flex-1 space-y-1 text-sm">
        <p className="font-medium">{item.productName}</p>
        <p className="text-zinc-400">{item.colorName} · Talle {item.size}</p>
        <p className="text-zinc-400">{item.design.layers.length} sticker{item.design.layers.length === 1 ? "" : "s"} · {zones}</p>
        <div className="flex items-center gap-2 pt-1">
          <button type="button" aria-label="Restar uno" onClick={() => cart.setQuantity(item.id, item.quantity - 1)}
            className="h-7 w-7 rounded border border-zinc-700">−</button>
          <span className="w-6 text-center" aria-label="Cantidad">{item.quantity}</span>
          <button type="button" aria-label="Sumar uno" onClick={() => cart.setQuantity(item.id, item.quantity + 1)}
            className="h-7 w-7 rounded border border-zinc-700">+</button>
          <button type="button" onClick={() => cart.remove(item.id)} className="ml-3 text-xs text-zinc-400 underline hover:text-red-400">Quitar</button>
        </div>
      </div>
      <div className="text-right text-sm">
        {unavailable ? <span className="text-amber-400">No disponible</span> : total !== undefined && (
          <>
            <p className="font-semibold">{money(total)}</p>
            {item.quantity > 1 && unit !== undefined && <p className="text-xs text-zinc-500">{money(unit)} c/u</p>}
          </>
        )}
      </div>
    </li>
  );
}

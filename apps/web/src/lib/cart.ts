import { useSyncExternalStore } from "react";
import { z } from "zod";
import { designSchema, MAX_CART_ITEMS, MAX_QUANTITY } from "@remeras/shared";

const KEY = "remeras:carrito";

const cartItemSchema = z.object({
  id: z.string(),
  productName: z.string(),
  productSlug: z.string(),
  colorName: z.string(),
  design: designSchema,
  size: z.string(),
  quantity: z.number().int().min(1).max(MAX_QUANTITY),
  /** Miniatura JPEG (data URL) del render 3D al agregarla */
  preview: z.string().optional(),
});
export type CartItem = z.infer<typeof cartItemSchema>;

let items: CartItem[] = read();
const listeners = new Set<() => void>();

function read(): CartItem[] {
  try {
    const parsed = z.array(cartItemSchema).safeParse(JSON.parse(localStorage.getItem(KEY) ?? "[]"));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

function write(next: CartItem[]) {
  items = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // sin espacio: se guarda sin miniaturas
    localStorage.setItem(KEY, JSON.stringify(next.map(({ preview: _, ...rest }) => rest)));
  }
  listeners.forEach((l) => l());
}

// Otra pestaña modificó el carrito
window.addEventListener("storage", (e) => {
  if (e.key === KEY) {
    items = read();
    listeners.forEach((l) => l());
  }
});

export const cart = {
  add(item: Omit<CartItem, "id">) {
    if (items.length >= MAX_CART_ITEMS) throw new Error(`El carrito admite hasta ${MAX_CART_ITEMS} prendas distintas.`);
    write([...items, { ...item, id: crypto.randomUUID().slice(0, 8) }]);
  },
  setQuantity(id: string, quantity: number) {
    write(items.map((i) => (i.id === id ? { ...i, quantity: Math.min(MAX_QUANTITY, Math.max(1, quantity)) } : i)));
  },
  remove(id: string) {
    write(items.filter((i) => i.id !== id));
  },
  clear() {
    write([]);
  },
};

export function useCart() {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => items,
  );
}

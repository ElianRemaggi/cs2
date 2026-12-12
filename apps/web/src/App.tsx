import { lazy, Suspense } from "react";
import { Link, NavLink, Route, Routes } from "react-router";
import { GalleryPage } from "./pages/GalleryPage";
import { AdminLoginPage } from "./pages/AdminLoginPage";
import { AdminPage } from "./pages/AdminPage";
import { AdminOrderPage } from "./pages/AdminOrderPage";
import { CartPage } from "./pages/CartPage";
import { OrderPage } from "./pages/OrderPage";
import { useCart } from "./lib/cart";

// three.js pesa ~1 MB: se carga solo al entrar al editor
const DesignPage = lazy(() => import("./pages/DesignPage").then((m) => ({ default: m.DesignPage })));

export function App() {
  const cartItems = useCart();
  const cartCount = cartItems.reduce((sum, i) => sum + i.quantity, 0);
  return (
    <div className="min-h-screen">
      <header className="border-b border-zinc-800">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Link to="/" className="text-lg font-bold">
            Remeras <span className="text-accent">CS2</span>
          </Link>
          <nav className="flex gap-4 text-sm text-zinc-400">
            <NavLink to="/disenar" className={({ isActive }) => (isActive ? "text-zinc-100" : "")}>
              Diseñar
            </NavLink>
            <NavLink to="/" end className={({ isActive }) => (isActive ? "text-zinc-100" : "")}>
              Galería
            </NavLink>
            <NavLink to="/carrito" className={({ isActive }) => (isActive ? "text-zinc-100" : "")}>
              Carrito{cartCount ? <span className="ml-1 rounded-full bg-accent px-1.5 text-xs font-semibold text-zinc-950">{cartCount}</span> : null}
            </NavLink>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">
        <Suspense fallback={<p className="text-zinc-400">Cargando…</p>}>
        <Routes>
          <Route path="/" element={<GalleryPage />} />
          <Route path="/disenar" element={<DesignPage />} />
          <Route path="/disenar/:slug" element={<DesignPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/admin/login" element={<AdminLoginPage />} />
          <Route path="/admin/pedidos/:id" element={<AdminOrderPage />} />
          <Route path="/carrito" element={<CartPage />} />
          <Route path="/pedido/:token" element={<OrderPage />} />
          <Route path="*" element={<p className="text-zinc-400">Página no encontrada.</p>} />
        </Routes>
        </Suspense>
      </main>
    </div>
  );
}

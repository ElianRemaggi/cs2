import { lazy, Suspense } from "react";
import { Link, NavLink, Route, Routes } from "react-router";
import { GalleryPage } from "./pages/GalleryPage";
import { HomePage } from "./pages/HomePage";
import { AdminLoginPage } from "./pages/AdminLoginPage";
import { AdminPage } from "./pages/AdminPage";
import { AdminOrderPage } from "./pages/AdminOrderPage";
import { CartPage } from "./pages/CartPage";
import { OrderPage } from "./pages/OrderPage";
import { CatalogPage } from "./pages/CatalogPage";
import { CatalogItemPage } from "./pages/CatalogItemPage";
import { AdminCatalogPage } from "./pages/AdminCatalogPage";
import { AdminBatchPage } from "./pages/AdminBatchPage";
import { useCart } from "./lib/cart";
import { useAdmin } from "./lib/admin";

// three.js pesa ~1 MB: se carga solo al entrar al editor
const DesignPage = lazy(() => import("./pages/DesignPage").then((m) => ({ default: m.DesignPage })));

export function App() {
  const cartItems = useCart();
  const cartCount = cartItems.reduce((sum, i) => sum + i.quantity, 0);
  const admin = useAdmin();
  return (
    <div className="min-h-screen">
      <header className="border-b border-zinc-800 print:hidden">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <Link to="/" className="text-lg font-bold">
            Remeras <span className="text-accent">CS2</span>
          </Link>
          <nav className="flex gap-4 text-sm text-zinc-400">
            <NavLink to="/catalogo" className={({ isActive }) => (isActive ? "text-zinc-100" : "")}>
              Catálogo
            </NavLink>
            <NavLink to="/disenar" className={({ isActive }) => (isActive ? "text-zinc-100" : "")}>
              Diseñar
            </NavLink>
            <NavLink to="/galeria" className={({ isActive }) => (isActive ? "text-zinc-100" : "")}>
              Galería
            </NavLink>
            <NavLink to="/carrito" className={({ isActive }) => (isActive ? "text-zinc-100" : "")}>
              Carrito{cartCount ? <span className="ml-1 rounded-full bg-accent px-1.5 text-xs font-semibold text-zinc-950">{cartCount}</span> : null}
            </NavLink>
            {admin.data && (
              <NavLink to="/admin" className={({ isActive }) => `font-semibold ${isActive ? "text-accent" : "text-accent/80"}`}>
                Admin
              </NavLink>
            )}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">
        <Suspense fallback={<p className="text-zinc-400">Cargando…</p>}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/galeria" element={<GalleryPage />} />
          <Route path="/disenar" element={<DesignPage />} />
          <Route path="/disenar/:slug" element={<DesignPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/admin/login" element={<AdminLoginPage />} />
          <Route path="/admin/pedidos/:id" element={<AdminOrderPage />} />
          <Route path="/admin/tandas/:id" element={<AdminBatchPage />} />
          <Route path="/admin/catalogo/:id" element={<AdminCatalogPage />} />
          <Route path="/catalogo" element={<CatalogPage />} />
          <Route path="/catalogo/:slug" element={<CatalogItemPage />} />
          <Route path="/carrito" element={<CartPage />} />
          <Route path="/pedido/:token" element={<OrderPage />} />
          <Route path="*" element={<p className="text-zinc-400">Página no encontrada.</p>} />
        </Routes>
        </Suspense>
      </main>
      {!admin.data && (
        <footer className="mx-auto max-w-6xl px-4 pb-6 text-right text-xs text-zinc-600">
          <Link to="/admin/login" className="hover:text-zinc-400">Acceso administrador</Link>
        </footer>
      )}
    </div>
  );
}

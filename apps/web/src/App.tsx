import { lazy, Suspense } from "react";
import { Link, NavLink, Route, Routes } from "react-router";
import { GalleryPage } from "./pages/GalleryPage";
import { AdminLoginPage } from "./pages/AdminLoginPage";
import { AdminPage } from "./pages/AdminPage";

// three.js pesa ~1 MB: se carga solo al entrar al editor
const DesignPage = lazy(() => import("./pages/DesignPage").then((m) => ({ default: m.DesignPage })));

export function App() {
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
          <Route path="*" element={<p className="text-zinc-400">Página no encontrada.</p>} />
        </Routes>
        </Suspense>
      </main>
    </div>
  );
}

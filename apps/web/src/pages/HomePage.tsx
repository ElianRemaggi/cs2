import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { api, money, type Product } from "../lib/api";
import type { CatalogCard } from "../lib/catalog";

const FEATURED = 4;

/** Página principal: presenta la tienda, muestra remeras del catálogo e invita a diseñar la propia. */
export function HomePage() {
  const catalog = useQuery({ queryKey: ["catalog"], queryFn: () => api<CatalogCard[]>("/catalog") });
  const products = useQuery({ queryKey: ["products"], queryFn: () => api<Product[]>("/products") });
  const items = catalog.data ?? [];
  const featured = items.slice(0, FEATURED);
  const collage = items.filter((i) => i.cover).slice(0, 3);
  const minPrice = products.data?.length ? Math.min(...products.data.map((p) => p.basePrice)) : undefined;

  return (
    <div className="space-y-16 pb-8">
      {/* Portada */}
      <section className="grid items-center gap-10 pt-4 lg:grid-cols-[1.1fr_1fr]">
        <div className="space-y-6">
          <p className="text-sm font-semibold uppercase tracking-widest text-accent">Remeras de Counter-Strike</p>
          <h1 className="text-4xl font-black leading-tight sm:text-5xl">
            Tu jugada favorita,<br />
            <span className="text-accent">estampada.</span>
          </h1>
          <p className="max-w-xl text-lg text-zinc-300">
            Remeras con stickers, skins y grafitis de CS2. Elegí una de las que ya armamos o diseñá la tuya
            pieza por pieza: frente, espalda y mangas, con vista 3D antes de pedirla.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link to="/disenar" className="rounded-lg bg-accent px-5 py-3 font-semibold text-zinc-950 hover:brightness-110">
              Diseñá la tuya
            </Link>
            <Link to="/catalogo" className="rounded-lg border border-zinc-700 px-5 py-3 font-semibold hover:border-accent hover:text-accent">
              Ver catálogo
            </Link>
          </div>
          {minPrice !== undefined && (
            <p className="text-sm text-zinc-400">Remeras desde {money(minPrice)} + estampas según el tamaño.</p>
          )}
        </div>

        {collage.length > 0 && (
          <div className="relative mx-auto grid w-full max-w-md grid-cols-2 gap-3">
            {collage.map((item, i) => (
              <Link
                key={item.id}
                to={`/catalogo/${item.slug}`}
                className={`group overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900 ${i === 0 ? "row-span-2" : ""}`}
              >
                <img src={item.cover!} alt={item.name} className={`h-full w-full transition duration-300 group-hover:scale-105 ${i === 0 ? "object-contain" : "object-cover"}`} />
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Destacadas del catálogo */}
      {featured.length > 0 && (
        <section className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-2xl font-bold">Listas para pedir</h2>
              <p className="text-zinc-400">Diseños armados por nosotros. Si querés, cambiales lo que quieras antes de comprar.</p>
            </div>
            <Link to="/catalogo" className="text-sm text-accent hover:underline">Ver todo el catálogo →</Link>
          </div>
          <ul className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {featured.map((item) => (
              <li key={item.id}>
                <Link to={`/catalogo/${item.slug}`} className="group block space-y-2">
                  <div className="relative aspect-[4/5] overflow-hidden rounded-lg bg-zinc-900">
                    {item.cover ? (
                      <>
                        <img src={item.cover} alt={item.name} loading="lazy"
                          className={`h-full w-full object-cover transition duration-300 ${item.alt ? "group-hover:opacity-0" : "group-hover:scale-105"}`} />
                        {item.alt && (
                          <img src={item.alt} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover opacity-0 transition duration-300 group-hover:opacity-100" />
                        )}
                      </>
                    ) : (
                      <div className="flex h-full items-center justify-center text-sm text-zinc-500">Sin foto</div>
                    )}
                  </div>
                  <div>
                    <p className="font-medium group-hover:text-accent">{item.name}</p>
                    <p className="text-sm text-zinc-400">{item.product.name} · <span className="text-zinc-200">{money(item.price)}</span></p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Diseñá la tuya */}
      <section className="overflow-hidden rounded-2xl border border-accent/30 bg-gradient-to-br from-accent/15 via-zinc-900 to-zinc-950 p-6 sm:p-10">
        <div className="grid gap-8 lg:grid-cols-[1fr_1.2fr] lg:items-center">
          <div className="space-y-4">
            <h2 className="text-3xl font-black">Diseñá la tuya</h2>
            <p className="text-zinc-300">
              Armá una remera que no tenga nadie más. Tenés miles de imágenes del juego para combinar como quieras,
              y ves cómo queda en 3D mientras la armás.
            </p>
            <Link to="/disenar" className="inline-block rounded-lg bg-accent px-5 py-3 font-semibold text-zinc-950 hover:brightness-110">
              Empezar a diseñar
            </Link>
          </div>
          <ol className="grid gap-4 sm:grid-cols-3">
            {[
              { n: "1", title: "Elegí la prenda", text: "Remera clásica u oversize, en el color y talle que quieras." },
              { n: "2", title: "Sumá tus imágenes", text: "Stickers, skins, agentes, grafitis de los mapas y más. Movelas, rotalas y agrandalas." },
              { n: "3", title: "Mirala en 3D y pedila", text: "Girá la remera para ver frente, espalda y mangas. Comprás sin crear una cuenta." },
            ].map((step) => (
              <li key={step.n} className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-sm font-bold text-zinc-950">{step.n}</span>
                <p className="font-semibold">{step.title}</p>
                <p className="text-sm text-zinc-400">{step.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Prendas */}
      {products.data && products.data.length > 0 && (
        <section className="space-y-5">
          <div>
            <h2 className="text-2xl font-bold">Nuestras prendas</h2>
            <p className="text-zinc-400">Elegí el corte y empezá a diseñar sobre él.</p>
          </div>
          <ul className="grid gap-4 sm:grid-cols-2">
            {products.data.map((product) => (
              <li key={product.id} className="flex flex-col justify-between gap-4 rounded-xl border border-zinc-800 bg-zinc-900/50 p-5">
                <div className="space-y-1">
                  <h3 className="text-lg font-semibold">{product.name}</h3>
                  {product.description && <p className="text-sm text-zinc-400">{product.description}</p>}
                  <p className="text-sm text-zinc-400">
                    Talles {product.sizes.join(", ")} · {product.colors.length} colores
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-1" aria-hidden="true">
                    {product.colors.slice(0, 10).map((c) => (
                      <span key={c.hex} title={c.name} className="h-4 w-4 rounded-full border border-zinc-700" style={{ backgroundColor: c.hex }} />
                    ))}
                  </div>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-zinc-300">Desde <strong className="text-zinc-100">{money(product.basePrice)}</strong></span>
                  <Link to={`/disenar/${product.slug}`} className="rounded border border-zinc-700 px-3 py-1.5 text-sm hover:border-accent hover:text-accent">
                    Diseñar →
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Galería */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-zinc-800 p-5">
        <div>
          <h2 className="font-semibold">¿Buscás una imagen en particular?</h2>
          <p className="text-sm text-zinc-400">Recorré la galería completa: skins, stickers, agentes, grafitis de mapas y más.</p>
        </div>
        <Link to="/galeria" className="rounded border border-zinc-700 px-3 py-2 text-sm hover:border-accent hover:text-accent">
          Ir a la galería →
        </Link>
      </section>
    </div>
  );
}

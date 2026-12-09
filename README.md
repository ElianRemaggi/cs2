# Remeras CS2

Tienda de remeras personalizadas con imágenes de Counter-Strike 2. El cliente elige prenda, color y talle, pega imágenes de la galería en frente, espalda y mangas (editor 3D), paga con Mercado Pago y el admin recibe los archivos listos para imprimir.

Estado: **fase 1 (base)** — índice de imágenes, galería, productos y rangos de impresión de ejemplo, login de admin.

## Estructura

```
apps/api         Express 5 + Prisma 7 (Postgres). Índice de imágenes, proxy/caché, catálogo, admin
apps/web         React 19 + Vite + Tailwind 4
packages/shared  Esquemas zod del diseño, cálculo de precio y conversión cm↔px (front y back)
scripts/         clone-repos.js: clona las fuentes de datos en la carpeta superior
```

Las imágenes salen de [CSGO-API](https://github.com/ByMykel/CSGO-API) (nombres, rareza, URL) y de [counter-strike-image-tracker](https://github.com/ByMykel/counter-strike-image-tracker) (archivos locales). Al arrancar, la API indexa ambos en la tabla `source_images`. Cada imagen se sirve desde `/api/images/:id/file` en PNG; las remotas se descargan una vez y quedan en caché en `STORAGE_DIR`.

## Desarrollo

Requiere Node.js 24+ y Docker.

```sh
npm run repos          # clona CSGO-API y el rastreador al lado del proyecto
npm install
npm run db:up          # Postgres de desarrollo en 127.0.0.1:5434
cp apps/api/.env.example apps/api/.env
npm run db:migrate -w @remeras/api
npm run db:seed -w @remeras/api
npm run dev            # API :4100, web http://localhost:5175
npm test               # tests de packages/shared
```

## Producción

```sh
cp .env.example .env   # completar secretos, admin y túnel
docker compose up -d --build
docker compose logs -f app
```

Compose levanta `db`, `app` (API + web en el puerto 3000, publicado solo en `127.0.0.1:${APP_PORT}`) y `cloudflared`, que publica la app en el dominio del túnel. Al arrancar, la app aplica migraciones y un seed idempotente (admin, rangos de impresión y productos de ejemplo).

Los precios y las zonas de los productos de ejemplo son provisorios: se reemplazan por los reales desde el admin (fase 5).

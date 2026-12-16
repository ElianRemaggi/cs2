# Remeras CS2

Tienda de remeras personalizadas con imágenes de Counter-Strike 2. El cliente elige prenda, color y talle, pega imágenes de la galería en frente, espalda y mangas (editor 3D), paga con Mercado Pago y el admin recibe los archivos listos para imprimir.

Estado: tienda con editor 3D, catálogo, carrito, pedidos y planchas de impresión. Falta Andreani.

## Estructura

```
apps/api         Express 5 + Prisma 7 (Postgres). Índice de imágenes, proxy/caché, catálogo, admin
apps/web         React 19 + Vite + Tailwind 4
packages/shared  Esquemas zod del diseño, cálculo de precio y conversión cm↔px (front y back)
scripts/         clone-repos.js: clona las fuentes de datos en la carpeta superior
```

Las imágenes salen de [CSGO-API](https://github.com/ByMykel/CSGO-API) (nombres, rareza, URL) y de [counter-strike-image-tracker](https://github.com/ByMykel/counter-strike-image-tracker) (archivos locales). Al arrancar, la API indexa ambos en la tabla `source_images`. Cada imagen se sirve desde `/api/images/:id/file` en PNG; las remotas se descargan una vez y quedan en caché en `STORAGE_DIR`.

## Impresión

En `/admin` se marcan pedidos pagados y **Armar plancha** crea una tanda. El worker (`apps/api/src/worker.ts`) la procesa:

1. Agranda las imágenes chicas con Real-ESRGAN en CPU (`apps/api/models`, ×4 o ×16) y guarda el resultado en `STORAGE_DIR/cache/upscaled`.
2. Arma cada zona con las medidas del editor. Las imágenes que se tocan salen en una pieza; las demás, separadas.
3. Acomoda las piezas en planchas PNG transparentes a 300 dpi (58 × hasta 500 cm, configurable en el admin) en `STORAGE_DIR/print/<tanda>`.

Los modelos se convirtieron a ONNX con `scripts/export-onnx.py`.

## Emails

Con `RESEND_API_KEY` y `EMAIL_FROM` en `.env` se le avisa al cliente cuando entra el pedido, se confirma el pago y se envía (o está listo para retirar). Se anotan en `order_emails` y se reintentan solos; en cada pedido del admin se ve el estado y se pueden reenviar.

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
npm run worker -w @remeras/api   # en otra terminal: procesa las tandas de impresión
npm test               # tests de packages/shared
```

## Producción

```sh
cp .env.example .env   # completar secretos, admin y túnel
docker compose up -d --build
docker compose logs -f app
```

Compose levanta `db`, `app` (API + web en el puerto 3000, publicado solo en `127.0.0.1:${APP_PORT}`), `worker` (planchas de impresión) y `cloudflared`, que publica la app en el dominio del túnel. Al arrancar, la app aplica migraciones y un seed idempotente (admin, rangos de impresión y productos de ejemplo).

Los precios, talles, colores y opciones de entrega iniciales son de ejemplo: se cambian desde `/admin`. Las zonas de impresión se definen en `apps/api/src/seed.ts`.

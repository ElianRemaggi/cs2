# ---------- build: compila shared + api + web ----------
FROM node:24-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends openssl && rm -rf /var/lib/apt/lists/*
WORKDIR /app
# prisma.config.ts exige DATABASE_URL incluso para `prisma generate`
ENV DATABASE_URL=postgresql://build:build@localhost:5432/build
# El reescalado corre en CPU: no hace falta bajar las librerías de CUDA (~300 MB)
ENV ONNXRUNTIME_NODE_INSTALL=skip

COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/prisma.config.ts apps/api/
COPY apps/api/prisma apps/api/prisma
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN npm ci

COPY . .
RUN npm run build && npm prune --omit=dev \
  && rm -rf node_modules/onnxruntime-node/bin/napi-v*/darwin node_modules/onnxruntime-node/bin/napi-v*/win32

# ---------- runtime ----------
FROM node:24-slim
# fontconfig y DejaVu: etiquetas de las planchas de impresión
RUN apt-get update && apt-get install -y --no-install-recommends openssl fontconfig fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production \
    PORT=3000 \
    WEB_DIST=/app/apps/web/dist \
    DATA_DIR=/data \
    STORAGE_DIR=/storage \
    ORT_DISABLE_TELEMETRY=1
WORKDIR /app
COPY --from=build --chown=node:node /app /app
RUN mkdir -p /storage && chown node:node /storage
WORKDIR /app/apps/api
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s \
  CMD node -e "fetch('http://localhost:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Al arrancar: migraciones pendientes, seed idempotente (admin, rangos, productos de ejemplo) y servidor
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/seed.js && exec node dist/index.js"]

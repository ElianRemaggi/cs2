import path from "node:path";
import express from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { env, isProd } from "./env";
import { authRouter } from "./routes/auth";
import { imagesRouter } from "./routes/images";
import { catalogRouter } from "./routes/catalog";
import { ordersRouter } from "./routes/orders";
import { webhooksRouter } from "./routes/webhooks";
import { adminRouter } from "./routes/admin";
import { errorHandler, notFoundHandler } from "./middleware/error";

export function createApp() {
  const app = express();

  // Detrás del túnel de Cloudflare: confiar en X-Forwarded-* (IP real para rate limit)
  if (isProd) app.set("trust proxy", 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          "script-src": ["'self'", "https://static.cloudflareinsights.com"],
          "connect-src": ["'self'", "https://cloudflareinsights.com"],
          "form-action": ["'self'", "https://www.mercadopago.com.ar"],
          "img-src": ["'self'", "data:", "blob:"],
        },
      },
    }),
  );
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.use("/api/auth", authRouter);
  app.use("/api/images", imagesRouter);
  app.use("/api", catalogRouter);
  app.use("/api", ordersRouter);
  app.use("/api/webhooks", webhooksRouter);
  app.use("/api/admin", adminRouter);

  app.use("/api", notFoundHandler);

  // En producción la misma app sirve el frontend compilado (SPA)
  if (env.WEB_DIST) {
    const dist = path.resolve(env.WEB_DIST);
    app.use(express.static(dist, { index: false, maxAge: "1y", immutable: true }));
    app.use((req, res, next) => {
      if (req.method !== "GET" && req.method !== "HEAD") return next();
      res.setHeader("Cache-Control", "no-cache");
      res.sendFile(path.join(dist, "index.html"));
    });
  }

  app.use(errorHandler);

  return app;
}

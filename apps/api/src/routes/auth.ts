import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { prisma } from "../db";
import { DUMMY_HASH, clearAuthCookie, setAuthCookie, verifyPassword } from "../lib/auth";
import { unauthorized } from "../lib/http";
import { requireAdmin } from "../middleware/auth";

export const authRouter = Router();

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Demasiados intentos, probá en unos minutos" },
});

const loginSchema = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1) });

authRouter.post("/login", limiter, async (req, res) => {
  const { email, password } = loginSchema.parse(req.body);
  const admin = await prisma.adminUser.findUnique({ where: { email } });
  const ok = await verifyPassword(password, admin?.passwordHash ?? DUMMY_HASH);
  if (!admin || !ok) throw unauthorized("Email o contraseña incorrectos");
  setAuthCookie(res, { sub: admin.id });
  res.json({ id: admin.id, email: admin.email });
});

authRouter.post("/logout", (_req, res) => {
  clearAuthCookie(res);
  res.status(204).end();
});

authRouter.get("/me", requireAdmin, (req, res) => {
  res.json(req.admin);
});

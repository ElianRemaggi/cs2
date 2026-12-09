import type { NextFunction, Request, Response } from "express";
import { prisma } from "../db";
import { COOKIE_NAME, verifyToken } from "../lib/auth";
import { unauthorized } from "../lib/http";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      admin?: { id: number; email: string };
    }
  }
}

/** Exige sesión de administrador; se relee de la base para que borrar un admin tenga efecto inmediato. */
export async function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  const token = req.cookies?.[COOKIE_NAME];
  const payload = token ? verifyToken(token) : null;
  if (!payload) throw unauthorized();
  const admin = await prisma.adminUser.findUnique({ where: { id: payload.sub } });
  if (!admin) throw unauthorized();
  req.admin = { id: admin.id, email: admin.email };
  next();
}

import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { PricingError } from "@remeras/shared";
import { Prisma } from "../db";
import { HttpError } from "../lib/http";

export function notFoundHandler(_req: Request, res: Response) {
  res.status(404).json({ error: "Ruta no encontrada" });
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    // Campos con su ruta completa ("customer.email") para mostrarlos junto a cada input
    const fields: Record<string, string[]> = {};
    for (const issue of err.issues) (fields[issue.path.join(".")] ??= []).push(issue.message);
    res.status(400).json({ error: "Revisá los datos ingresados", fields });
    return;
  }
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  if (err instanceof PricingError) {
    res.status(400).json({ error: err.message });
    return;
  }
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
    res.status(409).json({ error: "Ya existe un registro con esos datos" });
    return;
  }
  console.error(err);
  res.status(500).json({ error: "Error interno" });
}

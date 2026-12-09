import type { CookieOptions, Response } from "express";
import jwt from "jsonwebtoken";
import bcrypt from "bcryptjs";
import { env, isProd } from "../env";

export const COOKIE_NAME = "admin_token";
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000; // 7 días

export type TokenPayload = { sub: number };

export function signToken(payload: TokenPayload): string {
  return jwt.sign(payload, env.JWT_SECRET, { expiresIn: "7d" });
}

export function verifyToken(token: string): TokenPayload | null {
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET);
    if (typeof decoded === "string" || typeof decoded.sub !== "number") return null;
    return { sub: decoded.sub };
  } catch {
    return null;
  }
}

const cookieOptions: CookieOptions = { httpOnly: true, secure: isProd, sameSite: "lax", path: "/" };

export function setAuthCookie(res: Response, payload: TokenPayload) {
  res.cookie(COOKIE_NAME, signToken(payload), { ...cookieOptions, maxAge: MAX_AGE_MS });
}

export function clearAuthCookie(res: Response) {
  res.clearCookie(COOKIE_NAME, cookieOptions);
}

export const hashPassword = (plain: string) => bcrypt.hash(plain, 10);
export const verifyPassword = (plain: string, hash: string) => bcrypt.compare(plain, hash);

/** Hash de relleno para que el login tarde lo mismo exista o no el usuario. */
export const DUMMY_HASH = bcrypt.hashSync("dummy-password-for-timing", 10);

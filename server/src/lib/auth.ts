import type { CookieOptions, Response } from "express";
import jwt from "jsonwebtoken";
import { env, isProd } from "../env.js";

export const AUTH_COOKIE = "ca_session";
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

// The website calls the API through the same origin (Vite proxy locally, a Vercel rewrite in
// production), so the cookie is first-party and SameSite=Lax is enough.
const cookieOptions: CookieOptions = {
  httpOnly: true,
  secure: isProd,
  sameSite: "lax",
  path: "/",
  maxAge: MAX_AGE_MS,
};

export function signSession(userId: string): string {
  return jwt.sign({ sub: userId }, env.JWT_SECRET, { expiresIn: "30d" });
}

export function verifySession(token: string): string | null {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET);
    return typeof payload === "object" && typeof payload.sub === "string" ? payload.sub : null;
  } catch {
    return null;
  }
}

export function setSessionCookie(res: Response, userId: string) {
  res.cookie(AUTH_COOKIE, signSession(userId), cookieOptions);
}

export function clearSessionCookie(res: Response) {
  const { maxAge: _ignored, ...rest } = cookieOptions;
  res.clearCookie(AUTH_COOKIE, rest);
}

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

/** `v` is the user's session version: "Log out everywhere" bumps it, which invalidates older sessions. */
export function signSession(userId: string, version = 0): string {
  return jwt.sign({ sub: userId, v: version }, env.JWT_SECRET, { algorithm: "HS256", expiresIn: "30d" });
}

export function verifySession(token: string): { userId: string; version: number } | null {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ["HS256"] });
    if (typeof payload !== "object" || typeof payload.sub !== "string") return null;
    if (payload.aud !== undefined) return null; // app tokens never work as the website cookie
    return { userId: payload.sub, version: typeof payload.v === "number" ? payload.v : 0 };
  } catch {
    return null;
  }
}

export function setSessionCookie(res: Response, user: { id: string; sessionVersion: number }) {
  res.cookie(AUTH_COOKIE, signSession(user.id, user.sessionVersion), cookieOptions);
}

export function clearSessionCookie(res: Response) {
  const { maxAge: _ignored, ...rest } = cookieOptions;
  res.clearCookie(AUTH_COOKIE, rest);
}

// ---- Phone app (Flutter) sessions: sent as `Authorization: Bearer <token>` ----

const APP_AUDIENCE = "codeatlas-app";

/** A session for the phone app. Same `v` rule as the cookie, so "Log out everywhere" ends it too. */
export function signAppSession(userId: string, version = 0): string {
  return jwt.sign({ sub: userId, v: version }, env.JWT_SECRET, { algorithm: "HS256", expiresIn: "90d", audience: APP_AUDIENCE });
}

export function verifyAppSession(token: string): { userId: string; version: number } | null {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ["HS256"], audience: APP_AUDIENCE });
    if (typeof payload !== "object" || typeof payload.sub !== "string") return null;
    return { userId: payload.sub, version: typeof payload.v === "number" ? payload.v : 0 };
  } catch {
    return null;
  }
}

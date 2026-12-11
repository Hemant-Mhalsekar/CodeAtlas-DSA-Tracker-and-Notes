import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { db } from "../db/index.js";
import { adminAudit, type User } from "../db/schema.js";
import { env, isProd } from "../env.js";
import { HttpError, notFound } from "./http.js";

/**
 * Admins are listed by account ID in ADMIN_USER_IDS (or, the older way, by username in
 * ADMIN_USERNAMES). Demo accounts never are.
 */
export const isAdmin = (u: Pick<User, "id" | "username" | "isDemo"> | undefined | null) =>
  Boolean(u && !u.isDemo && (env.ADMIN_USER_IDS.includes(u.id) || env.ADMIN_USERNAMES.includes(u.username.toLowerCase())));

/** True when this admin is only allowed in by username (shown as a warning on the page). */
export const adminByUsernameOnly = (u: Pick<User, "id">) => !env.ADMIN_USER_IDS.includes(u.id);

/**
 * After requireAuth. Only the website's cookie session counts (not the extension or the phone
 * app), and everyone else gets a plain 404 so the admin API doesn't advertise itself.
 */
export function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  if (!isAdmin(req.user) || req.extensionTokenId || req.appSession) throw notFound("Not found.");
  next();
}

/**
 * Changes from the admin page must come from the website itself. The cookie is already
 * SameSite=Lax; this is a second check against cross-site requests.
 */
export function requireSameOrigin(req: Request, _res: Response, next: NextFunction) {
  if (req.method === "GET" || req.method === "HEAD") return next();
  const origin = req.headers.origin ?? (req.headers.referer ? new URL(req.headers.referer).origin : undefined);
  const allowed = [new URL(env.CLIENT_URL).origin, new URL(env.SERVER_URL).origin, `${req.protocol}://${req.get("host")}`];
  if (!origin || !allowed.includes(origin)) throw new HttpError(403, "Admin changes must come from the CodeAtlas website.", "bad_origin");
  next();
}

// ---- The unlocked admin session (after the authenticator code) ----

export const ADMIN_COOKIE = "ca_admin";
export const ADMIN_IDLE_MS = 30 * 60 * 1000;
export const ADMIN_MAX_MS = 12 * 60 * 60 * 1000;

interface AdminClaims { sub: string; v: number; aat: number }

const cookieOptions = { httpOnly: true, secure: isProd, sameSite: "strict" as const, path: "/api/admin" };

/** Unlocks (or keeps unlocked) admin for this browser: 30 minutes idle, 12 hours at most. */
export function setAdminCookie(res: Response, user: Pick<User, "id" | "sessionVersion">, unlockedAt = Date.now()) {
  const expires = Math.min(Date.now() + ADMIN_IDLE_MS, unlockedAt + ADMIN_MAX_MS);
  const token = jwt.sign({ sub: user.id, v: user.sessionVersion, aat: unlockedAt } satisfies AdminClaims, env.JWT_SECRET, {
    algorithm: "HS256",
    audience: "admin",
    expiresIn: Math.max(1, Math.floor((expires - Date.now()) / 1000)),
  });
  res.cookie(ADMIN_COOKIE, token, { ...cookieOptions, maxAge: expires - Date.now() });
  return { unlockedAt, expiresAt: new Date(expires).toISOString(), hardLimitAt: new Date(unlockedAt + ADMIN_MAX_MS).toISOString() };
}

export function clearAdminCookie(res: Response) {
  res.clearCookie(ADMIN_COOKIE, cookieOptions);
}

/** The unlock in this request's cookie, if it's valid for this user and session. */
export function adminUnlock(req: Request): { unlockedAt: number } | null {
  const token = req.cookies?.[ADMIN_COOKIE];
  const user = req.user;
  if (!token || !user) return null;
  try {
    const p = jwt.verify(token, env.JWT_SECRET, { algorithms: ["HS256"], audience: "admin" }) as Partial<AdminClaims>;
    if (p.sub !== user.id || p.v !== user.sessionVersion || typeof p.aat !== "number") return null;
    if (Date.now() - p.aat > ADMIN_MAX_MS) return null;
    return { unlockedAt: p.aat };
  } catch {
    return null;
  }
}

/** After requireAdmin: the admin must have entered their code recently. Each request extends the idle timer. */
export function requireAdminUnlocked(req: Request, res: Response, next: NextFunction) {
  const unlock = adminUnlock(req);
  if (!unlock) throw new HttpError(401, "Enter your authenticator code to open the admin page.", "admin_locked");
  setAdminCookie(res, req.user!, unlock.unlockedAt);
  next();
}

// ---- Audit log ----

/** Records an admin action (or unlock attempt). Never throws: logging must not block the action's result. */
export async function audit(req: Request, action: string, target?: { id?: string | null; label?: string | null }, detail?: string) {
  const admin = req.user;
  if (!admin) return;
  const forwarded = String(req.headers["x-forwarded-for"] ?? "").split(",")[0].trim();
  await db.insert(adminAudit).values({
    adminId: admin.id,
    adminUsername: admin.username,
    action,
    targetId: target?.id ?? null,
    targetLabel: target?.label ?? null,
    detail: detail?.slice(0, 500) ?? null,
    ip: (forwarded || req.ip || "").slice(0, 64) || null,
    userAgent: String(req.headers["user-agent"] ?? "").slice(0, 200) || null,
  }).catch((e) => console.error("[admin] audit failed", e));
}

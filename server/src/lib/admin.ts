import type { NextFunction, Request, Response } from "express";
import type { User } from "../db/schema.js";
import { env } from "../env.js";
import { notFound } from "./http.js";

/** Admins are listed by username in ADMIN_USERNAMES. Demo accounts never are. */
export const isAdmin = (u: Pick<User, "username" | "isDemo"> | undefined | null) =>
  Boolean(u && !u.isDemo && env.ADMIN_USERNAMES.includes(u.username.toLowerCase()));

/**
 * After requireAuth. Only the website's cookie session counts (not the extension or the phone
 * app), and everyone else gets a plain 404 so the admin API doesn't advertise itself.
 */
export function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  if (!isAdmin(req.user) || req.extensionTokenId || req.appSession) throw notFound("Not found.");
  next();
}

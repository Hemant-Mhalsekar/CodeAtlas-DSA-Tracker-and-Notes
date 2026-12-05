import type { NextFunction, Request, Response } from "express";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "../db/index.js";
import { extensionTokens, users, type User } from "../db/schema.js";
import { AUTH_COOKIE, verifySession } from "../lib/auth.js";
import { unauthorized } from "../lib/http.js";
import { EXTENSION_TOKEN_PREFIX, hashToken } from "../lib/tokens.js";

declare module "express-serve-static-core" {
  interface Request {
    user?: User;
    /** Set when the request was authenticated with a Chrome extension token instead of the cookie. */
    extensionTokenId?: string;
  }
}

const LAST_USED_RESOLUTION_MS = 5 * 60 * 1000;

async function userFromExtensionToken(req: Request, token: string): Promise<User | null> {
  const row = await db.query.extensionTokens.findFirst({
    where: and(eq(extensionTokens.tokenHash, hashToken(token)), isNull(extensionTokens.revokedAt)),
  });
  if (!row) return null;
  const user = await db.query.users.findFirst({ where: eq(users.id, row.userId) });
  if (!user) return null;
  req.extensionTokenId = row.id;
  if (!row.lastUsedAt || Date.now() - row.lastUsedAt.getTime() > LAST_USED_RESOLUTION_MS) {
    await db.update(extensionTokens).set({ lastUsedAt: new Date() }).where(eq(extensionTokens.id, row.id));
  }
  return user;
}

/** Accepts the website's session cookie, or `Authorization: Bearer cae_…` from the Chrome extension. */
export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  let user: User | null | undefined = null;
  if (header?.startsWith(`Bearer ${EXTENSION_TOKEN_PREFIX}`)) {
    user = await userFromExtensionToken(req, header.slice(7).trim());
    if (!user) throw unauthorized("This extension connection was removed. Reconnect it from CodeAtlas settings.");
  } else {
    const token = req.cookies?.[AUTH_COOKIE];
    const userId = token ? verifySession(token) : null;
    if (userId) user = await db.query.users.findFirst({ where: eq(users.id, userId) });
  }
  if (!user) throw unauthorized();
  req.user = user;
  next();
}

/** Like requireAuth, but lets logged-out visitors through (req.user stays undefined). */
export async function optionalAuth(req: Request, res: Response, next: NextFunction) {
  try {
    await requireAuth(req, res, () => undefined);
  } catch {
    req.user = undefined;
  }
  next();
}

/** For routes the website may call but the extension must not (e.g. minting new extension tokens). */
export function requireCookieSession(req: Request, _res: Response, next: NextFunction) {
  if (req.extensionTokenId) throw unauthorized("Not available to the extension.");
  next();
}

/** For handlers behind requireAuth. */
export function currentUser(req: Request): User {
  if (!req.user) throw unauthorized();
  return req.user;
}

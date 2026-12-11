import type { NextFunction, Request, Response } from "express";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "../db/index.js";
import { extensionTokens, users, type User } from "../db/schema.js";
import { AUTH_COOKIE, verifyAppSession, verifySession } from "../lib/auth.js";
import { HttpError, unauthorized } from "../lib/http.js";
import { EXTENSION_TOKEN_PREFIX, hashToken } from "../lib/tokens.js";

declare module "express-serve-static-core" {
  interface Request {
    user?: User;
    /** Set when the request was authenticated with a Chrome extension token instead of the cookie. */
    extensionTokenId?: string;
    /** Set when the request came from the phone app (bearer app session). */
    appSession?: boolean;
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

/**
 * The Chrome extension's token only reaches what the extension needs: its own routes and saving a
 * quick note on a problem. Everything else (sharing, friends, settings…) needs the website's cookie.
 */
function extensionMayCall(req: Request) {
  const path = req.originalUrl.split("?")[0];
  return path.startsWith("/api/extension/") || (req.method === "PATCH" && /^\/api\/problems\/[^/]+$/.test(path));
}

/** Accepts the website's session cookie, `Authorization: Bearer cae_…` from the Chrome extension,
 *  or `Authorization: Bearer <app session>` from the phone app. */
export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  let user: User | null | undefined = null;
  if (header?.startsWith(`Bearer ${EXTENSION_TOKEN_PREFIX}`)) {
    if (!extensionMayCall(req)) throw new HttpError(403, "Not available to the extension.", "extension_forbidden");
    user = await userFromExtensionToken(req, header.slice(7).trim());
    if (!user) throw unauthorized("This extension connection was removed. Reconnect it from CodeAtlas settings.");
  } else if (header?.startsWith("Bearer ")) {
    const session = verifyAppSession(header.slice(7).trim());
    if (session) {
      user = await db.query.users.findFirst({ where: eq(users.id, session.userId) });
      if (user && user.sessionVersion !== session.version) user = null;
      req.appSession = true;
    }
  } else {
    const token = req.cookies?.[AUTH_COOKIE];
    const session = token ? verifySession(token) : null;
    if (session) {
      user = await db.query.users.findFirst({ where: eq(users.id, session.userId) });
      if (user && user.sessionVersion !== session.version) user = null; // logged out everywhere
    }
  }
  if (!user) throw unauthorized();
  req.user = user;
  // "Last active" and app/extension versions for the admin page; written at most every few minutes.
  const client = clientVersion(req.headers["x-codeatlas-client"]);
  const stale = !user.lastSeenAt || Date.now() - user.lastSeenAt.getTime() > LAST_USED_RESOLUTION_MS;
  const newVersion = client && (client.kind === "android" ? user.appVersion !== client.version : user.extensionVersion !== client.version);
  if (stale || newVersion) {
    const now = new Date();
    const set: Partial<User> = { lastSeenAt: now };
    if (client?.kind === "android") Object.assign(set, { appVersion: client.version, appSeenAt: now });
    if (client?.kind === "extension") Object.assign(set, { extensionVersion: client.version, extensionSeenAt: now });
    Object.assign(user, set);
    await db.update(users).set(set).where(eq(users.id, user.id)).catch(() => undefined);
  }
  next();
}

/** "android/2.2.0+15" or "extension/0.3.4" from the X-CodeAtlas-Client header. */
export function clientVersion(header: string | string[] | undefined) {
  const m = typeof header === "string" ? header.trim().match(/^(android|extension)\/([0-9][0-9A-Za-z.+-]{0,30})$/) : null;
  return m ? { kind: m[1] as "android" | "extension", version: m[2] } : null;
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
  if (req.appSession) throw unauthorized("Not available in the phone app.");
  next();
}

/** For handlers behind requireAuth. */
export function currentUser(req: Request): User {
  if (!req.user) throw unauthorized();
  return req.user;
}

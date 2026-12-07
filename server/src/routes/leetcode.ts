import { Router } from "express";
import rateLimit from "express-rate-limit";
import { env } from "../env.js";
import { denyDemo } from "../lib/demo.js";
import { randomBytes } from "node:crypto";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/index.js";
import { leetcodeSnapshots, users } from "../db/schema.js";
import { badRequest, conflict, HttpError } from "../lib/http.js";
import { publicUser } from "../lib/users.js";
import { currentUser, requireAuth } from "../middleware/requireAuth.js";
import { leetcode, LeetCodeError } from "../services/leetcode.js";
import { syncUser } from "../services/sync.js";

export const leetcodeRouter = Router();
leetcodeRouter.use(requireAuth);

// Linking and verifying call LeetCode for us; keep each account to a sensible number of tries.
const lookupLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 15,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skip: () => env.NODE_ENV === "test",
  keyGenerator: (req) => `user:${req.user?.id ?? "anon"}`,
  message: { error: "Too many tries. Wait a few minutes and try again.", code: "rate_limited" },
});

const TOKEN_TTL_MS = 30 * 60 * 1000;
const MIN_SYNC_GAP_MS = 60 * 1000;

function toHttp(err: unknown): never {
  if (err instanceof LeetCodeError) {
    throw new HttpError(err.code === "not_found" ? 404 : 502, err.message, `leetcode_${err.code}`);
  }
  throw err;
}

leetcodeRouter.get("/status", async (req, res) => {
  const user = currentUser(req);
  const snapshot = await db.query.leetcodeSnapshots.findFirst({ where: eq(leetcodeSnapshots.userId, user.id) });
  res.json({
    username: user.leetcodeUsername,
    verified: user.leetcodeVerified,
    token: user.leetcodeVerified ? null : user.verifyToken,
    tokenExpiresAt: user.leetcodeVerified ? null : user.verifyExpiresAt,
    lastSyncedAt: snapshot?.lastSyncedAt ?? null,
    lastError: snapshot?.lastError ?? null,
  });
});

const linkSchema = z.object({
  username: z.string().trim().min(1, "Enter your LeetCode username").max(60)
    .transform((s) => s.replace(/^https?:\/\/(www\.)?leetcode\.com\/(u\/)?/i, "").replace(/\/+$/, "")),
});

/** Link (or re-link) a LeetCode username and get a fresh verification code. */
leetcodeRouter.post("/link", lookupLimiter, async (req, res) => {
  denyDemo(currentUser(req), "Linking LeetCode");
  const user = currentUser(req);
  const { username } = linkSchema.parse(req.body);

  const profile = await leetcode().getProfile(username).catch(toHttp);
  const owner = await db.query.users.findFirst({
    where: and(eq(users.leetcodeUsername, profile.username), eq(users.leetcodeVerified, true), ne(users.id, user.id)),
  });
  if (owner) throw conflict("Another CodeAtlas account has already verified this LeetCode username.", "leetcode_taken");

  const sameAccount = user.leetcodeUsername?.toLowerCase() === profile.username.toLowerCase();
  const token = `codeatlas-${randomBytes(4).toString("hex")}`;
  const [updated] = await db
    .update(users)
    .set({
      leetcodeUsername: profile.username,
      leetcodeVerified: sameAccount ? user.leetcodeVerified : false,
      verifyToken: token,
      verifyExpiresAt: new Date(Date.now() + TOKEN_TTL_MS),
    })
    .where(eq(users.id, user.id))
    .returning();

  if (!sameAccount) {
    await db.delete(leetcodeSnapshots).where(eq(leetcodeSnapshots.userId, user.id));
  }

  // Fill the dashboard straight away; a failure here shouldn't block linking.
  const sync = await syncUser(user.id).catch(() => null);

  res.json({
    user: publicUser(updated),
    token,
    tokenExpiresAt: updated.verifyExpiresAt,
    sync,
  });
});

/** Checks the user's LeetCode profile summary ("About me") for the verification code. */
leetcodeRouter.post("/verify", lookupLimiter, async (req, res) => {
  denyDemo(currentUser(req), "Verifying LeetCode");
  const user = currentUser(req);
  if (!user.leetcodeUsername) throw badRequest("Link your LeetCode username first.", "not_linked");
  if (user.leetcodeVerified) return void res.json({ verified: true, user: publicUser(user) });
  if (!user.verifyToken || !user.verifyExpiresAt || user.verifyExpiresAt < new Date()) {
    throw badRequest("Your code expired. Generate a new one and try again.", "token_expired");
  }

  const profile = await leetcode().getProfile(user.leetcodeUsername).catch(toHttp);
  if (!profile.aboutMe.includes(user.verifyToken)) {
    throw badRequest(
      "We couldn't find the code in your LeetCode profile summary yet. Save it there, wait a few seconds and try again.",
      "token_not_found",
    );
  }

  const owner = await db.query.users.findFirst({
    where: and(eq(users.leetcodeUsername, profile.username), eq(users.leetcodeVerified, true), ne(users.id, user.id)),
  });
  if (owner) throw conflict("Another CodeAtlas account has already verified this LeetCode username.", "leetcode_taken");

  const [updated] = await db
    .update(users)
    .set({ leetcodeVerified: true, verifyToken: null, verifyExpiresAt: null })
    .where(eq(users.id, user.id))
    .returning();
  res.json({ verified: true, user: publicUser(updated) });
});

leetcodeRouter.post("/sync", async (req, res) => {
  denyDemo(currentUser(req), "Syncing with LeetCode");
  const user = currentUser(req);
  if (!user.leetcodeUsername) throw badRequest("Link your LeetCode username first.", "not_linked");
  const snapshot = await db.query.leetcodeSnapshots.findFirst({ where: eq(leetcodeSnapshots.userId, user.id) });
  if (snapshot?.lastSyncedAt && Date.now() - snapshot.lastSyncedAt.getTime() < MIN_SYNC_GAP_MS) {
    throw new HttpError(429, "Synced less than a minute ago. Try again shortly.", "sync_too_soon");
  }
  const result = await syncUser(user.id).catch(toHttp);
  res.json(result);
});

leetcodeRouter.delete("/link", async (req, res) => {
  denyDemo(currentUser(req), "Disconnecting LeetCode");
  const user = currentUser(req);
  await db
    .update(users)
    .set({ leetcodeUsername: null, leetcodeVerified: false, verifyToken: null, verifyExpiresAt: null })
    .where(eq(users.id, user.id));
  await db.delete(leetcodeSnapshots).where(eq(leetcodeSnapshots.userId, user.id));
  res.status(204).end();
});

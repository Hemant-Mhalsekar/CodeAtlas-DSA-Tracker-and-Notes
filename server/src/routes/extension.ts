import { Router } from "express";
import { denyDemo } from "../lib/demo.js";
import { and, desc, eq, isNull, notInArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/index.js";
import { difficultyEnum, extensionTokens, userProblems } from "../db/schema.js";
import { notFound } from "../lib/http.js";
import { newExtensionToken, hashToken } from "../lib/tokens.js";
import { publicUser } from "../lib/users.js";
import { currentUser, requireAuth, requireCookieSession } from "../middleware/requireAuth.js";
import { claimLeetCodeAccount, upsertSolves } from "../services/importer.js";

export const extensionRouter = Router();
extensionRouter.use(requireAuth);

const MAX_ACTIVE_TOKENS = 5;

// ---- Managed from the website (cookie session only) ----

extensionRouter.post("/token", requireCookieSession, async (req, res) => {
  denyDemo(currentUser(req), "The Chrome extension");
  const user = currentUser(req);
  const { label } = z.object({ label: z.string().trim().min(1).max(60).optional() }).parse(req.body ?? {});
  const token = newExtensionToken();
  const [row] = await db
    .insert(extensionTokens)
    .values({ userId: user.id, tokenHash: hashToken(token), label: label ?? "Chrome extension" })
    .returning();

  // Keep only the newest few connections active.
  const keep = await db
    .select({ id: extensionTokens.id })
    .from(extensionTokens)
    .where(and(eq(extensionTokens.userId, user.id), isNull(extensionTokens.revokedAt)))
    .orderBy(desc(extensionTokens.createdAt))
    .limit(MAX_ACTIVE_TOKENS);
  await db
    .update(extensionTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(extensionTokens.userId, user.id), isNull(extensionTokens.revokedAt), notInArray(extensionTokens.id, keep.map((k) => k.id))));

  res.status(201).json({ token, id: row.id });
});

extensionRouter.get("/tokens", requireCookieSession, async (req, res) => {
  const user = currentUser(req);
  const rows = await db
    .select({ id: extensionTokens.id, label: extensionTokens.label, createdAt: extensionTokens.createdAt, lastUsedAt: extensionTokens.lastUsedAt })
    .from(extensionTokens)
    .where(and(eq(extensionTokens.userId, user.id), isNull(extensionTokens.revokedAt)))
    .orderBy(desc(extensionTokens.createdAt));
  res.json({ tokens: rows });
});

extensionRouter.delete("/tokens/:id", requireCookieSession, async (req, res) => {
  const user = currentUser(req);
  const done = await db
    .update(extensionTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(extensionTokens.id, String(req.params.id)), eq(extensionTokens.userId, user.id), isNull(extensionTokens.revokedAt)))
    .returning({ id: extensionTokens.id });
  if (!done.length) throw notFound("Connection not found.");
  res.status(204).end();
});

// ---- Called by the extension ----

extensionRouter.get("/me", (req, res) => {
  res.json({ user: publicUser(currentUser(req)) });
});

/** The extension disconnects itself (e.g. "Disconnect" in its popup). */
extensionRouter.post("/disconnect", async (req, res) => {
  if (req.extensionTokenId) {
    await db.update(extensionTokens).set({ revokedAt: new Date() }).where(eq(extensionTokens.id, req.extensionTokenId));
  }
  res.status(204).end();
});

const leetcodeUsername = z.string().trim().min(1).max(60);
const slug = z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Invalid problem slug").max(150);
const solvedAt = z
  .union([z.number(), z.string()])
  .transform((v) => (typeof v === "number" ? new Date(v < 1e12 ? v * 1000 : v) : new Date(v)))
  .refine((d) => !Number.isNaN(d.getTime()) && d.getTime() > Date.UTC(2014, 0, 1) && d.getTime() < Date.now() + 864e5, "Invalid date");

const problemInput = z.object({
  slug,
  title: z.string().trim().min(1).max(200),
  frontendId: z.coerce.string().trim().max(10).nullish(),
  difficulty: z.enum(difficultyEnum.enumValues),
  tags: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  solvedAt: solvedAt.nullish(),
});

const importSchema = z.object({
  leetcodeUsername,
  relink: z.boolean().optional(),
  problems: z.array(problemInput).max(1000),
});

/** Full-history import, sent by the extension in chunks of up to 1000 problems. */
extensionRouter.post("/import", async (req, res) => {
  const input = importSchema.parse(req.body);
  const user = await claimLeetCodeAccount(currentUser(req), input.leetcodeUsername, input.relink);
  const { added, updated } = await upsertSolves(user.id, input.problems);
  res.json({ received: input.problems.length, added, updated });
});

const submissionSchema = problemInput.extend({
  leetcodeUsername,
  solvedAt: solvedAt.optional(),
});

/** One "Accepted" captured live on leetcode.com. Returns the list item so the overlay can save a note. */
extensionRouter.post("/submission", async (req, res) => {
  const { leetcodeUsername: lc, ...p } = submissionSchema.parse(req.body);
  const user = await claimLeetCodeAccount(currentUser(req), lc);
  const { added, ids } = await upsertSolves(user.id, [{ ...p, solvedAt: p.solvedAt ?? new Date() }]);
  const id = ids.get(p.slug)!;
  const row = await db.query.userProblems.findFirst({ where: eq(userProblems.id, id) });
  res.status(added ? 201 : 200).json({
    id,
    isNew: added > 0,
    status: row?.status,
    notes: row?.notes ?? null,
  });
});


import { Router } from "express";
import { denyDemo } from "../lib/demo.js";
import { and, desc, eq, gte, isNotNull, isNull, lte, notInArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/index.js";
import { difficultyEnum, extensionTokens, problems, userProblems } from "../db/schema.js";
import { notFound } from "../lib/http.js";
import { newExtensionToken, hashToken } from "../lib/tokens.js";
import { publicUser } from "../lib/users.js";
import { currentUser, requireAuth, requireCookieSession } from "../middleware/requireAuth.js";
import { claimLeetCodeAccount, upsertSolves } from "../services/importer.js";
import { clientToday, getPlan } from "../services/planning.js";
import { addDailyToPlan, dailyFor } from "../services/daily.js";
import { getSummaries } from "../services/summaries.js";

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
  // Sent only when the user turned on "save my accepted code".
  code: z.string().max(50_000).optional(),
  codeLanguage: z.string().trim().max(40).nullish(),
});

/** One "Accepted" captured live on leetcode.com. Returns the list item so the overlay can save a note. */
extensionRouter.post("/submission", async (req, res) => {
  const { leetcodeUsername: lc, code, codeLanguage, ...p } = submissionSchema.parse(req.body);
  const user = await claimLeetCodeAccount(currentUser(req), lc);
  const { added, ids } = await upsertSolves(user.id, [{ ...p, solvedAt: p.solvedAt ?? new Date() }]);
  const id = ids.get(p.slug)!;
  let row = await db.query.userProblems.findFirst({ where: eq(userProblems.id, id) });

  // Accepted code goes into the note's code field, but never over code the user already keeps there.
  let codeSaved: "saved" | "same" | "kept" | null = null;
  if (code?.trim() && row) {
    const current = row.note?.code ?? "";
    if (!current.trim()) {
      const note = { ...row.note, code, ...(codeLanguage ? { codeLanguage } : {}) };
      [row] = await db.update(userProblems).set({ note }).where(eq(userProblems.id, id)).returning();
      codeSaved = "saved";
    } else codeSaved = current.trim() === code.trim() ? "same" : "kept";
  }
  res.status(added ? 201 : 200).json({
    id,
    isNew: added > 0,
    status: row?.status,
    notes: row?.notes ?? null,
    patterns: row?.patterns ?? [],
    codeSaved,
  });
});


// ---- Read-only views for the popup and the LeetCode page ----

/** Today at a glance for the popup. `today` is the browser's local date, so the plan matches the website. */
extensionRouter.get("/summary", async (req, res) => {
  const user = currentUser(req);
  const now = new Date();
  const today = clientToday(req.query.today, now);
  // Solves since the start of the user's day (their offset in minutes, as from Date#getTimezoneOffset).
  const offset = Math.max(-840, Math.min(840, Number(req.query.offset) || 0));
  const dayStart = new Date(Date.parse(today + "T00:00:00Z") + offset * 60_000);

  const [summary, [solved], [due], plan, daily] = await Promise.all([
    getSummaries([user.id], now).then((m) => m.get(user.id)!),
    db.select({ n: sql<number>`count(*)::int` }).from(userProblems).where(and(eq(userProblems.userId, user.id), gte(userProblems.solvedAt, dayStart))),
    db.select({ n: sql<number>`count(*)::int` }).from(userProblems)
      .where(and(eq(userProblems.userId, user.id), isNotNull(userProblems.nextReviewAt), lte(userProblems.nextReviewAt, now))),
    getPlan(user.id, today, today),
    dailyFor(user.id, today).catch(() => null),
  ]);
  res.json({
    today,
    solvedToday: solved?.n ?? 0,
    totalSolved: summary.totalSolved,
    thisWeek: summary.thisWeek,
    currentStreak: summary.currentStreak,
    longestStreak: summary.longestStreak,
    revisionsDue: due?.n ?? 0,
    plan: plan.slice(0, 6).map((p) => ({ id: p.id, kind: p.kind, title: p.title, difficulty: p.difficulty, done: p.done, url: p.url })),
    planTotal: plan.length,
    planDone: plan.filter((p) => p.done).length,
    daily,
  });
});

/** The user's entry for one LeetCode problem, shown on that problem's page. `entry` is null if they haven't logged it. */
extensionRouter.get("/problem/:slug", async (req, res) => {
  const user = currentUser(req);
  const s = slug.parse(req.params.slug);
  const [row] = await db
    .select({
      id: userProblems.id, solvedAt: userProblems.solvedAt, status: userProblems.status, notes: userProblems.notes, note: userProblems.note,
      patterns: userProblems.patterns, favorite: userProblems.favorite, nextReviewAt: userProblems.nextReviewAt,
      lastReviewedAt: userProblems.lastReviewedAt, reviewCount: userProblems.reviewCount,
    })
    .from(userProblems).innerJoin(problems, eq(problems.id, userProblems.problemId))
    .where(and(eq(userProblems.userId, user.id), eq(problems.slug, s), eq(problems.source, "LEETCODE")))
    .limit(1);
  if (!row) return void res.json({ entry: null });
  res.json({
    entry: {
      id: row.id, solvedAt: row.solvedAt, status: row.status, notes: row.notes, approach: row.note.approach ?? null,
      code: row.note.code ?? null, codeLanguage: row.note.codeLanguage ?? null,
      patterns: row.patterns, favorite: row.favorite, nextReviewAt: row.nextReviewAt, lastReviewedAt: row.lastReviewedAt, reviewCount: row.reviewCount,
    },
  });
});

/** Adds LeetCode's daily question to today's plan (from the popup). */
extensionRouter.post("/daily/plan", async (req, res) => {
  const user = currentUser(req);
  await addDailyToPlan(user.id, clientToday(req.body?.today));
  res.status(201).json(await dailyFor(user.id, clientToday(req.body?.today)));
});

// ---- Bulk code import (popup: "Import my accepted code") ----

/** LeetCode problems in the user's list whose note has no code yet. */
extensionRouter.get("/code-targets", async (req, res) => {
  const user = currentUser(req);
  const rows = await db.select({ slug: problems.slug }).from(userProblems).innerJoin(problems, eq(problems.id, userProblems.problemId))
    .where(and(eq(userProblems.userId, user.id), eq(problems.source, "LEETCODE"), sql`coalesce(${userProblems.note}->>'code', '') = ''`));
  res.json({ slugs: rows.map((r) => r.slug) });
});

const codeImportSchema = z.object({
  items: z.array(z.object({ slug, code: z.string().min(1).max(50_000), codeLanguage: z.string().trim().max(40).nullish() })).max(100),
});

/** Saves accepted code into notes that don't have code yet. Never overwrites. */
extensionRouter.post("/code-import", async (req, res) => {
  const user = currentUser(req);
  const { items } = codeImportSchema.parse(req.body);
  let saved = 0;
  let skipped = 0;
  for (const it of items) {
    const [row] = await db.select({ id: userProblems.id, note: userProblems.note }).from(userProblems).innerJoin(problems, eq(problems.id, userProblems.problemId))
      .where(and(eq(userProblems.userId, user.id), eq(problems.slug, it.slug), eq(problems.source, "LEETCODE"))).limit(1);
    if (!row || row.note?.code?.trim()) {
      skipped++;
      continue;
    }
    await db.update(userProblems).set({ note: { ...row.note, code: it.code, ...(it.codeLanguage ? { codeLanguage: it.codeLanguage } : {}) } }).where(eq(userProblems.id, row.id));
    saved++;
  }
  res.json({ saved, skipped });
});

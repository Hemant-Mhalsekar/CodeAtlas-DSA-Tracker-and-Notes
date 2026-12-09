import { Router } from "express";
import { and, asc, eq, gt, gte, isNotNull, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/index.js";
import { problems, reviewRatingEnum, reviews, userProblems } from "../db/schema.js";
import { currentUser, requireAuth } from "../middleware/requireAuth.js";
import { previewIntervals, schedule } from "../services/revision.js";
import { topicsForProblem } from "../services/learn.js";
import { COMPANIES } from "../services/companies.js";
import { loadOwned, problemSelection } from "./problems.js";

export const revisionRouter = Router();
revisionRouter.use(requireAuth);

const startOfUtcDay = (d = new Date()) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

/** Everything due now (oldest first), plus what's coming up over the next two weeks. */
revisionRouter.get("/queue", async (req, res) => {
  const user = currentUser(req);
  const now = new Date();
  const [due, upcoming, [{ reviewedToday }]] = await Promise.all([
    db.select(problemSelection).from(userProblems).innerJoin(problems, eq(problems.id, userProblems.problemId))
      .where(and(eq(userProblems.userId, user.id), isNotNull(userProblems.nextReviewAt), lte(userProblems.nextReviewAt, now)))
      .orderBy(asc(userProblems.nextReviewAt))
      .limit(100),
    db.select({ day: sql<string>`to_char(${userProblems.nextReviewAt} at time zone 'UTC', 'YYYY-MM-DD')`, count: sql<number>`count(*)::int` })
      .from(userProblems)
      .where(and(eq(userProblems.userId, user.id), gt(userProblems.nextReviewAt, now), lte(userProblems.nextReviewAt, new Date(now.getTime() + 14 * 864e5))))
      .groupBy(sql`1`).orderBy(sql`1`),
    db.select({ reviewedToday: sql<number>`count(*)::int` }).from(reviews)
      .where(and(eq(reviews.userId, user.id), gte(reviews.reviewedAt, startOfUtcDay(now)))),
  ]);
  res.json({
    due: due.map((d) => ({ ...d, intervals: previewIntervals(d.confidence) })),
    upcoming,
    reviewedToday,
  });
});

// ---- Flashcards (mobile app): decks of your problems to revise ----

type Row = Awaited<ReturnType<typeof allMine>>[number];
const allMine = (userId: string) =>
  db.select(problemSelection).from(userProblems).innerJoin(problems, eq(problems.id, userProblems.problemId)).where(eq(userProblems.userId, userId));

const hasNote = (r: Row) => Boolean(r.notes?.trim()) || Object.values(r.note ?? {}).some((v) => typeof v === "string" && v.trim());
const COMPANY_SLUGS = new Map(COMPANIES.map((c) => [c.id, { name: c.name, slugs: new Set(c.problems.map((p) => p.slug)) }]));

/** Which decks a problem belongs to, besides "all". */
function decksOf(r: Row, now: Date): string[] {
  const out: string[] = [];
  if (r.nextReviewAt && r.nextReviewAt <= now) out.push("due");
  if (r.favorite) out.push("favorites");
  if (r.status !== "SOLVED") out.push("hard");
  for (const t of topicsForProblem(r.problem.slug, r.problem.tags, r.patterns)) out.push(`topic:${t.id}`);
  for (const m of r.mistakes) out.push(`mistake:${m}`);
  if (r.problem.source === "LEETCODE") for (const [id, c] of COMPANY_SLUGS) if (c.slugs.has(r.problem.slug)) out.push(`company:${id}`);
  return out;
}

/** The decks you can revise from, with how many cards each has. */
revisionRouter.get("/decks", async (req, res) => {
  const user = currentUser(req);
  const now = new Date();
  const rows = await allMine(user.id);
  const counts = new Map<string, number>();
  const names = new Map<string, string>();
  for (const r of rows) {
    for (const d of decksOf(r, now)) counts.set(d, (counts.get(d) ?? 0) + 1);
    for (const t of topicsForProblem(r.problem.slug, r.problem.tags, r.patterns)) names.set(`topic:${t.id}`, t.name);
  }
  const list = (prefix: string, label: (id: string) => string, limit: number) =>
    [...counts].filter(([k]) => k.startsWith(prefix)).sort((a, b) => b[1] - a[1]).slice(0, limit)
      .map(([id, count]) => ({ id, name: label(id.slice(prefix.length)), count }));
  res.json({
    total: rows.length,
    withNotes: rows.filter(hasNote).length,
    main: [
      { id: "due", name: "Due now", count: counts.get("due") ?? 0 },
      { id: "hard", name: "Needs work", count: counts.get("hard") ?? 0 },
      { id: "favorites", name: "Favourites", count: counts.get("favorites") ?? 0 },
      { id: "all", name: "Everything", count: rows.length },
    ],
    topics: list("topic:", (id) => names.get(`topic:${id}`) ?? id, 20),
    companies: list("company:", (id) => COMPANY_SLUGS.get(id)?.name ?? id, 10),
    mistakes: list("mistake:", (id) => id, 10),
  });
});

const deckSchema = z.object({ deck: z.string().trim().min(1).max(120).default("due"), limit: z.coerce.number().int().min(1).max(100).default(40) });

/** Cards for one deck. Due cards come oldest first; other decks put the least practised first. */
revisionRouter.get("/cards", async (req, res) => {
  const user = currentUser(req);
  const { deck, limit } = deckSchema.parse(req.query);
  const now = new Date();
  const rows = (await allMine(user.id)).filter((r) => deck === "all" || decksOf(r, now).includes(deck));
  rows.sort((a, b) =>
    deck === "due"
      ? (a.nextReviewAt?.getTime() ?? 0) - (b.nextReviewAt?.getTime() ?? 0)
      : Number(hasNote(b)) - Number(hasNote(a)) || a.confidence - b.confidence || (a.lastReviewedAt?.getTime() ?? 0) - (b.lastReviewedAt?.getTime() ?? 0),
  );
  res.json({
    deck,
    cards: rows.slice(0, limit).map((r) => ({
      ...r,
      hasNote: hasNote(r),
      intervals: previewIntervals(r.confidence),
      // Skill-map topics, for the phone app's "Which pattern is this?" quiz.
      topics: topicsForProblem(r.problem.slug, r.problem.tags, r.patterns).map((t) => t.name),
    })),
    total: rows.length,
  });
});

const reviewSchema = z.object({ rating: z.enum(reviewRatingEnum.enumValues) });

revisionRouter.post("/:id/review", async (req, res) => {
  const user = currentUser(req);
  const id = String(req.params.id);
  const { rating } = reviewSchema.parse(req.body);
  const current = await loadOwned(user.id, id);
  const next = schedule(current.confidence, rating);
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.update(userProblems).set({
      confidence: next.step,
      nextReviewAt: next.nextReviewAt,
      lastReviewedAt: now,
      reviewCount: sql`${userProblems.reviewCount} + 1`,
      // A hard recall flags the problem; recalling it comfortably clears the flag.
      ...(rating === "HARD" && current.status === "SOLVED" ? { status: "NEED_REVISION" as const } : {}),
      ...(rating === "EASY" && current.status === "NEED_REVISION" ? { status: "SOLVED" as const } : {}),
    }).where(eq(userProblems.id, id));
    await tx.insert(reviews).values({ userId: user.id, userProblemId: id, rating, intervalDays: next.intervalDays, reviewedAt: now });
  });
  res.json({ ...(await loadOwned(user.id, id)), intervalDays: next.intervalDays });
});

const scheduleSchema = z.object({ inDays: z.number().int().min(0).max(365).default(0) });

/** Add a problem to the revision queue (due now by default). */
revisionRouter.post("/:id/schedule", async (req, res) => {
  const user = currentUser(req);
  const id = String(req.params.id);
  const { inDays } = scheduleSchema.parse(req.body ?? {});
  await loadOwned(user.id, id);
  await db.update(userProblems).set({ nextReviewAt: new Date(Date.now() + inDays * 864e5) })
    .where(and(eq(userProblems.id, id), eq(userProblems.userId, user.id)));
  res.json(await loadOwned(user.id, id));
});

/** Take a problem out of the revision queue. */
revisionRouter.delete("/:id", async (req, res) => {
  const user = currentUser(req);
  const id = String(req.params.id);
  await loadOwned(user.id, id);
  await db.update(userProblems).set({ nextReviewAt: null }).where(and(eq(userProblems.id, id), eq(userProblems.userId, user.id)));
  res.json(await loadOwned(user.id, id));
});

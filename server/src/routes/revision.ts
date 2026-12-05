import { Router } from "express";
import { and, asc, eq, gt, gte, isNotNull, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/index.js";
import { problems, reviewRatingEnum, reviews, userProblems } from "../db/schema.js";
import { currentUser, requireAuth } from "../middleware/requireAuth.js";
import { previewIntervals, schedule } from "../services/revision.js";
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

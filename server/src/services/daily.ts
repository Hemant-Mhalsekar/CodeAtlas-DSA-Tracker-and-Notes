/**
 * LeetCode's daily challenge. Fetched once per UTC day (when LeetCode switches it) and shared by
 * everyone; each user then gets their own "solved / planned" state.
 */
import { and, eq, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import { planItems, problems, userProblems } from "../db/schema.js";
import { badRequest, HttpError } from "../lib/http.js";
import { leetcode, type LeetCodeQuestion } from "./leetcode.js";
import { NEETCODE, leetcodeUrl, videoUrl } from "./learn.js";
import { topicsForProblem } from "./learn.js";

let cache: { date: string; question: LeetCodeQuestion; fetchedAt: number } | null = null;
let failedAt = 0;
const utcDay = (d = new Date()) => d.toISOString().slice(0, 10);

/** Today's question, or null if LeetCode can't be reached (retried after a few minutes). */
export async function dailyQuestion(now = new Date()): Promise<{ date: string; question: LeetCodeQuestion } | null> {
  const today = utcDay(now);
  if (cache?.date === today) return cache;
  if (Date.now() - failedAt < 5 * 60_000) return cache?.date === today ? cache : null;
  try {
    const d = await leetcode().getDailyQuestion?.();
    if (d) {
      cache = { date: d.date || today, question: d.question, fetchedAt: Date.now() };
      return cache;
    }
  } catch {
    // fall through
  }
  failedAt = Date.now();
  return null;
}

export const _resetDailyCache = () => {
  cache = null;
  failedAt = 0;
};

const NC = new Map(NEETCODE.map((p) => [p.slug, p]));

/** The daily question with this user's state. `today` is their local date, for the plan. */
export async function dailyFor(userId: string, today: string) {
  const d = await dailyQuestion();
  if (!d) return null;
  const q = d.question;
  const [mine, planned] = await Promise.all([
    db.select({ id: userProblems.id, solvedAt: userProblems.solvedAt }).from(userProblems)
      .innerJoin(problems, eq(problems.id, userProblems.problemId))
      .where(and(eq(userProblems.userId, userId), eq(problems.slug, q.slug))).limit(1),
    db.select({ id: planItems.id }).from(planItems)
      .where(and(eq(planItems.userId, userId), eq(planItems.date, today), eq(planItems.problemSlug, q.slug))).limit(1),
  ]);
  const nc = NC.get(q.slug);
  const solvedAt = mine[0]?.solvedAt ?? null;
  return {
    date: d.date,
    slug: q.slug,
    title: q.title,
    frontendId: q.frontendId,
    difficulty: q.difficulty,
    tags: q.tags.slice(0, 4),
    topic: topicsForProblem(q.slug, q.tags)[0]?.name ?? null,
    url: leetcodeUrl(q.slug),
    videoUrl: nc?.video ? videoUrl(nc.video) : null,
    userProblemId: mine[0]?.id ?? null,
    solved: Boolean(mine[0]),
    // Solved since the daily went live (LeetCode's day starts at 00:00 UTC).
    solvedToday: Boolean(solvedAt && solvedAt >= new Date(d.date + "T00:00:00Z")),
    planned: Boolean(planned[0]),
  };
}

/** Adds today's daily to the user's plan for `today` (their local date). Idempotent. */
export async function addDailyToPlan(userId: string, today: string) {
  const d = await dailyQuestion();
  if (!d) throw new HttpError(503, "Couldn't reach LeetCode for today's question. Try again in a few minutes.", "daily_unavailable");
  const q = d.question;
  const existing = await db.query.planItems.findFirst({ where: and(eq(planItems.userId, userId), eq(planItems.date, today), eq(planItems.problemSlug, q.slug)) });
  if (existing) return existing;
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(planItems).where(and(eq(planItems.userId, userId), eq(planItems.date, today)));
  if (n >= 20) throw badRequest("Today already has 20 tasks.", "day_full");
  const [row] = await db.insert(planItems).values({
    userId, date: today, kind: "PROBLEM", title: q.title, problemSlug: q.slug, difficulty: q.difficulty,
    topic: NC.get(q.slug)?.pattern ?? topicsForProblem(q.slug, q.tags)[0]?.name ?? q.tags[0] ?? null, note: "LeetCode daily", position: n,
  }).returning();
  return row;
}

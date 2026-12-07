import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import { goals, planItems, problems, reviews, userProblems } from "../db/schema.js";
import { TOPIC_BY_ID } from "../data/topics.js";
import { NEETCODE, topicsForProblem } from "./learn.js";

const DAY = 864e5;
export const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s + "T00:00:00Z"));
/** The browser's local date when it's plausible (within two days of now), else today in UTC. */
export function clientToday(asked: unknown, now = new Date()): string {
  const s = typeof asked === "string" ? asked : "";
  return isDay(s) && Math.abs(Date.parse(s + "T12:00:00Z") - now.getTime()) < 2 * 864e5 ? s : now.toISOString().slice(0, 10);
}
export const addDay = (d: string, n: number) => new Date(Date.parse(d + "T00:00:00Z") + n * DAY).toISOString().slice(0, 10);

/** Plan items between two days, with "done" filled in automatically where we can tell. */
export async function getPlan(userId: string, from: string, to: string) {
  const items = await db.select().from(planItems)
    .where(and(eq(planItems.userId, userId), gte(planItems.date, from), lt(planItems.date, addDay(to, 1))))
    .orderBy(planItems.date, planItems.position, planItems.createdAt);
  const slugs = [...new Set(items.map((i) => i.problemSlug).filter(Boolean) as string[])];
  const mine = slugs.length
    ? await db.select({ id: userProblems.id, slug: problems.slug, solvedAt: userProblems.solvedAt, lastReviewedAt: userProblems.lastReviewedAt })
      .from(userProblems).innerJoin(problems, eq(problems.id, userProblems.problemId))
      .where(and(eq(userProblems.userId, userId), inArray(problems.slug, slugs)))
    : [];
  const bySlug = new Map(mine.map((m) => [m.slug, m]));
  const reviewDays = new Set((await db.select({ day: sql<string>`to_char(${reviews.reviewedAt} at time zone 'UTC', 'YYYY-MM-DD')` })
    .from(reviews).where(and(eq(reviews.userId, userId), gte(reviews.reviewedAt, new Date(Date.parse(from + "T00:00:00Z") - DAY))))).map((r) => r.day));

  return items.map((i) => {
    const p = i.problemSlug ? bySlug.get(i.problemSlug) : undefined;
    // Solving it (or revising it) after it was planned counts as done.
    const autoDone =
      (i.kind === "PROBLEM" && p && ((p.solvedAt && p.solvedAt >= new Date(i.createdAt.getTime() - 12 * 3600e3)) || (p.lastReviewedAt && p.lastReviewedAt >= i.createdAt))) ||
      (i.kind === "REVISION" && reviewDays.has(i.date));
    return {
      id: i.id, date: i.date, kind: i.kind, title: i.title, problemSlug: i.problemSlug, difficulty: i.difficulty, topic: i.topic, note: i.note,
      done: i.done || Boolean(autoDone), autoDone: Boolean(autoDone) && !i.done, userProblemId: p?.id ?? null,
      url: i.problemSlug && !i.problemSlug.startsWith("other-") && !i.problemSlug.startsWith("manual-") ? `https://leetcode.com/problems/${i.problemSlug}/` : null,
    };
  });
}

export type GoalStatus = "done" | "ahead" | "on_track" | "behind";

/** Progress for each goal of a month: solves dated in that month, matched by difficulty or topic. */
export async function getGoals(userId: string, month: string, today: string) {
  const rows = await db.select().from(goals).where(and(eq(goals.userId, userId), eq(goals.month, month))).orderBy(goals.createdAt);
  const start = new Date(month + "-01T00:00:00Z");
  const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
  const solved = await db.select({ slug: problems.slug, difficulty: problems.difficulty, tags: problems.tags, patterns: userProblems.patterns })
    .from(userProblems).innerJoin(problems, eq(problems.id, userProblems.problemId))
    .where(and(eq(userProblems.userId, userId), gte(userProblems.solvedAt, start), lt(userProblems.solvedAt, end)));

  const daysInMonth = Math.round((end.getTime() - start.getTime()) / DAY);
  const todayDate = new Date(today + "T00:00:00Z");
  const dayOfMonth = todayDate < start ? 0 : todayDate >= end ? daysInMonth : todayDate.getUTCDate();
  const daysLeft = Math.max(0, daysInMonth - dayOfMonth + 1);

  return rows.map((g) => {
    const current = solved.filter((s) =>
      g.kind === "TOTAL" ? true : g.kind === "TOPIC" ? topicsForProblem(s.slug, s.tags, s.patterns).some((t) => t.id === g.topicId) : s.difficulty === g.kind,
    ).length;
    const expected = Math.round((g.target * dayOfMonth) / daysInMonth);
    const status: GoalStatus = current >= g.target ? "done" : current >= expected + 1 ? "ahead" : current >= expected - Math.max(1, Math.round(g.target * 0.1)) ? "on_track" : "behind";
    return {
      id: g.id, month: g.month, kind: g.kind, topicId: g.topicId || null,
      label: g.kind === "TOTAL" ? "Problems solved" : g.kind === "TOPIC" ? `${TOPIC_BY_ID.get(g.topicId)?.name ?? g.topicId} problems` : `${g.kind[0]}${g.kind.slice(1).toLowerCase()} problems`,
      target: g.target, current, expected, status,
      perDayNeeded: current >= g.target || !daysLeft ? 0 : Math.ceil((g.target - current) / daysLeft),
    };
  });
}

const DIFF = { EASY: 0, MEDIUM: 1, HARD: 2 } as const;

/** Candidate problems for planning: interview focus topics first, then the skill-map pool. */
export async function planningPool(userId: string, focusTopics: string[], fallback: { slug: string; title: string; difficulty: "EASY" | "MEDIUM" | "HARD"; topic: string }[]) {
  const solved = new Set((await db.select({ slug: problems.slug }).from(userProblems).innerJoin(problems, eq(problems.id, userProblems.problemId))
    .where(eq(userProblems.userId, userId))).map((r) => r.slug));
  const focus = focusTopics.flatMap((id) => {
    const t = TOPIC_BY_ID.get(id);
    if (!t) return [];
    return NEETCODE.filter((p) => p.pattern === t.pattern && p.nc150 && !p.premium && !solved.has(p.slug))
      .sort((a, b) => DIFF[a.difficulty] - DIFF[b.difficulty])
      .map((p) => ({ slug: p.slug, title: p.title, difficulty: p.difficulty, topic: t.name }));
  });
  // Interleave focus topics so one topic doesn't fill the whole week.
  const byTopic = new Map<string, typeof focus>();
  for (const p of focus) byTopic.set(p.topic, [...(byTopic.get(p.topic) ?? []), p]);
  const interleaved: typeof focus = [];
  while ([...byTopic.values()].some((l) => l.length)) for (const l of byTopic.values()) if (l.length) interleaved.push(l.shift()!);
  const seen = new Set<string>();
  return [...interleaved, ...fallback].filter((p) => !solved.has(p.slug) && !seen.has(p.slug) && seen.add(p.slug));
}

import { and, asc, eq, gte, isNotNull, lte, ne, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import { leetcodeSnapshots, problems, userProblems, type Difficulty } from "../db/schema.js";
import { addDays, calendarToDays, computeStreaks, dayKey, mergeDays, startOfWeek, type DayCounts } from "./streaks.js";

const EMPTY = { EASY: 0, MEDIUM: 0, HARD: 0 } as Record<Difficulty, number>;

export async function getDashboard(userId: string, now = new Date()) {
  const today = dayKey(now);
  const snapshot = await db.query.leetcodeSnapshots.findFirst({ where: eq(leetcodeSnapshots.userId, userId) });

  // When LeetCode is linked, its own counts cover everything solved there (including history we
  // haven't imported), so we only add problems logged from other sources on top.
  const extraFilter = snapshot ? ne(problems.source, "LEETCODE") : undefined;

  const byDifficulty = await db
    .select({ difficulty: problems.difficulty, count: sql<number>`count(*)::int` })
    .from(userProblems)
    .innerJoin(problems, eq(problems.id, userProblems.problemId))
    .where(and(eq(userProblems.userId, userId), extraFilter))
    .groupBy(problems.difficulty);

  const extra = { ...EMPTY };
  for (const r of byDifficulty) extra[r.difficulty] = r.count;

  const easy = (snapshot?.easy ?? 0) + extra.EASY;
  const medium = (snapshot?.medium ?? 0) + extra.MEDIUM;
  const hard = (snapshot?.hard ?? 0) + extra.HARD;
  const total = easy + medium + hard;

  // Activity per day: LeetCode's calendar (submissions/day) plus our own logged solves that
  // LeetCode doesn't know about.
  const yearAgo = new Date(now.getTime() - 400 * 864e5);
  const solveRows = await db
    .select({ day: sql<string>`to_char(${userProblems.solvedAt} at time zone 'UTC', 'YYYY-MM-DD')`, count: sql<number>`count(*)::int` })
    .from(userProblems)
    .innerJoin(problems, eq(problems.id, userProblems.problemId))
    .where(and(eq(userProblems.userId, userId), gte(userProblems.solvedAt, yearAgo), extraFilter))
    .groupBy(sql`1`);
  const logged: DayCounts = new Map(solveRows.map((r) => [r.day, r.count]));
  const days = mergeDays(calendarToDays(snapshot?.calendar ?? {}), logged);
  const streaks = computeStreaks(days, today);

  // Heatmap: the last 52 full weeks plus this week, Monday-first.
  const heatStart = addDays(startOfWeek(today), -52 * 7);
  const heatmap: { date: string; count: number }[] = [];
  for (let d = heatStart; d <= today; d = addDays(d, 1)) heatmap.push({ date: d, count: days.get(d) ?? 0 });

  // This week (Mon–Sun) and last week, from problems we have individually (dated solves).
  const weekStart = startOfWeek(today);
  const allSolves = await db
    .select({ day: sql<string>`to_char(${userProblems.solvedAt} at time zone 'UTC', 'YYYY-MM-DD')`, count: sql<number>`count(*)::int` })
    .from(userProblems)
    .where(and(eq(userProblems.userId, userId), gte(userProblems.solvedAt, new Date(addDays(weekStart, -7) + "T00:00:00Z"))))
    .groupBy(sql`1`);
  const solvesByDay = new Map(allSolves.map((r) => [r.day, r.count]));
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(weekStart, i);
    return { date, count: solvesByDay.get(date) ?? 0 };
  });
  const thisWeek = week.reduce((s, d) => s + d.count, 0);
  const lastWeek = Array.from({ length: 7 }, (_, i) => solvesByDay.get(addDays(weekStart, i - 7)) ?? 0).reduce((a, b) => a + b, 0);

  const recent = await db
    .select({
      id: userProblems.id,
      solvedAt: userProblems.solvedAt,
      status: userProblems.status,
      hasNotes: sql<boolean>`coalesce(length(${userProblems.notes}), 0) > 0`,
      title: problems.title,
      frontendId: problems.frontendId,
      difficulty: problems.difficulty,
      tags: problems.tags,
      source: problems.source,
    })
    .from(userProblems)
    .innerJoin(problems, eq(problems.id, userProblems.problemId))
    .where(and(eq(userProblems.userId, userId), isNotNull(userProblems.solvedAt)))
    .orderBy(sql`${userProblems.solvedAt} desc`)
    .limit(6);

  const [dueRows, [{ dueCount }], mistakeRows, [{ notesCount }]] = await Promise.all([
    db.select({ id: userProblems.id, title: problems.title, frontendId: problems.frontendId, difficulty: problems.difficulty, tags: problems.tags, patterns: userProblems.patterns, lastReviewedAt: userProblems.lastReviewedAt, nextReviewAt: userProblems.nextReviewAt })
      .from(userProblems).innerJoin(problems, eq(problems.id, userProblems.problemId))
      .where(and(eq(userProblems.userId, userId), isNotNull(userProblems.nextReviewAt), lte(userProblems.nextReviewAt, now)))
      .orderBy(asc(userProblems.nextReviewAt)).limit(5),
    db.select({ dueCount: sql<number>`count(*)::int` }).from(userProblems)
      .where(and(eq(userProblems.userId, userId), isNotNull(userProblems.nextReviewAt), lte(userProblems.nextReviewAt, now))),
    db.select({ tag: sql<string>`m`, count: sql<number>`count(*)::int` })
      .from(sql`${userProblems}, unnest(${userProblems.mistakes}) as m`)
      .where(eq(userProblems.userId, userId))
      .groupBy(sql`m`).orderBy(sql`count(*) desc, m`).limit(6),
    db.select({ notesCount: sql<number>`count(*)::int` }).from(userProblems)
      .where(and(eq(userProblems.userId, userId), sql`(coalesce(length(${userProblems.notes}), 0) > 0 or ${userProblems.note} <> '{}'::jsonb)`)),
  ]);

  return {
    revision: { dueCount, due: dueRows },
    mistakes: mistakeRows,
    notesCount,
    totals: { total, easy, medium, hard },
    thisWeek,
    lastWeek,
    streaks,
    heatmap,
    week,
    recent,
    leetcode: snapshot
      ? { lastSyncedAt: snapshot.lastSyncedAt, lastError: snapshot.lastError, ranking: snapshot.ranking }
      : null,
  };
}

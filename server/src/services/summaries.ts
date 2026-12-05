/**
 * Progress summaries for many users at once (friends list, leaderboards, profiles).
 * Same rules as the dashboard: LeetCode's own totals and calendar when linked, plus problems
 * logged from other sources; individual dated solves for "this week".
 */
import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import { leetcodeSnapshots, problems, userProblems } from "../db/schema.js";
import { addDays, calendarToDays, computeStreaks, dayKey, mergeDays, startOfWeek, type DayCounts } from "./streaks.js";

export interface Summary {
  totalSolved: number;
  easy: number;
  medium: number;
  hard: number;
  currentStreak: number;
  longestStreak: number;
  activeDays: number;
  thisWeek: number;
}

const empty = (): Summary => ({ totalSolved: 0, easy: 0, medium: 0, hard: 0, currentStreak: 0, longestStreak: 0, activeDays: 0, thisWeek: 0 });

export async function getSummaries(userIds: string[], now = new Date()): Promise<Map<string, Summary>> {
  const out = new Map<string, Summary>(userIds.map((id) => [id, empty()]));
  if (!userIds.length) return out;
  const today = dayKey(now);
  const weekStart = new Date(startOfWeek(today) + "T00:00:00Z");

  const [snapshots, counts, days, week] = await Promise.all([
    db.select({ userId: leetcodeSnapshots.userId, easy: leetcodeSnapshots.easy, medium: leetcodeSnapshots.medium, hard: leetcodeSnapshots.hard, calendar: leetcodeSnapshots.calendar, synced: leetcodeSnapshots.lastSyncedAt })
      .from(leetcodeSnapshots).where(inArray(leetcodeSnapshots.userId, userIds)),
    db.select({ userId: userProblems.userId, difficulty: problems.difficulty, isLc: sql<boolean>`${problems.source} = 'LEETCODE'`, count: sql<number>`count(*)::int` })
      .from(userProblems).innerJoin(problems, eq(problems.id, userProblems.problemId))
      .where(inArray(userProblems.userId, userIds)).groupBy(userProblems.userId, problems.difficulty, sql`3`),
    db.select({ userId: userProblems.userId, day: sql<string>`to_char(${userProblems.solvedAt} at time zone 'UTC', 'YYYY-MM-DD')`, isLc: sql<boolean>`${problems.source} = 'LEETCODE'`, count: sql<number>`count(*)::int` })
      .from(userProblems).innerJoin(problems, eq(problems.id, userProblems.problemId))
      .where(and(inArray(userProblems.userId, userIds), gte(userProblems.solvedAt, new Date(now.getTime() - 400 * 864e5))))
      .groupBy(userProblems.userId, sql`2`, sql`3`),
    db.select({ userId: userProblems.userId, count: sql<number>`count(*)::int` })
      .from(userProblems).where(and(inArray(userProblems.userId, userIds), gte(userProblems.solvedAt, weekStart)))
      .groupBy(userProblems.userId),
  ]);

  // Only trust a snapshot that has actually synced.
  const snap = new Map(snapshots.filter((s) => s.synced).map((s) => [s.userId, s]));
  for (const [id, s] of out) {
    const sn = snap.get(id);
    if (sn) Object.assign(s, { easy: sn.easy, medium: sn.medium, hard: sn.hard });
  }
  for (const c of counts) {
    if (snap.has(c.userId) && c.isLc) continue; // LeetCode's totals already include these
    const s = out.get(c.userId)!;
    s[c.difficulty === "EASY" ? "easy" : c.difficulty === "MEDIUM" ? "medium" : "hard"] += c.count;
  }
  const logged = new Map<string, DayCounts>();
  for (const d of days) {
    if (snap.has(d.userId) && d.isLc) continue; // already in LeetCode's calendar
    const m = logged.get(d.userId) ?? new Map();
    m.set(d.day, (m.get(d.day) ?? 0) + d.count);
    logged.set(d.userId, m);
  }
  for (const w of week) out.get(w.userId)!.thisWeek = w.count;
  for (const [id, s] of out) {
    s.totalSolved = s.easy + s.medium + s.hard;
    const merged = mergeDays(calendarToDays(snap.get(id)?.calendar ?? {}), logged.get(id) ?? new Map());
    const st = computeStreaks(merged, today);
    Object.assign(s, { currentStreak: st.current, longestStreak: st.longest, activeDays: st.activeDays });
  }
  return out;
}

/** Day-by-day activity for one user's public heatmap (last 52 weeks + this week). */
export async function getHeatmap(userId: string, now = new Date()) {
  const today = dayKey(now);
  const snapshot = await db.query.leetcodeSnapshots.findFirst({ where: eq(leetcodeSnapshots.userId, userId) });
  const rows = await db
    .select({ day: sql<string>`to_char(${userProblems.solvedAt} at time zone 'UTC', 'YYYY-MM-DD')`, isLc: sql<boolean>`${problems.source} = 'LEETCODE'`, count: sql<number>`count(*)::int` })
    .from(userProblems).innerJoin(problems, eq(problems.id, userProblems.problemId))
    .where(and(eq(userProblems.userId, userId), gte(userProblems.solvedAt, new Date(now.getTime() - 400 * 864e5))))
    .groupBy(sql`1`, sql`2`);
  const logged: DayCounts = new Map();
  for (const r of rows) if (!(snapshot?.lastSyncedAt && r.isLc)) logged.set(r.day, (logged.get(r.day) ?? 0) + r.count);
  const days = mergeDays(calendarToDays(snapshot?.calendar ?? {}), logged);
  const start = addDays(startOfWeek(today), -52 * 7);
  const out: { date: string; count: number }[] = [];
  for (let d = start; d <= today; d = addDays(d, 1)) out.push({ date: d, count: days.get(d) ?? 0 });
  return out;
}

/**
 * The weekly report: one week (Mon–Sun in the user's local time) of solves, revision,
 * focus, planning, contests and friends, with a few plain-language highlights.
 */
import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import { focusSessions, problems, reviews, userProblems, users } from "../db/schema.js";
import { contestsBetween } from "./contests.js";
import { topicsForProblem } from "./learn.js";
import { addDay, getGoals, getPlan } from "./planning.js";
import { getSummaries } from "./summaries.js";

const DAY_MS = 864e5;
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const fmtMinutes = (m: number) => (m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}`);
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** @param start local Monday (YYYY-MM-DD); @param startAt that Monday's local midnight; @param today the user's local date */
export async function getWeeklyReport(userId: string, start: string, startAt: Date, today: string, friendIds: string[]) {
  const end = addDay(start, 6);
  const from = startAt;
  const to = new Date(startAt.getTime() + 7 * DAY_MS);
  const prevFrom = new Date(startAt.getTime() - 7 * DAY_MS);

  const [solvedRows, prevSolved, reviewRows, prevReviews, focusRows, prevFocus, plan, contests, friendSolves, notesRows] = await Promise.all([
    db.select({ id: userProblems.id, solvedAt: userProblems.solvedAt, mistakes: userProblems.mistakes, patterns: userProblems.patterns, title: problems.title, frontendId: problems.frontendId, slug: problems.slug, difficulty: problems.difficulty, tags: problems.tags })
      .from(userProblems).innerJoin(problems, eq(problems.id, userProblems.problemId))
      .where(and(eq(userProblems.userId, userId), gte(userProblems.solvedAt, from), lt(userProblems.solvedAt, to)))
      .orderBy(userProblems.solvedAt),
    db.select({ n: sql<number>`count(*)::int` }).from(userProblems).where(and(eq(userProblems.userId, userId), gte(userProblems.solvedAt, prevFrom), lt(userProblems.solvedAt, from))),
    db.select({ rating: reviews.rating, n: sql<number>`count(*)::int` }).from(reviews).where(and(eq(reviews.userId, userId), gte(reviews.reviewedAt, from), lt(reviews.reviewedAt, to))).groupBy(reviews.rating),
    db.select({ n: sql<number>`count(*)::int` }).from(reviews).where(and(eq(reviews.userId, userId), gte(reviews.reviewedAt, prevFrom), lt(reviews.reviewedAt, from))),
    db.select({ minutes: focusSessions.minutes, startedAt: focusSessions.startedAt }).from(focusSessions).where(and(eq(focusSessions.userId, userId), gte(focusSessions.startedAt, from), lt(focusSessions.startedAt, to))),
    db.select({ m: sql<number>`coalesce(sum(${focusSessions.minutes}), 0)::int` }).from(focusSessions).where(and(eq(focusSessions.userId, userId), gte(focusSessions.startedAt, prevFrom), lt(focusSessions.startedAt, from))),
    getPlan(userId, start, end),
    contestsBetween(userId, Math.floor(from.getTime() / 1000), Math.floor(to.getTime() / 1000)),
    friendIds.length
      ? db.select({ userId: userProblems.userId, n: sql<number>`count(*)::int` }).from(userProblems)
        .where(and(inArray(userProblems.userId, [userId, ...friendIds]), gte(userProblems.solvedAt, from), lt(userProblems.solvedAt, to))).groupBy(userProblems.userId)
      : Promise.resolve([]),
    db.select({ n: sql<number>`count(*)::int` }).from(userProblems)
      .where(and(eq(userProblems.userId, userId), gte(userProblems.updatedAt, from), lt(userProblems.updatedAt, to), sql`(coalesce(${userProblems.notes}, '') <> '' or ${userProblems.note} <> '{}'::jsonb)`)),
  ]);

  // Solves
  const byDay = Array(7).fill(0) as number[];
  const diff = { EASY: 0, MEDIUM: 0, HARD: 0 };
  const topicCount = new Map<string, number>();
  const mistakeCount = new Map<string, number>();
  for (const r of solvedRows) {
    const i = Math.min(6, Math.max(0, Math.floor((r.solvedAt!.getTime() - from.getTime()) / DAY_MS)));
    byDay[i]++;
    diff[r.difficulty]++;
    for (const t of topicsForProblem(r.slug, r.tags, r.patterns)) topicCount.set(t.name, (topicCount.get(t.name) ?? 0) + 1);
    for (const m of r.mistakes) mistakeCount.set(m, (mistakeCount.get(m) ?? 0) + 1);
  }
  const total = solvedRows.length;
  const prevTotal = prevSolved[0]?.n ?? 0;
  const topics = [...topicCount].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 6);
  const mistakes = [...mistakeCount].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count).slice(0, 4);

  // Revision, focus, plan
  const rev = { total: 0, HARD: 0, OK: 0, EASY: 0 };
  for (const r of reviewRows) { rev[r.rating] = r.n; rev.total += r.n; }
  const focusMinutes = focusRows.reduce((s, r) => s + r.minutes, 0);
  const focusByDay = Array(7).fill(0) as number[];
  for (const r of focusRows) focusByDay[Math.min(6, Math.max(0, Math.floor((r.startedAt.getTime() - from.getTime()) / DAY_MS)))] += r.minutes;
  const planDone = plan.filter((p) => p.done || p.autoDone).length;

  // Friends (people with at least one solve, plus me)
  let friends: { username: string; displayName: string | null; avatarUrl: string | null; me: boolean; solved: number }[] = [];
  if (friendIds.length) {
    const people = await db.select({ id: users.id, username: users.username, displayName: users.displayName, avatarUrl: users.avatarUrl }).from(users).where(inArray(users.id, [userId, ...friendIds]));
    const counts = new Map(friendSolves.map((f) => [f.userId, f.n]));
    friends = people.map((p) => ({ username: p.username, displayName: p.displayName, avatarUrl: p.avatarUrl, me: p.id === userId, solved: counts.get(p.id) ?? 0 }))
      .filter((p) => p.me || p.solved > 0).sort((a, b) => b.solved - a.solved || Number(b.me) - Number(a.me)).slice(0, 8);
  }

  const isCurrent = today >= start && today <= end;
  const summary = (await getSummaries([userId])).get(userId)!;
  const goals = await getGoals(userId, end.slice(0, 7), today < end ? today : end);

  // Highlights
  const highlights: string[] = [];
  if (total) {
    const best = byDay.indexOf(Math.max(...byDay));
    highlights.push(`You solved ${plural(total, "problem")}${prevTotal || total ? (total > prevTotal ? `, ${total - prevTotal} more than the week before` : total < prevTotal ? `, ${prevTotal - total} fewer than the week before` : ", the same as the week before") : ""}.`);
    if (byDay[best] > 1) highlights.push(`Your best day was ${DAYS[best]} with ${plural(byDay[best], "problem")}.`);
    const hard = solvedRows.filter((r) => r.difficulty === "HARD");
    if (hard.length) highlights.push(hard.length === 1 ? `You took on a Hard one: ${hard[0].title}.` : `You took on ${hard.length} Hard problems.`);
    if (topics[0]) highlights.push(`Most practised: ${topics[0].name}${topics[1] ? ` and ${topics[1].name}` : ""}.`);
  } else if (prevTotal) highlights.push(`No new problems this week, after ${plural(prevTotal, "problem")} the week before.`);
  if (rev.total) highlights.push(`You revised ${plural(rev.total, "problem")}${rev.HARD ? `; ${rev.HARD} felt hard and will come back sooner` : ""}.`);
  if (focusMinutes) highlights.push(`${fmtMinutes(focusMinutes)} of focused practice.`);
  if (plan.length) highlights.push(`Finished ${planDone} of ${plural(plan.length, "planned task")}.`);
  for (const c of contests) highlights.push(`${c.title}: solved ${c.solved}/${c.total}, rank ${c.ranking.toLocaleString("en-US")}${c.change !== null ? `, rating ${c.change >= 0 ? "+" : ""}${c.change} to ${c.rating}` : ""}.`);
  if (mistakes[0]) highlights.push(`Watch out for "${mistakes[0].tag}"; it showed up ${plural(mistakes[0].count, "time")}.`);
  const top = friends[0];
  if (top && friends.length > 1) highlights.push(top.me ? "You solved the most among your friends." : `${top.displayName ?? top.username} led your friends with ${plural(top.solved, "problem")}.`);

  return {
    week: { start, end, isCurrent },
    solved: {
      total, prevTotal, easy: diff.EASY, medium: diff.MEDIUM, hard: diff.HARD, byDay,
      activeDays: byDay.filter(Boolean).length,
      problems: solvedRows.map((r) => ({ id: r.id, title: r.title, frontendId: r.frontendId, difficulty: r.difficulty, solvedAt: r.solvedAt })),
    },
    topics,
    mistakes,
    notesWritten: notesRows[0]?.n ?? 0,
    revision: { total: rev.total, hard: rev.HARD, ok: rev.OK, easy: rev.EASY, prevTotal: prevReviews[0]?.n ?? 0 },
    focus: { minutes: focusMinutes, sessions: focusRows.length, prevMinutes: prevFocus[0]?.m ?? 0, byDay: focusByDay },
    plan: { total: plan.length, done: planDone },
    goals: goals.map((g) => ({ label: g.label, current: g.current, target: g.target, status: g.status })),
    streak: { current: isCurrent ? summary.currentStreak : null, longest: summary.longestStreak },
    contests,
    friends,
    highlights,
  };
}

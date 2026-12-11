/**
 * Topic tracks (work through one topic's NeetCode 150 problems, Easy to Hard, on your own) and
 * the weekly topic challenge (the same topic for everyone each week, with a leaderboard).
 */
import { and, eq, gte, inArray, isNotNull, isNull, lt } from "drizzle-orm";
import { db } from "../db/index.js";
import { problems, topicTracks, userProblems, users, weeklyEntries } from "../db/schema.js";
import { TOPIC_BY_ID, TOPICS, type Topic } from "../data/topics.js";
import { leetcodeUrl, NEETCODE, topicsForProblem, videoUrl, type NcProblem } from "./learn.js";

const DAY = 86_400_000;
const DIFF = { EASY: 0, MEDIUM: 1, HARD: 2 } as const;

/** A topic's NeetCode 150 problems, Easy first, keeping the roadmap order within each level. */
export function trackProblems(topic: Topic): NcProblem[] {
  return NEETCODE.filter((p) => p.nc150 && p.pattern === topic.pattern)
    .map((p, i) => ({ p, i }))
    .sort((a, b) => DIFF[a.p.difficulty] - DIFF[b.p.difficulty] || a.i - b.i)
    .map(({ p }) => p);
}

async function solvedSlugs(userId: string) {
  const rows = await db.select({ slug: problems.slug }).from(userProblems).innerJoin(problems, eq(problems.id, userProblems.problemId))
    .where(and(eq(userProblems.userId, userId), eq(userProblems.status, "SOLVED")));
  return new Set(rows.map((r) => r.slug));
}

/** Marks tracks finished once every problem is solved (the user keeps "finished" even if they later un-solve one). */
async function markFinished(userId: string, rows: (typeof topicTracks.$inferSelect)[], solved: Set<string>) {
  const done = rows.filter((r) => !r.completedAt && TOPIC_BY_ID.has(r.topicId) && trackProblems(TOPIC_BY_ID.get(r.topicId)!).every((p) => solved.has(p.slug)));
  if (!done.length) return;
  const now = new Date();
  await db.update(topicTracks).set({ completedAt: now })
    .where(and(eq(topicTracks.userId, userId), inArray(topicTracks.topicId, done.map((d) => d.topicId)), isNull(topicTracks.completedAt)));
  for (const d of done) d.completedAt = now;
}

const trackState = (row: typeof topicTracks.$inferSelect | undefined, today: string) =>
  row ? { startedAt: row.startedAt, deadline: row.deadline, completedAt: row.completedAt, overdue: Boolean(row.deadline && !row.completedAt && row.deadline < today) } : null;

export async function listTracks(userId: string, today: string) {
  const [solved, rows] = await Promise.all([solvedSlugs(userId), db.select().from(topicTracks).where(eq(topicTracks.userId, userId))]);
  await markFinished(userId, rows, solved);
  const byTopic = new Map(rows.map((r) => [r.topicId, r]));
  return TOPICS.map((t) => {
    const list = trackProblems(t);
    return {
      id: t.id, name: t.name, group: t.track, description: t.description, prereqs: t.prereqs,
      total: list.length, solved: list.filter((p) => solved.has(p.slug)).length,
      byDifficulty: (["EASY", "MEDIUM", "HARD"] as const).map((d) => ({ difficulty: d, total: list.filter((p) => p.difficulty === d).length, solved: list.filter((p) => p.difficulty === d && solved.has(p.slug)).length })),
      mine: trackState(byTopic.get(t.id), today),
    };
  });
}

export async function getTrack(userId: string, topicId: string, today: string) {
  const topic = TOPIC_BY_ID.get(topicId);
  if (!topic) return null;
  const [solved, rows] = await Promise.all([solvedSlugs(userId), db.select().from(topicTracks).where(and(eq(topicTracks.userId, userId), eq(topicTracks.topicId, topicId)))]);
  await markFinished(userId, rows, solved);
  const list = trackProblems(topic);
  const next = list.find((p) => !solved.has(p.slug));
  return {
    id: topic.id, name: topic.name, group: topic.track, description: topic.description,
    prereqs: topic.prereqs.map((id) => ({ id, name: TOPIC_BY_ID.get(id)?.name ?? id })),
    total: list.length,
    solved: list.filter((p) => solved.has(p.slug)).length,
    nextSlug: next?.slug ?? null,
    problems: list.map((p) => ({ slug: p.slug, title: p.title, difficulty: p.difficulty, url: leetcodeUrl(p.slug), video: p.video ? videoUrl(p.video) : null, premium: p.premium, solved: solved.has(p.slug) })),
    mine: trackState(rows[0], today),
  };
}

export async function startTrack(userId: string, topicId: string, deadline: string | null) {
  await db.insert(topicTracks).values({ userId, topicId, deadline })
    .onConflictDoUpdate({ target: [topicTracks.userId, topicTracks.topicId], set: { deadline } });
}

export async function leaveTrack(userId: string, topicId: string) {
  await db.delete(topicTracks).where(and(eq(topicTracks.userId, userId), eq(topicTracks.topicId, topicId)));
}

// ---- Weekly topic challenge ----

/** Monday (UTC) of the week containing `now`, as YYYY-MM-DD. */
export function weekOf(now = new Date()) {
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

// Weeks are numbered from Monday 5 January 2026, so the topic order is the same for everyone.
const EPOCH = Date.UTC(2026, 0, 5);
// Topics with too few NeetCode 150 problems for a 5-problem week are skipped.
const ROTATION = TOPICS.filter((t) => trackProblems(t).length >= 3);

export function weeklyTopic(week: string): { topic: Topic; target: number } {
  const n = Math.floor((Date.parse(`${week}T00:00:00Z`) - EPOCH) / (7 * DAY));
  const topic = ROTATION[((n % ROTATION.length) + ROTATION.length) % ROTATION.length];
  return { topic, target: Math.min(5, trackProblems(topic).length) };
}

/** Problems in `topic` each user solved between start and end. */
async function weekSolves(userIds: string[], topic: Topic, start: Date, end: Date) {
  const counts = new Map<string, number>(userIds.map((id) => [id, 0]));
  if (!userIds.length) return counts;
  const rows = await db.select({ userId: userProblems.userId, slug: problems.slug, tags: problems.tags, patterns: userProblems.patterns })
    .from(userProblems).innerJoin(problems, eq(problems.id, userProblems.problemId))
    .where(and(inArray(userProblems.userId, userIds), isNotNull(userProblems.solvedAt), gte(userProblems.solvedAt, start), lt(userProblems.solvedAt, end)));
  for (const r of rows) {
    if (topicsForProblem(r.slug, r.tags, r.patterns).some((t) => t.id === topic.id)) counts.set(r.userId, (counts.get(r.userId) ?? 0) + 1);
  }
  return counts;
}

export async function getWeekly(userId: string, now = new Date()) {
  const week = weekOf(now);
  const { topic, target } = weeklyTopic(week);
  const start = new Date(`${week}T00:00:00Z`);
  const end = new Date(start.getTime() + 7 * DAY);
  const entries = await db.select({ userId: weeklyEntries.userId, completedAt: weeklyEntries.completedAt, username: users.username, displayName: users.displayName, avatarUrl: users.avatarUrl, profilePublic: users.profilePublic })
    .from(weeklyEntries).innerJoin(users, eq(users.id, weeklyEntries.userId)).where(eq(weeklyEntries.week, week));
  const ids = [...new Set([userId, ...entries.map((e) => e.userId)])];
  const counts = await weekSolves(ids, topic, start, end);

  // Remember who reached the target (for the badge), the first time we notice.
  const reached = entries.filter((e) => !e.completedAt && (counts.get(e.userId) ?? 0) >= target).map((e) => e.userId);
  if (reached.length) {
    await db.update(weeklyEntries).set({ completedAt: now }).where(and(eq(weeklyEntries.week, week), inArray(weeklyEntries.userId, reached), isNull(weeklyEntries.completedAt)));
  }

  const solved = await solvedSlugs(userId);
  const joined = entries.some((e) => e.userId === userId);
  const board = entries
    .filter((e) => e.profilePublic || e.userId === userId)
    .map((e) => ({ username: e.username, displayName: e.displayName, avatarUrl: e.avatarUrl, count: counts.get(e.userId) ?? 0, done: (counts.get(e.userId) ?? 0) >= target, me: e.userId === userId }))
    .sort((a, b) => b.count - a.count || a.username.localeCompare(b.username))
    .slice(0, 25);
  // The last week's topic, for a "last week" line.
  const prev = weeklyTopic(weekOf(new Date(start.getTime() - DAY)));
  return {
    week, startsAt: start, endsAt: end,
    topic: { id: topic.id, name: topic.name, description: topic.description },
    target,
    joined,
    myCount: counts.get(userId) ?? 0,
    participants: entries.length,
    finishers: entries.filter((e) => (counts.get(e.userId) ?? 0) >= target).length,
    leaderboard: board,
    suggestions: trackProblems(topic).filter((p) => !solved.has(p.slug) && !p.premium).slice(0, 6)
      .map((p) => ({ slug: p.slug, title: p.title, difficulty: p.difficulty, url: leetcodeUrl(p.slug) })),
    nextTopic: weeklyTopic(weekOf(end)).topic.name,
    lastTopic: prev.topic.name,
  };
}

export async function joinWeekly(userId: string, join: boolean, now = new Date()) {
  const week = weekOf(now);
  if (join) await db.insert(weeklyEntries).values({ userId, week }).onConflictDoNothing();
  else await db.delete(weeklyEntries).where(and(eq(weeklyEntries.userId, userId), eq(weeklyEntries.week, week)));
}

/** Weekly challenges this user finished (for achievements). */
export async function weeklyWins(userId: string) {
  const rows = await db.select({ week: weeklyEntries.week }).from(weeklyEntries).where(and(eq(weeklyEntries.userId, userId), isNotNull(weeklyEntries.completedAt)));
  return rows.length;
}

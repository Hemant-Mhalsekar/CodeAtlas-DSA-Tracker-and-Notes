/**
 * Mock interviews: pick problems for a timed session, then score it from the outcomes
 * (60%) and the user's self-review (40%).
 */
import { and, desc, eq } from "drizzle-orm";
import { db } from "../db/index.js";
import { mockInterviews, problems, userProblems, type MockOutcome, type MockProblem, type MockRatings } from "../db/schema.js";
import { TOPIC_BY_ID, TOPIC_BY_PATTERN } from "../data/topics.js";
import { NEETCODE, type NcProblem } from "./learn.js";

export const LEVELS = {
  EASY_MEDIUM: ["EASY", "MEDIUM", "MEDIUM"],
  MEDIUM: ["MEDIUM", "MEDIUM", "MEDIUM"],
  MEDIUM_HARD: ["MEDIUM", "HARD", "MEDIUM"],
  HARD: ["HARD", "HARD", "HARD"],
} as const;
export type Level = keyof typeof LEVELS;

const shuffle = <T>(a: T[], rand: () => number) => {
  const out = [...a];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
};

/** Chooses `count` problems for the level, from the given topics first, avoiding solved and recently used ones when possible. */
export async function pickProblems(userId: string, level: Level, count: number, topicIds: string[], includeSolved: boolean, rand = Math.random): Promise<MockProblem[]> {
  const [solvedRows, recent] = await Promise.all([
    db.select({ slug: problems.slug }).from(userProblems).innerJoin(problems, eq(problems.id, userProblems.problemId)).where(eq(userProblems.userId, userId)),
    db.select({ problems: mockInterviews.problems }).from(mockInterviews).where(eq(mockInterviews.userId, userId)).orderBy(desc(mockInterviews.startedAt)).limit(10),
  ]);
  const solved = new Set(solvedRows.map((r) => r.slug));
  const used = new Set(recent.flatMap((m) => m.problems.map((p) => p.slug)));
  const patterns = new Set(topicIds.map((id) => TOPIC_BY_ID.get(id)?.pattern).filter(Boolean));
  const all = NEETCODE.filter((p) => !p.premium);
  const chosen: NcProblem[] = [];
  for (const difficulty of LEVELS[level].slice(0, count)) {
    const ok = (p: NcProblem) => p.difficulty === difficulty && !chosen.some((c) => c.slug === p.slug);
    // Most to least strict: topic + fresh + unsolved + NC150 … down to anything of that difficulty.
    const tiers: ((p: NcProblem) => boolean)[] = [
      (p) => (!patterns.size || patterns.has(p.pattern)) && !used.has(p.slug) && (includeSolved || !solved.has(p.slug)) && p.nc150,
      (p) => (!patterns.size || patterns.has(p.pattern)) && !used.has(p.slug) && (includeSolved || !solved.has(p.slug)),
      (p) => (!patterns.size || patterns.has(p.pattern)) && !used.has(p.slug),
      (p) => !used.has(p.slug) && (includeSolved || !solved.has(p.slug)),
      () => true,
    ];
    for (const tier of tiers) {
      const pool = all.filter((p) => ok(p) && tier(p));
      if (pool.length) { chosen.push(shuffle(pool, rand)[0]); break; }
    }
  }
  return chosen.map((p) => ({ slug: p.slug, title: p.title, difficulty: p.difficulty, topic: TOPIC_BY_PATTERN.get(p.pattern)?.name ?? p.pattern, outcome: "PENDING" as MockOutcome, doneAtSec: null, notes: "" }));
}

const WEIGHT: Record<MockOutcome, number> = { SOLVED: 1, PARTIAL: 0.5, UNSOLVED: 0, PENDING: 0 };
export function scoreMock(list: MockProblem[], r: MockRatings) {
  const outcome = list.length ? list.reduce((s, p) => s + WEIGHT[p.outcome], 0) / list.length : 0;
  const review = (r.problemSolving + r.communication + r.code + r.complexity) / 20;
  return Math.round(outcome * 60 + review * 40);
}

type Mock = typeof mockInterviews.$inferSelect;
export const mockView = (m: Mock) => ({
  id: m.id, status: m.status, minutes: m.minutes, level: m.level, topics: m.topics,
  topicNames: m.topics.map((t) => TOPIC_BY_ID.get(t)?.name ?? t),
  problems: m.problems.map((p) => ({ ...p, url: `https://leetcode.com/problems/${p.slug}/` })),
  startedAt: m.startedAt, endsAt: new Date(m.startedAt.getTime() + m.minutes * 60e3), finishedAt: m.finishedAt,
  ratings: m.ratings, reflection: m.reflection, score: m.score,
  usedSec: m.finishedAt ? Math.round((m.finishedAt.getTime() - m.startedAt.getTime()) / 1000) : null,
});

export async function mockStats(userId: string) {
  const done = await db.select().from(mockInterviews).where(and(eq(mockInterviews.userId, userId), eq(mockInterviews.status, "FINISHED"))).orderBy(desc(mockInterviews.startedAt));
  const scores = done.map((m) => m.score ?? 0);
  const byDiff = { EASY: { total: 0, solved: 0, secs: [] as number[] }, MEDIUM: { total: 0, solved: 0, secs: [] as number[] }, HARD: { total: 0, solved: 0, secs: [] as number[] } };
  const topicMiss = new Map<string, { total: number; missed: number }>();
  let prevSec = 0;
  for (const m of done) {
    prevSec = 0;
    for (const p of [...m.problems].sort((a, b) => (a.doneAtSec ?? Infinity) - (b.doneAtSec ?? Infinity))) {
      const d = byDiff[p.difficulty];
      d.total++;
      if (p.outcome === "SOLVED") { d.solved++; if (p.doneAtSec !== null) d.secs.push(p.doneAtSec - prevSec); }
      if (p.doneAtSec !== null) prevSec = p.doneAtSec;
      const t = topicMiss.get(p.topic) ?? { total: 0, missed: 0 };
      t.total++;
      if (p.outcome !== "SOLVED") t.missed++;
      topicMiss.set(p.topic, t);
    }
  }
  const avg = (a: number[]) => (a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null);
  return {
    count: done.length,
    avgScore: avg(scores),
    bestScore: scores.length ? Math.max(...scores) : null,
    trend: done.slice(0, 20).reverse().map((m) => ({ id: m.id, date: m.startedAt, score: m.score ?? 0 })),
    byDifficulty: (["EASY", "MEDIUM", "HARD"] as const).map((k) => ({ difficulty: k, attempted: byDiff[k].total, solved: byDiff[k].solved, avgSolveSec: avg(byDiff[k].secs) })),
    weakTopics: [...topicMiss].filter(([, v]) => v.missed > 0).map(([topic, v]) => ({ topic, missed: v.missed, total: v.total })).sort((a, b) => b.missed - a.missed || b.total - a.total).slice(0, 5),
  };
}

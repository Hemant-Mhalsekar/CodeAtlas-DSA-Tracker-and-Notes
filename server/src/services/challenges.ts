/**
 * Friend challenges. A challenge is "solve `target` problems of `kind` between startsAt and endsAt".
 * Progress is derived from each member's solves in that window; the winner is whoever reached the
 * target first (the time of their target-th qualifying solve), otherwise the most solved at the end.
 */
import { and, eq, gte, inArray, lt, ne } from "drizzle-orm";
import { db } from "../db/index.js";
import { challengeMembers, challenges, problems, userProblems, users, type Difficulty } from "../db/schema.js";
import { TOPIC_BY_ID } from "../data/topics.js";
import { topicsForProblem } from "./learn.js";

export type ChallengeKind = "TOTAL" | "EASY" | "MEDIUM" | "HARD" | "TOPIC";
type Solve = { userId: string; solvedAt: Date; slug: string; title: string; frontendId: string | null; difficulty: Difficulty; tags: string[]; patterns: string[] };

export const kindLabel = (kind: ChallengeKind, topicId: string, n?: number) => {
  const noun = n === 1 ? "problem" : "problems";
  return kind === "TOTAL" ? noun : kind === "TOPIC" ? `${TOPIC_BY_ID.get(topicId)?.name ?? topicId} ${noun}` : `${kind[0]}${kind.slice(1).toLowerCase()} ${noun}`;
};

const matches = (c: { kind: ChallengeKind; topicId: string }, s: Solve) =>
  c.kind === "TOTAL" ? true : c.kind === "TOPIC" ? topicsForProblem(s.slug, s.tags, s.patterns).some((t) => t.id === c.topicId) : s.difficulty === c.kind;

/** All challenges the user is invited to or in (not declined), with everyone's progress. */
export async function loadChallenges(userId: string, onlyId?: string, now = new Date()) {
  const mine = await db.select({ challengeId: challengeMembers.challengeId }).from(challengeMembers)
    .where(and(eq(challengeMembers.userId, userId), ne(challengeMembers.status, "DECLINED"), ...(onlyId ? [eq(challengeMembers.challengeId, onlyId)] : [])));
  const ids = mine.map((m) => m.challengeId);
  if (!ids.length) return [];
  const [rows, members] = await Promise.all([
    db.select().from(challenges).where(inArray(challenges.id, ids)),
    db.select({ challengeId: challengeMembers.challengeId, userId: challengeMembers.userId, status: challengeMembers.status, username: users.username, displayName: users.displayName, avatarUrl: users.avatarUrl })
      .from(challengeMembers).innerJoin(users, eq(users.id, challengeMembers.userId))
      .where(and(inArray(challengeMembers.challengeId, ids), ne(challengeMembers.status, "DECLINED"))),
  ]);
  const joined = [...new Set(members.filter((m) => m.status === "JOINED").map((m) => m.userId))];
  const from = new Date(Math.min(...rows.map((r) => r.startsAt.getTime())));
  const to = new Date(Math.min(now.getTime() + 1, Math.max(...rows.map((r) => r.endsAt.getTime()))));
  const solves: Solve[] = joined.length && from < to
    ? (await db.select({ userId: userProblems.userId, solvedAt: userProblems.solvedAt, slug: problems.slug, title: problems.title, frontendId: problems.frontendId, difficulty: problems.difficulty, tags: problems.tags, patterns: userProblems.patterns })
      .from(userProblems).innerJoin(problems, eq(problems.id, userProblems.problemId))
      .where(and(inArray(userProblems.userId, joined), gte(userProblems.solvedAt, from), lt(userProblems.solvedAt, to)))
      .orderBy(userProblems.solvedAt)) as Solve[]
    : [];

  return rows.map((c) => {
    const inThis = new Set(members.filter((m) => m.challengeId === c.id && m.status === "JOINED").map((m) => m.userId));
    const inWindow = solves.filter((s) => inThis.has(s.userId) && s.solvedAt >= c.startsAt && s.solvedAt < c.endsAt && matches(c, s));
    const status = now < c.startsAt ? "upcoming" : now >= c.endsAt ? "finished" : "active";
    const people = members.filter((m) => m.challengeId === c.id).map((m) => {
      const own = m.status === "JOINED" ? inWindow.filter((s) => s.userId === m.userId) : [];
      return {
        userId: m.userId, username: m.username, displayName: m.displayName, avatarUrl: m.avatarUrl,
        status: m.status, me: m.userId === userId, creator: m.userId === c.creatorId,
        count: own.length,
        completedAt: own.length >= c.target ? own[c.target - 1].solvedAt : null,
        lastSolveAt: own.at(-1)?.solvedAt ?? null,
      };
    });
    const ranked = people.filter((p) => p.status === "JOINED").sort((a, b) =>
      a.completedAt && b.completedAt ? a.completedAt.getTime() - b.completedAt.getTime()
        : a.completedAt ? -1 : b.completedAt ? 1
          : b.count - a.count || (a.lastSolveAt?.getTime() ?? Infinity) - (b.lastSolveAt?.getTime() ?? Infinity));
    const invited = people.filter((p) => p.status === "INVITED");
    // Winners: first to the target; at the end with nobody there, everyone tied on the most solved.
    const first = ranked[0];
    const winners = first?.completedAt ? [first.userId]
      : status === "finished" && first?.count ? ranked.filter((p) => p.count === first.count).map((p) => p.userId) : [];
    const me = people.find((p) => p.me)!;
    return {
      id: c.id, title: c.title, kind: c.kind, topicId: c.topicId || null, target: c.target,
      label: kindLabel(c.kind, c.topicId, c.target),
      startsAt: c.startsAt, endsAt: c.endsAt, status,
      myStatus: me.status, isCreator: c.creatorId === userId,
      creator: people.find((p) => p.creator) ?? null,
      members: ranked.map((p, i) => ({ ...p, rank: i + 1, winner: winners.includes(p.userId) })),
      invited,
      recent: inWindow.slice(-8).reverse().map((s) => {
        const p = people.find((x) => x.userId === s.userId)!;
        return { username: p.username, displayName: p.displayName, me: p.me, title: s.title, frontendId: s.frontendId, difficulty: s.difficulty, solvedAt: s.solvedAt };
      }),
    };
  });
}

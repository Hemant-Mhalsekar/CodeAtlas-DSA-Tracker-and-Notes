/**
 * Achievements: milestones computed from what a user has done. Definitions live here; the
 * user_achievements table remembers when each was first earned and whether the app has
 * celebrated it yet. Nothing is ever taken away once earned.
 */
import { and, eq, inArray, isNotNull, ne, or, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import {
  challengeMembers, challenges, focusSessions, friendships, leetcodeSnapshots, mockInterviews, reviews, userAchievements, userProblems,
} from "../db/schema.js";
import { getSkillMap } from "./learn.js";
import { getSummaries } from "./summaries.js";
import { weeklyWins } from "./topics.js";

export type Tier = "bronze" | "silver" | "gold";
export type Group = "Solving" | "Consistency" | "Notes & revision" | "Skills" | "Practice" | "Social";

export interface AchievementStats {
  solved: number;
  hard: number;
  longestStreak: number;
  notes: number;
  reviews: number;
  topicsCompleted: number;
  topicsTotal: number;
  topicsStarted: number;
  mocks: number;
  bestMock: number;
  focusMinutes: number;
  friends: number;
  challenges: number;
  sharedNotes: number;
  contests: number;
  weeklyWins: number;
}

interface Definition {
  id: string;
  name: string;
  description: string;
  /** Icon name the website maps to a lucide icon. */
  icon: string;
  tier: Tier;
  group: Group;
  stat: keyof AchievementStats;
  target: number | ((s: AchievementStats) => number);
}

const solved = (id: string, n: number, name: string, tier: Tier): Definition =>
  ({ id, name, description: `Solve ${n} problem${n === 1 ? "" : "s"}`, icon: n >= 250 ? "trophy" : "check", tier, group: "Solving", stat: "solved", target: n });
const streak = (n: number, name: string, tier: Tier): Definition =>
  ({ id: `streak-${n}`, name, description: `Solve something ${n} days in a row`, icon: "flame", tier, group: "Consistency", stat: "longestStreak", target: n });

export const ACHIEVEMENTS: Definition[] = [
  solved("solved-1", 1, "First steps", "bronze"),
  solved("solved-10", 10, "Warming up", "bronze"),
  solved("solved-50", 50, "Half century", "silver"),
  solved("solved-100", 100, "Centurion", "silver"),
  solved("solved-250", 250, "Problem crusher", "gold"),
  solved("solved-500", 500, "Algorithm ace", "gold"),
  { id: "hard-1", name: "Into the deep end", description: "Solve your first Hard problem", icon: "mountain", tier: "bronze", group: "Solving", stat: "hard", target: 1 },
  { id: "hard-25", name: "Hard hitter", description: "Solve 25 Hard problems", icon: "mountain", tier: "gold", group: "Solving", stat: "hard", target: 25 },

  streak(3, "On a roll", "bronze"),
  streak(7, "Week streak", "bronze"),
  streak(30, "Month of code", "silver"),
  streak(100, "Unstoppable", "gold"),

  { id: "notes-1", name: "Note to self", description: "Write your first note", icon: "pen", tier: "bronze", group: "Notes & revision", stat: "notes", target: 1 },
  { id: "notes-25", name: "Note taker", description: "Keep notes on 25 problems", icon: "notebook", tier: "silver", group: "Notes & revision", stat: "notes", target: 25 },
  { id: "notes-100", name: "Archivist", description: "Keep notes on 100 problems", icon: "library", tier: "gold", group: "Notes & revision", stat: "notes", target: 100 },
  { id: "review-1", name: "Back for more", description: "Finish your first revision", icon: "rotate", tier: "bronze", group: "Notes & revision", stat: "reviews", target: 1 },
  { id: "review-50", name: "Spaced out", description: "Finish 50 revisions", icon: "brain", tier: "silver", group: "Notes & revision", stat: "reviews", target: 50 },
  { id: "review-200", name: "Memory palace", description: "Finish 200 revisions", icon: "brain", tier: "gold", group: "Notes & revision", stat: "reviews", target: 200 },

  { id: "topic-start-5", name: "Explorer", description: "Solve problems in 5 skill-map topics", icon: "compass", tier: "bronze", group: "Skills", stat: "topicsStarted", target: 5 },
  { id: "topic-1", name: "Pattern master", description: "Finish every NeetCode 150 problem in a topic", icon: "target", tier: "silver", group: "Skills", stat: "topicsCompleted", target: 1 },
  { id: "topic-all", name: "Roadmap complete", description: "Finish every topic on the skill map", icon: "map", tier: "gold", group: "Skills", stat: "topicsCompleted", target: (s) => s.topicsTotal },

  { id: "mock-1", name: "Under pressure", description: "Finish a mock interview", icon: "timer", tier: "bronze", group: "Practice", stat: "mocks", target: 1 },
  { id: "mock-90", name: "Interview ready", description: "Score 90 or more in a mock interview", icon: "award", tier: "gold", group: "Practice", stat: "bestMock", target: 90 },
  { id: "focus-600", name: "Deep work", description: "Log 10 hours of focus time", icon: "hourglass", tier: "silver", group: "Practice", stat: "focusMinutes", target: 600 },
  { id: "contest-1", name: "Contestant", description: "Take part in a LeetCode contest", icon: "swords", tier: "bronze", group: "Practice", stat: "contests", target: 1 },

  { id: "friend-1", name: "Study buddy", description: "Add a friend", icon: "users", tier: "bronze", group: "Social", stat: "friends", target: 1 },
  { id: "challenge-1", name: "Challenger", description: "Start or join a friend challenge", icon: "flag", tier: "bronze", group: "Social", stat: "challenges", target: 1 },
  { id: "share-1", name: "Open book", description: "Share a note", icon: "share", tier: "bronze", group: "Social", stat: "sharedNotes", target: 1 },
  { id: "weekly-1", name: "Topic of the week", description: "Finish a weekly topic challenge", icon: "calendar", tier: "bronze", group: "Practice", stat: "weeklyWins", target: 1 },
  { id: "weekly-4", name: "Regular", description: "Finish 4 weekly topic challenges", icon: "calendar", tier: "silver", group: "Practice", stat: "weeklyWins", target: 4 },
];

const count = sql<number>`count(*)::int`;

export async function achievementStats(userId: string): Promise<AchievementStats> {
  const [summary, [notes], [rev], skill, [mocks], [focus], [friends], [chal], [shared], snap, weekly] = await Promise.all([
    getSummaries([userId]).then((m) => m.get(userId)!),
    db.select({ n: count }).from(userProblems)
      .where(and(eq(userProblems.userId, userId), sql`(coalesce(length(${userProblems.notes}), 0) > 0 or ${userProblems.note} <> '{}'::jsonb)`)),
    db.select({ n: count }).from(reviews).where(eq(reviews.userId, userId)),
    getSkillMap(userId),
    db.select({ n: count, best: sql<number>`coalesce(max(${mockInterviews.score}), 0)::int` }).from(mockInterviews)
      .where(and(eq(mockInterviews.userId, userId), eq(mockInterviews.status, "FINISHED"))),
    db.select({ n: sql<number>`coalesce(sum(${focusSessions.minutes}), 0)::int` }).from(focusSessions).where(eq(focusSessions.userId, userId)),
    db.select({ n: count }).from(friendships)
      .where(and(or(eq(friendships.senderId, userId), eq(friendships.receiverId, userId)), eq(friendships.status, "ACCEPTED"))),
    db.select({ n: sql<number>`count(distinct ${challenges.id})::int` }).from(challenges)
      .leftJoin(challengeMembers, eq(challengeMembers.challengeId, challenges.id))
      .where(or(eq(challenges.creatorId, userId), and(eq(challengeMembers.userId, userId), eq(challengeMembers.status, "JOINED")))),
    db.select({ n: count }).from(userProblems).where(and(eq(userProblems.userId, userId), ne(userProblems.shareMode, "PRIVATE"), isNotNull(userProblems.shareToken))),
    db.query.leetcodeSnapshots.findFirst({ where: eq(leetcodeSnapshots.userId, userId), columns: { contest: true, contestHistory: true } }),
    weeklyWins(userId),
  ]);
  return {
    solved: summary.totalSolved,
    hard: summary.hard,
    longestStreak: summary.longestStreak,
    notes: notes?.n ?? 0,
    reviews: rev?.n ?? 0,
    topicsCompleted: skill.topics.filter((t) => t.total > 0 && t.solved >= t.total).length,
    topicsTotal: skill.topics.filter((t) => t.total > 0).length,
    topicsStarted: skill.topics.filter((t) => t.solved > 0).length,
    mocks: mocks?.n ?? 0,
    bestMock: mocks?.best ?? 0,
    focusMinutes: focus?.n ?? 0,
    friends: friends?.n ?? 0,
    challenges: chal?.n ?? 0,
    sharedNotes: shared?.n ?? 0,
    contests: Math.max(snap?.contest?.attended ?? 0, snap?.contestHistory?.length ?? 0),
    weeklyWins: weekly,
  };
}

export function evaluate(stats: AchievementStats) {
  return ACHIEVEMENTS.map((a) => {
    const target = typeof a.target === "function" ? a.target(stats) : a.target;
    const current = stats[a.stat];
    return { ...a, target, current: Math.min(current, target), earned: target > 0 && current >= target };
  });
}

const view = (a: ReturnType<typeof evaluate>[number], row?: { earnedAt: Date; seen: boolean }) => ({
  id: a.id, name: a.name, description: a.description, icon: a.icon, tier: a.tier, group: a.group,
  earned: Boolean(row), earnedAt: row?.earnedAt ?? null, seen: row?.seen ?? true,
  progress: { current: a.current, target: a.target },
});

/** Works out what the user has earned, records anything new, and returns the full list. */
export async function syncAchievements(userId: string) {
  const results = evaluate(await achievementStats(userId));
  const earned = results.filter((r) => r.earned).map((r) => r.id);
  if (earned.length) {
    await db.insert(userAchievements).values(earned.map((achievementId) => ({ userId, achievementId }))).onConflictDoNothing();
  }
  const rows = await db.select().from(userAchievements).where(eq(userAchievements.userId, userId));
  const byId = new Map(rows.map((r) => [r.achievementId, r]));
  return results.map((r) => view(r, byId.get(r.id)));
}

/** Earned achievements only, from what's stored (cheap; for profiles and the stats card). */
export async function earnedAchievements(userIds: string[]) {
  const out = new Map<string, { id: string; name: string; description: string; icon: string; tier: Tier; earnedAt: Date }[]>(userIds.map((id) => [id, []]));
  if (!userIds.length) return out;
  const rows = await db.select().from(userAchievements).where(inArray(userAchievements.userId, userIds));
  const defs = new Map(ACHIEVEMENTS.map((a) => [a.id, a]));
  const order = new Map(ACHIEVEMENTS.map((a, i) => [a.id, i]));
  for (const r of rows.sort((a, b) => order.get(a.achievementId)! - order.get(b.achievementId)!)) {
    const d = defs.get(r.achievementId);
    if (d) out.get(r.userId)!.push({ id: d.id, name: d.name, description: d.description, icon: d.icon, tier: d.tier, earnedAt: r.earnedAt });
  }
  return out;
}

export async function markSeen(userId: string) {
  await db.update(userAchievements).set({ seen: true }).where(and(eq(userAchievements.userId, userId), eq(userAchievements.seen, false)));
}

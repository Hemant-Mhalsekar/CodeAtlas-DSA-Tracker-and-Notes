/**
 * Sample data for demo accounts: the "Try the demo" sandboxes on the live site (one per visitor,
 * deleted after 24 hours) and the local seed script. Each demo account gets its own four sample
 * friends, so nothing is shared between visitors.
 */
import { randomBytes } from "node:crypto";
import { and, eq, like, lt, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import { challengeMembers, challenges, focusSessions, friendships, goals, leetcodeSnapshots, mockInterviews, planItems, problems, reviews, userProblems, users, type Difficulty, type StructuredNote } from "../db/schema.js";

export const DEMO_TTL_MS = 24 * 3600e3;
export const MAX_LIVE_DEMOS = 300;

const SAMPLE: [string, string, string, Difficulty, string[]][] = [
  ["1", "two-sum", "Two Sum", "EASY", ["Array", "Hash Table"]],
  ["3", "longest-substring-without-repeating-characters", "Longest Substring Without Repeating Characters", "MEDIUM", ["Hash Table", "Sliding Window"]],
  ["20", "valid-parentheses", "Valid Parentheses", "EASY", ["String", "Stack"]],
  ["42", "trapping-rain-water", "Trapping Rain Water", "HARD", ["Array", "Two Pointers", "Stack"]],
  ["56", "merge-intervals", "Merge Intervals", "MEDIUM", ["Array", "Sorting"]],
  ["102", "binary-tree-level-order-traversal", "Binary Tree Level Order Traversal", "MEDIUM", ["Tree", "Breadth-First Search"]],
  ["121", "best-time-to-buy-and-sell-stock", "Best Time to Buy and Sell Stock", "EASY", ["Array", "Dynamic Programming"]],
  ["146", "lru-cache", "LRU Cache", "MEDIUM", ["Design", "Hash Table", "Linked List"]],
  ["200", "number-of-islands", "Number of Islands", "MEDIUM", ["Graph", "Depth-First Search"]],
  ["207", "course-schedule", "Course Schedule", "MEDIUM", ["Graph", "Topological Sort"]],
  ["206", "reverse-linked-list", "Reverse Linked List", "EASY", ["Linked List", "Recursion"]],
  ["215", "kth-largest-element-in-an-array", "Kth Largest Element in an Array", "MEDIUM", ["Heap (Priority Queue)", "Sorting"]],
  ["23", "merge-k-sorted-lists", "Merge k Sorted Lists", "HARD", ["Linked List", "Heap (Priority Queue)"]],
  ["300", "longest-increasing-subsequence", "Longest Increasing Subsequence", "MEDIUM", ["Dynamic Programming", "Binary Search"]],
  ["704", "binary-search", "Binary Search", "EASY", ["Array", "Binary Search"]],
  ["78", "subsets", "Subsets", "MEDIUM", ["Backtracking", "Bit Manipulation"]],
];

const NOTES: Record<string, { note: StructuredNote; mistakes: string[]; due?: boolean; reviews?: ["HARD" | "OK" | "EASY", number, number][] }> = {
  "longest-substring-without-repeating-characters": {
    note: {
      approach: "Maintain a sliding window `[left, right]` and a map of each character's most recent index. When `s[right]` is already inside the window, jump `left` past its previous occurrence.",
      timeComplexity: "O(n)", timeNote: "Each character is visited once by the right pointer.",
      spaceComplexity: "O(min(m, n))", spaceNote: "Bounded by the character set size m.",
      insights: "- Jumping `left` via the index map avoids shrinking one step at a time.\n- Update `maxLen = max(maxLen, right - left + 1)` after adjusting `left`.",
      pitfalls: "Always use `left = max(left, lastSeen[ch] + 1)`. Without `max`, an older duplicate outside the window (like `\"abba\"`) moves `left` backward.",
      code: "def lengthOfLongestSubstring(s: str) -> int:\n    last = {}\n    left = best = 0\n    for right, ch in enumerate(s):\n        if ch in last:\n            left = max(left, last[ch] + 1)\n        last[ch] = right\n        best = max(best, right - left + 1)\n    return best",
      codeLanguage: "Python",
    },
    mistakes: ["Off-by-one", "Missed edge case"], due: true, reviews: [["OK", 2, 8], ["HARD", 0, 15]],
  },
  "two-sum": {
    note: { approach: "One pass with a HashMap from value to index. For each number, check if `target - num` was seen.", timeComplexity: "O(n)", spaceComplexity: "O(n)", pitfalls: "Check before inserting, so the same element isn't used twice." },
    mistakes: ["Off-by-one"], due: true,
  },
  "trapping-rain-water": {
    note: { approach: "Two pointers moving inward, tracking `leftMax` and `rightMax`. Water above a bar is `min(leftMax, rightMax) - height`.", timeComplexity: "O(n)", spaceComplexity: "O(1)", insights: "- Move the side with the smaller max; it's the bottleneck." },
    mistakes: ["TLE", "Wrong data structure"], due: true,
  },
  "lru-cache": { note: { approach: "HashMap + doubly linked list; move to front on get/put, evict from tail.", timeComplexity: "O(1)", spaceComplexity: "O(capacity)" }, mistakes: ["Logic bug"] },
  "merge-intervals": { note: { approach: "Sort by start, then merge overlapping into the last interval." }, mistakes: ["Missed edge case", "Off-by-one"] },
};


const PLAN: [number, "PROBLEM" | "REVISION" | "CUSTOM" | "TOPIC", string, string | null, Difficulty | null, string | null, boolean][] = [
  [0, "PROBLEM", "Clone Graph", "clone-graph", "MEDIUM", "Graphs", true],
  [0, "REVISION", "Revision queue", null, null, null, true],
  [1, "PROBLEM", "Pacific Atlantic Water Flow", "pacific-atlantic-water-flow", "MEDIUM", "Graphs", true],
  [1, "CUSTOM", "Watch: Dijkstra explained", null, null, null, false],
  [2, "PROBLEM", "Climbing Stairs", "climbing-stairs", "EASY", "1-D Dynamic Programming", false],
  [2, "PROBLEM", "House Robber", "house-robber", "MEDIUM", "1-D Dynamic Programming", false],
  [3, "PROBLEM", "Rotting Oranges", "rotting-oranges", "MEDIUM", "Graphs", false],
  [3, "REVISION", "Revision queue", null, null, null, false],
  [4, "TOPIC", "Study Trees", null, null, "trees", false],
  [4, "PROBLEM", "Coin Change", "coin-change", "MEDIUM", "1-D Dynamic Programming", false],
  [5, "PROBLEM", "Word Ladder", "word-ladder", "HARD", "Graphs", false],
  [6, "CUSTOM", "Mock interview with Priya", null, null, null, false],
];

const MOCKS: [number, string, number, [string, string, "EASY" | "MEDIUM" | "HARD", string, "SOLVED" | "PARTIAL" | "UNSOLVED", number][], [number, number, number, number], string][] = [
  [26, "MEDIUM", 45, [["coin-change", "Coin Change", "MEDIUM", "1-D Dynamic Programming", "UNSOLVED", 2700]], [2, 3, 2, 2], "Froze on the DP state. Practise defining dp[i] out loud first."],
  [21, "EASY_MEDIUM", 60, [["valid-anagram", "Valid Anagram", "EASY", "Arrays & Hashing", "SOLVED", 540], ["course-schedule", "Course Schedule", "MEDIUM", "Graphs", "PARTIAL", 3300]], [3, 3, 3, 3], "Got the graph idea late; cycle detection code was messy."],
  [16, "MEDIUM", 45, [["number-of-islands", "Number of Islands", "MEDIUM", "Graphs", "SOLVED", 1500]], [4, 3, 4, 3], ""],
  [11, "MEDIUM_HARD", 75, [["house-robber-ii", "House Robber II", "MEDIUM", "1-D Dynamic Programming", "SOLVED", 1260], ["word-ladder", "Word Ladder", "HARD", "Graphs", "PARTIAL", 4200]], [4, 4, 3, 4], "BFS was right, ran out of time on the neighbour generation."],
  [6, "EASY_MEDIUM", 60, [["climbing-stairs", "Climbing Stairs", "EASY", "1-D Dynamic Programming", "SOLVED", 420], ["rotting-oranges", "Rotting Oranges", "MEDIUM", "Graphs", "SOLVED", 1980]], [4, 4, 4, 4], "Much calmer. Talked through the multi-source BFS before coding."],
  [2, "MEDIUM", 45, [["longest-palindromic-substring", "Longest Palindromic Substring", "MEDIUM", "2-D Dynamic Programming", "SOLVED", 1680]], [5, 4, 4, 5], ""],
];

const FRIENDS: [key: string, name: string, total: number, weekSolves: number, rating: number][] = [
  ["priya", "Priya", 290, 6, 1712], ["rahul", "Rahul", 450, 11, 1904], ["aditya", "Aditya", 180, 3, 1540], ["sanjay", "Sanjay", 120, 1, 1455],
];
const PRIYA_NOTE: StructuredNote = { approach: "One pass with a hash map: for each number, check whether `target - num` was already seen, otherwise store `num → index`.", timeComplexity: "O(n)", spaceComplexity: "O(n)", insights: "- Check before inserting, so an element never pairs with itself." };

const DAY = 864e5;
const ymd = (t: number) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const token = () => randomBytes(9).toString("base64url");

export interface DemoOwner { email: string; username: string; displayName: string; passwordHash?: string | null; isDemo: boolean; expiresAt: Date | null }

/** Creates a demo account with sample progress, notes, plans, mocks and four friends. Returns the main user's id. */
export async function createDemoAccount(owner: DemoOwner, now = Date.now()): Promise<string> {
  const tag = randomBytes(3).toString("hex");
  let seed = 7;
  const rand = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  const demoFlags = { isDemo: owner.isDemo, demoExpiresAt: owner.expiresAt };

  const [user] = await db.insert(users).values({
    email: owner.email, username: owner.username, displayName: owner.displayName, passwordHash: owner.passwordHash ?? null,
    leetcodeUsername: "demo_coder", leetcodeVerified: true, ...demoFlags,
  }).returning();

  // LeetCode snapshot: a year of activity and contest history.
  const calendar: Record<string, number> = {};
  for (let i = 0; i < 365; i++) {
    if (i < 12 || rand() > 0.45) calendar[String(Math.floor((now - i * DAY) / DAY) * 86400)] = 1 + Math.floor(rand() * (i < 30 ? 6 : 4));
  }
  const contestHistory: { title: string; slug: string; startTime: number; rating: number; ranking: number; solved: number; total: number; finishSeconds: number }[] = [];
  const lastSunday = Math.floor(now / 1000) - new Date(now).getUTCDay() * 86400;
  const sunday = Math.floor(lastSunday / 86400) * 86400 + 2.5 * 3600;
  let rating = 1480;
  for (let k = 24; k >= 0; k--) {
    const solved = 1 + Math.floor(rand() * 3.4);
    rating = Math.max(1350, rating + Math.round((solved - 2) * 28 + (rand() - 0.4) * 30));
    const n = 480 - k * 2;
    contestHistory.push({ title: `Weekly Contest ${n}`, slug: `weekly-contest-${n}`, startTime: sunday - k * 14 * 86400, rating, ranking: Math.max(300, Math.round(26000 - (rating - 1400) * 70 + (rand() - 0.5) * 4000)), solved, total: 4, finishSeconds: 1800 + Math.floor(rand() * 3600) });
  }
  await db.insert(leetcodeSnapshots).values({
    userId: user.id, totalSolved: 248, easy: 92, medium: 118, hard: 38, ranking: 184220, calendar, lastSyncedAt: new Date(now),
    contest: { rating: contestHistory.at(-1)!.rating, attended: contestHistory.length, globalRanking: 61240, totalParticipants: 712000, topPercentage: 14.2, badge: null },
    contestHistory,
  });

  // Solved problems, notes, mistakes and a revision queue.
  const problemIds = new Map<string, string>();
  for (const [i, [frontendId, slug, title, difficulty, tags]] of SAMPLE.entries()) {
    const [p] = await db.insert(problems).values({ slug, frontendId, title, difficulty, tags, url: `https://leetcode.com/problems/${slug}/` })
      .onConflictDoUpdate({ target: problems.slug, set: { title } }).returning();
    problemIds.set(slug, p.id);
    const ago = i < 7 ? i * 0.6 : i * 1.7;
    await db.insert(userProblems).values({
      userId: user.id, problemId: p.id, solvedAt: new Date(now - ago * DAY - 3600e3),
      status: i % 5 === 1 ? "NEED_REVISION" : i % 7 === 3 ? "HARD_CONCEPT" : "SOLVED", favorite: i % 4 === 0,
    });
  }
  for (const [slug, data] of Object.entries(NOTES)) {
    const pid = problemIds.get(slug);
    if (!pid) continue;
    const [up] = await db.update(userProblems).set({
      note: data.note, mistakes: data.mistakes,
      nextReviewAt: data.due ? new Date(now - 3600e3) : null,
      lastReviewedAt: data.reviews ? new Date(now - data.reviews[0][2] * DAY) : null,
      reviewCount: data.reviews?.length ?? 0, confidence: data.reviews ? data.reviews[0][1] : 0,
      ...(slug === "two-sum" ? { shareMode: "PUBLIC" as const, shareToken: token(), sharedAt: new Date(now - 2 * DAY) } : {}),
    }).where(and(eq(userProblems.userId, user.id), eq(userProblems.problemId, pid))).returning();
    for (const [r, , ago] of data.reviews ?? []) {
      await db.insert(reviews).values({ userId: user.id, userProblemId: up.id, rating: r, intervalDays: r === "HARD" ? 1 : 3, reviewedAt: new Date(now - ago * DAY) });
    }
  }
  await db.update(userProblems).set({ nextReviewAt: new Date(now + 2 * DAY) }).where(and(eq(userProblems.userId, user.id), eq(userProblems.problemId, problemIds.get("number-of-islands")!)));
  await db.update(userProblems).set({ notes: "Remember: stack of open brackets; empty stack at the end means valid." })
    .where(and(eq(userProblems.userId, user.id), eq(userProblems.problemId, problemIds.get("valid-parentheses")!)));
  const [book] = await db.insert(problems).values({ slug: "other-aggressive-cows", title: "Aggressive Cows", difficulty: "HARD", tags: ["Binary Search"], source: "OTHER" })
    .onConflictDoUpdate({ target: problems.slug, set: { title: "Aggressive Cows" } }).returning();
  await db.insert(userProblems).values({ userId: user.id, problemId: book.id, solvedAt: new Date(now - 2 * DAY), status: "HARD_CONCEPT" });

  // Friends with their own progress; Sanjay's request is still pending.
  const sampleIds = [...problemIds.values()];
  const friendIds: Record<string, string> = {};
  for (const [i, [key, name, total, weekSolves, fRating]] of FRIENDS.entries()) {
    const [f] = await db.insert(users).values({
      email: `${tag}.${key}@demo.codeatlas.dev`, username: `${key}_${tag}`, displayName: name,
      // Sample friends are always demo users, hidden from real people, and go when the account goes.
      leetcodeUsername: `${key}_${tag}`, leetcodeVerified: true, profilePublic: false, isDemo: true, demoExpiresAt: owner.expiresAt,
    }).returning();
    friendIds[key] = f.id;
    const cal: Record<string, number> = {};
    for (let d = 0; d < 200; d++) if (rand() > 0.5 || d < weekSolves) cal[String(Math.floor((now - d * DAY) / DAY) * 86400)] = 1 + Math.floor(rand() * 4);
    await db.insert(leetcodeSnapshots).values({
      userId: f.id, totalSolved: total, easy: Math.round(total * 0.4), medium: Math.round(total * 0.45), hard: total - Math.round(total * 0.4) - Math.round(total * 0.45), calendar: cal, lastSyncedAt: new Date(now),
      contest: { rating: fRating, attended: 8 + i * 5, globalRanking: 30000 + i * 20000, totalParticipants: 712000, topPercentage: 6 + i * 4, badge: fRating > 1850 ? "Knight" : null },
    });
    for (let k = 0; k < weekSolves && k < sampleIds.length; k++) {
      await db.insert(userProblems).values({ userId: f.id, problemId: sampleIds[(k * 3 + i * 5) % sampleIds.length], solvedAt: new Date(now - (k * 0.5 + i * 0.3) * DAY - 1800e3) }).onConflictDoNothing();
    }
    if (key === "sanjay") await db.insert(friendships).values({ senderId: f.id, receiverId: user.id });
    else await db.insert(friendships).values({ senderId: user.id, receiverId: f.id, status: "ACCEPTED", respondedAt: new Date(now) });
  }
  await db.insert(userProblems).values({ userId: friendIds.priya, problemId: problemIds.get("two-sum")!, solvedAt: new Date(now - 3 * DAY), shareMode: "FRIENDS", shareToken: token(), sharedAt: new Date(now - DAY), note: PRIYA_NOTE })
    .onConflictDoUpdate({ target: [userProblems.userId, userProblems.problemId], set: { shareMode: "FRIENDS", shareToken: token(), sharedAt: new Date(now - DAY), note: PRIYA_NOTE } });

  // Planner, goals, interview countdown and focus sessions.
  const mondayOffset = (new Date(now).getDay() + 6) % 7;
  const weekDay = (i: number) => ymd(now + (i - mondayOffset) * DAY);
  await db.update(users).set({ interviewDate: ymd(now + 45 * DAY), interviewTitle: "Technical Loop", interviewFocus: ["graphs", "dp-1d", "trees"] }).where(eq(users.id, user.id));
  const month = ymd(now).slice(0, 7);
  await db.insert(goals).values([
    { userId: user.id, month, kind: "TOTAL", target: 60 },
    { userId: user.id, month, kind: "MEDIUM", target: 25 },
    { userId: user.id, month, kind: "TOPIC", topicId: "graphs", target: 8 },
  ]);
  await db.insert(planItems).values(PLAN.map(([d, kind, title, problemSlug, difficulty, topic, done], i) => ({ userId: user.id, date: weekDay(d), kind, title, problemSlug, difficulty, topic, done: done && weekDay(d) <= ymd(now), position: i })));
  const twoSumRow = await db.query.userProblems.findFirst({ where: and(eq(userProblems.userId, user.id), eq(userProblems.problemId, problemIds.get("two-sum")!)) });
  await db.insert(focusSessions).values([
    { userId: user.id, userProblemId: twoSumRow?.id ?? null, label: "Two Sum", minutes: 25, startedAt: new Date(now - 2 * 3600e3) },
    { userId: user.id, label: "Graph theory reading", minutes: 25, startedAt: new Date(now - 3600e3) },
    { userId: user.id, userProblemId: twoSumRow?.id ?? null, label: "Two Sum", minutes: 25, startedAt: new Date(now - DAY) },
    { userId: user.id, label: "DP patterns", minutes: 50, startedAt: new Date(now - 2 * DAY) },
  ]);

  // Challenges: one running with Priya and Rahul, an invite from Rahul, and one finished.
  const weekMonday = new Date(now - mondayOffset * DAY); weekMonday.setHours(0, 0, 0, 0);
  const [c1] = await db.insert(challenges).values({ creatorId: user.id, title: "Warm-up week", kind: "TOTAL", target: 10, startsAt: weekMonday, endsAt: new Date(weekMonday.getTime() + 7 * DAY) }).returning();
  await db.insert(challengeMembers).values([
    { challengeId: c1.id, userId: user.id, status: "JOINED" }, { challengeId: c1.id, userId: friendIds.priya, status: "JOINED" },
    { challengeId: c1.id, userId: friendIds.rahul, status: "JOINED" }, { challengeId: c1.id, userId: friendIds.aditya, status: "INVITED" },
  ]);
  const [c2] = await db.insert(challenges).values({ creatorId: friendIds.rahul, title: "3 Hard problems in 10 days", kind: "HARD", target: 3, startsAt: new Date(now - DAY), endsAt: new Date(now + 9 * DAY) }).returning();
  await db.insert(challengeMembers).values([{ challengeId: c2.id, userId: friendIds.rahul, status: "JOINED" }, { challengeId: c2.id, userId: user.id, status: "INVITED" }]);
  const [c3] = await db.insert(challenges).values({ creatorId: friendIds.priya, title: "Arrays week", kind: "EASY", target: 3, startsAt: new Date(now - 21 * DAY), endsAt: new Date(now - 14 * DAY) }).returning();
  await db.insert(challengeMembers).values([{ challengeId: c3.id, userId: friendIds.priya, status: "JOINED" }, { challengeId: c3.id, userId: user.id, status: "JOINED" }]);

  // Past mock interviews with an improving score.
  for (const [ago, level, minutes, list, [ps, cm, cd, cx], reflection] of MOCKS) {
    const startedAt = new Date(now - ago * DAY - 5 * 3600e3);
    const probs = list.map(([slug, title, difficulty, topic, outcome, doneAtSec]) => ({ slug, title, difficulty, topic, outcome, doneAtSec, notes: "" }));
    const outcomeScore = probs.reduce((s2, p2) => s2 + (p2.outcome === "SOLVED" ? 1 : p2.outcome === "PARTIAL" ? 0.5 : 0), 0) / probs.length;
    await db.insert(mockInterviews).values({
      userId: user.id, status: "FINISHED", minutes, level, problems: probs, startedAt, finishedAt: new Date(startedAt.getTime() + Math.max(...probs.map((p2) => p2.doneAtSec)) * 1000 + 120e3),
      ratings: { problemSolving: ps, communication: cm, code: cd, complexity: cx }, reflection: reflection || null,
      score: Math.round(outcomeScore * 60 + ((ps + cm + cd + cx) / 20) * 40),
    });
  }
  return user.id;
}

/** A fresh sandbox for one visitor, expiring after 24 hours. */
export async function createDemoSandbox(now = Date.now()) {
  const tag = randomBytes(4).toString("hex");
  return createDemoAccount({ email: `${tag}@demo.codeatlas.dev`, username: `demo_${tag}`, displayName: "Demo Coder", isDemo: true, expiresAt: new Date(now + DEMO_TTL_MS) }, now);
}

export async function liveDemoCount() {
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(users).where(and(eq(users.isDemo, true), like(users.username, "demo\\_%")));
  return n;
}

/** Deletes expired demo accounts (their friends, challenges and data go with them). */
export async function cleanupDemoUsers(now = new Date()) {
  const gone = await db.delete(users).where(and(eq(users.isDemo, true), lt(users.demoExpiresAt, now))).returning({ id: users.id });
  return gone.length;
}


/**
 * Fills the local database with a demo account so you can try the UI without LeetCode.
 *   npm run db:seed -w server   ->  demo@codeatlas.dev / password123
 * Never run this against production.
 */
import bcrypt from "bcryptjs";
import { eq } from "drizzle-orm";
import { db, pool } from "../db/index.js";
import { leetcodeSnapshots, problems, userProblems, users, type Difficulty } from "../db/schema.js";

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

const email = "demo@codeatlas.dev";
await db.delete(users).where(eq(users.email, email));
const [user] = await db.insert(users).values({
  email, username: "demo_coder", displayName: "Hemant", passwordHash: await bcrypt.hash("password123", 10),
  leetcodeUsername: "demo_coder", leetcodeVerified: true,
}).returning();

const day = 864e5;
const now = Date.now();
const calendar: Record<string, number> = {};
let seed = 7;
const rand = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
for (let i = 0; i < 365; i++) {
  if (i < 12 || rand() > 0.45) {
    const ts = Math.floor((now - i * day) / day) * 86400;
    calendar[String(ts)] = 1 + Math.floor(rand() * (i < 30 ? 6 : 4));
  }
}
await db.insert(leetcodeSnapshots).values({ userId: user.id, totalSolved: 248, easy: 92, medium: 118, hard: 38, ranking: 184220, calendar, lastSyncedAt: new Date() });

for (const [i, [frontendId, slug, title, difficulty, tags]] of SAMPLE.entries()) {
  const [p] = await db.insert(problems).values({ slug, frontendId, title, difficulty, tags, url: `https://leetcode.com/problems/${slug}/` })
    .onConflictDoUpdate({ target: problems.slug, set: { title } }).returning();
  const ago = i < 7 ? i * 0.6 : i * 1.7;
  await db.insert(userProblems).values({
    userId: user.id, problemId: p.id, solvedAt: new Date(now - ago * day - 3600e3),
    status: i % 5 === 1 ? "NEED_REVISION" : i % 7 === 3 ? "HARD_CONCEPT" : "SOLVED", favorite: i % 4 === 0,
  });
}
const [book] = await db.insert(problems).values({ slug: "other-aggressive-cows", title: "Aggressive Cows", difficulty: "HARD", tags: ["Binary Search"], source: "OTHER" })
  .onConflictDoUpdate({ target: problems.slug, set: { title: "Aggressive Cows" } }).returning();
await db.insert(userProblems).values({ userId: user.id, problemId: book.id, solvedAt: new Date(now - 2 * day), status: "HARD_CONCEPT" });

console.log(`Seeded ${email} / password123`);
await pool.end();

import { eq, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import { leetcodeSnapshots, userProblems, users } from "../db/schema.js";
import { leetcode, LeetCodeError } from "./leetcode.js";
import { ensureLeetCodeProblem } from "./problems.js";

export interface SyncResult {
  added: number;
  totalSolved: number;
  syncedAt: Date;
}

/**
 * Pulls public data for the user's linked LeetCode account:
 * solved counts + daily calendar (stored as a snapshot) and the ~20 most recent accepted
 * problems (stored as individual solves). Older history arrives with the extension (phase 2).
 */
export async function syncUser(userId: string): Promise<SyncResult> {
  const user = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!user?.leetcodeUsername) throw new LeetCodeError("Link your LeetCode username first.", "not_found");

  const syncedAt = new Date();
  try {
    const client = leetcode();
    const [profile, recent] = await Promise.all([
      client.getProfile(user.leetcodeUsername),
      client.getRecentAccepted(user.leetcodeUsername, 20),
    ]);

    await db
      .insert(leetcodeSnapshots)
      .values({
        userId,
        totalSolved: profile.solved.total,
        easy: profile.solved.easy,
        medium: profile.solved.medium,
        hard: profile.solved.hard,
        ranking: profile.ranking,
        calendar: profile.calendar,
        lastSyncedAt: syncedAt,
        lastError: null,
      })
      .onConflictDoUpdate({
        target: leetcodeSnapshots.userId,
        set: {
          totalSolved: profile.solved.total,
          easy: profile.solved.easy,
          medium: profile.solved.medium,
          hard: profile.solved.hard,
          ranking: profile.ranking,
          calendar: profile.calendar,
          lastSyncedAt: syncedAt,
          lastError: null,
        },
      });

    // Keep the earliest accepted time we see for each problem.
    const firstSeen = new Map<string, { title: string; timestamp: number }>();
    for (const s of recent) {
      const prev = firstSeen.get(s.slug);
      if (!prev || s.timestamp < prev.timestamp) firstSeen.set(s.slug, { title: s.title, timestamp: s.timestamp });
    }

    let added = 0;
    for (const [slug, s] of firstSeen) {
      const problem = await ensureLeetCodeProblem(slug);
      if (!problem) continue;
      const rows = await db
        .insert(userProblems)
        .values({ userId, problemId: problem.id, solvedAt: new Date(s.timestamp * 1000) })
        // An imported problem may have no date yet; LEAST keeps the earliest known one.
        .onConflictDoUpdate({
          target: [userProblems.userId, userProblems.problemId],
          set: { solvedAt: sql`least(${userProblems.solvedAt}, excluded.solved_at)` },
        })
        .returning({ inserted: sql<boolean>`(xmax = 0)` });
      if (rows[0]?.inserted) added++;
    }

    // Contest data is a bonus: a failure here never fails the sync.
    if (client.getContests) {
      try {
        const c = await client.getContests(user.leetcodeUsername);
        await db.update(leetcodeSnapshots).set({ contest: c.summary, contestHistory: c.history }).where(eq(leetcodeSnapshots.userId, userId));
      } catch (err) {
        console.warn(`contest sync failed for ${user.leetcodeUsername}:`, err instanceof Error ? err.message : err);
      }
    }

    if (!user.avatarUrl && profile.avatarUrl) {
      await db.update(users).set({ avatarUrl: profile.avatarUrl }).where(eq(users.id, userId));
    }

    return { added, totalSolved: profile.solved.total, syncedAt };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Sync failed.";
    await db
      .insert(leetcodeSnapshots)
      .values({ userId, lastError: message })
      .onConflictDoUpdate({ target: leetcodeSnapshots.userId, set: { lastError: message } });
    throw err;
  }
}

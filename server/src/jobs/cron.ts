import { syncAchievements } from "../services/achievements.js";
import cron from "node-cron";
import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "../db/index.js";
import { users } from "../db/schema.js";
import { env } from "../env.js";
import { syncUser } from "../services/sync.js";
import { verifyCatalog } from "../services/catalog.js";
import { recordJob } from "../services/jobs.js";

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Syncs every linked user with LeetCode; recorded for the admin page. */
export function syncAllUsers() {
  return recordJob("sync", runSync, (r) => `${r.ok} of ${r.total} users synced${r.failed ? `, ${r.failed} failed` : ""}`);
}

async function runSync() {
  const linked = await db.select({ id: users.id }).from(users).where(and(isNotNull(users.leetcodeUsername), eq(users.isDemo, false)));
  let ok = 0;
  for (const u of linked) {
    try {
      await syncUser(u.id);
      ok++;
    } catch {
      // Error is stored on the user's snapshot; keep going.
    }
    await pause(1500); // be gentle with LeetCode
  }
  console.log(`[sync] ${ok}/${linked.length} users synced`);
  // Record achievements for everyone, so profiles and stats cards stay current even for people
  // who haven't opened the app lately.
  for (const u of linked) await syncAchievements(u.id).catch(() => undefined);
  const catalog = await verifyCatalog().catch(() => null);
  if (catalog) console.log(`[catalog] checked ${catalog.checked} imported problems`);
  return { ok, total: linked.length, failed: linked.length - ok };
}

export function startJobs() {
  cron.schedule(env.SYNC_CRON, () => {
    syncAllUsers().catch((e) => console.error("[sync] failed", e));
  });
}

/**
 * Re-checks LeetCode problems whose details came from a user (extension import, or a manual log while
 * LeetCode was unreachable) against LeetCode itself, so nobody can plant a misleading title for others.
 */
import { asc, eq } from "drizzle-orm";
import { db } from "../db/index.js";
import { problems } from "../db/schema.js";
import { leetcode } from "./leetcode.js";

const titleFromSlug = (slug: string) => slug.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");

export async function verifyCatalog(limit = 40, pauseMs = 800) {
  const rows = await db.select({ id: problems.id, slug: problems.slug }).from(problems).where(eq(problems.needsCheck, true)).orderBy(asc(problems.createdAt)).limit(limit);
  let fixed = 0;
  for (const r of rows) {
    try {
      const q = await leetcode().getQuestion(r.slug);
      await db.update(problems).set(q
        ? { title: q.title, difficulty: q.difficulty, tags: q.tags, frontendId: q.frontendId, needsCheck: false }
        // Not a real LeetCode problem: drop whatever title the user sent.
        : { title: titleFromSlug(r.slug), needsCheck: false }).where(eq(problems.id, r.id));
      fixed++;
    } catch {
      break; // LeetCode unreachable: try again next run
    }
    if (pauseMs) await new Promise((res) => setTimeout(res, pauseMs));
  }
  return { checked: fixed, pending: rows.length - fixed };
}

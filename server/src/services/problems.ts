import { eq } from "drizzle-orm";
import { db } from "../db/index.js";
import { problems, type Difficulty, type Problem } from "../db/schema.js";
import { leetcode } from "./leetcode.js";

/** Accepts "two-sum", "https://leetcode.com/problems/two-sum/", "leetcode.com/problems/two-sum/description". */
export function parseLeetCodeSlug(input: string): string | null {
  const trimmed = input.trim();
  const fromUrl = trimmed.match(/leetcode\.(?:com|cn)\/problems\/([a-z0-9-]+)/i);
  if (fromUrl) return fromUrl[1].toLowerCase();
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(trimmed) ? trimmed.toLowerCase() : null;
}

export function slugify(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
}

/** Finds a LeetCode problem in our catalog, fetching and storing it on first sight. */
export async function ensureLeetCodeProblem(
  slug: string,
  fallback?: { title: string; difficulty?: Difficulty; tags?: string[] },
): Promise<Problem | null> {
  const existing = await db.query.problems.findFirst({ where: eq(problems.slug, slug) });
  if (existing) return existing;

  let details = null;
  try {
    details = await leetcode().getQuestion(slug);
  } catch {
    // LeetCode unreachable: fall back to what the caller knows, if enough.
  }
  const row = details
    ? { slug, frontendId: details.frontendId, title: details.title, difficulty: details.difficulty, tags: details.tags }
    : fallback?.difficulty
      ? { slug, frontendId: null, title: fallback.title, difficulty: fallback.difficulty, tags: fallback.tags ?? [] }
      : null;
  if (!row) return null;

  const [inserted] = await db
    .insert(problems)
    .values({ ...row, url: `https://leetcode.com/problems/${slug}/`, source: "LEETCODE" })
    .onConflictDoNothing({ target: problems.slug })
    .returning();
  return inserted ?? (await db.query.problems.findFirst({ where: eq(problems.slug, slug) })) ?? null;
}

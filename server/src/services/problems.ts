import { eq } from "drizzle-orm";
import { db } from "../db/index.js";
import { problems, type Difficulty, type Problem } from "../db/schema.js";
import { leetcode } from "./leetcode.js";
import { NEETCODE } from "./learn.js";

const NC_BY_SLUG = new Map(NEETCODE.map((p) => [p.slug, p]));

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

/** Titles and tags sent by users: plain text, no control characters, bounded length. */
export const cleanText = (s: string, max = 150) => s.replace(/[\r\n\t]+/g, " ").replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, "").replace(/\s+/g, " ").trim().slice(0, max);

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
  const nc = NC_BY_SLUG.get(slug);
  const row = details
    ? { slug, frontendId: details.frontendId, title: details.title, difficulty: details.difficulty, tags: details.tags }
    : nc
      ? { slug, frontendId: null, title: nc.title, difficulty: nc.difficulty, tags: fallback?.tags?.map((t) => cleanText(t, 60)).filter(Boolean) ?? [], needsCheck: true }
      : fallback?.difficulty
        ? { slug, frontendId: null, title: cleanText(fallback.title) || slug, difficulty: fallback.difficulty, tags: fallback.tags?.map((t) => cleanText(t, 60)).filter(Boolean) ?? [], needsCheck: true }
        : null;
  if (!row) return null;

  const [inserted] = await db
    .insert(problems)
    .values({ ...row, url: `https://leetcode.com/problems/${slug}/`, source: "LEETCODE" })
    .onConflictDoNothing({ target: problems.slug })
    .returning();
  return inserted ?? (await db.query.problems.findFirst({ where: eq(problems.slug, slug) })) ?? null;
}

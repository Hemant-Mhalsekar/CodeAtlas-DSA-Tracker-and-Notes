import { and, eq, ne, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import { problems, userProblems, users, type Difficulty, type User } from "../db/schema.js";
import { NEETCODE } from "./learn.js";
import { cleanText } from "./problems.js";

const NC_BY_SLUG = new Map(NEETCODE.map((p) => [p.slug, p]));
import { HttpError } from "../lib/http.js";

export interface SolvedInput {
  slug: string;
  title: string;
  frontendId?: string | null;
  difficulty: Difficulty;
  tags?: string[];
  solvedAt?: Date | null;
}

/**
 * The extension reads the LeetCode account signed in to the user's browser and links it if the user
 * has none. That username arrives from the client, so it's never treated as proof of ownership:
 * verification only happens through the profile-code check on the website.
 */
export async function claimLeetCodeAccount(user: User, leetcodeUsername: string, relink = false): Promise<User> {
  const sameAccount = user.leetcodeUsername?.toLowerCase() === leetcodeUsername.toLowerCase();
  if (user.leetcodeUsername && !sameAccount && !relink) {
    throw new HttpError(
      409,
      `CodeAtlas is linked to LeetCode user "${user.leetcodeUsername}", but this browser is signed in as "${leetcodeUsername}".`,
      "leetcode_mismatch",
    );
  }
  const owner = await db.query.users.findFirst({
    where: and(sql`lower(${users.leetcodeUsername}) = ${leetcodeUsername.toLowerCase()}`, eq(users.leetcodeVerified, true), ne(users.id, user.id)),
  });
  if (owner) throw new HttpError(409, "Another CodeAtlas account has already verified this LeetCode username.", "leetcode_taken");

  if (sameAccount) return user;
  // The username comes from the browser, which we can't trust: link it, but only the profile-code check
  // on the website marks it verified (verified usernames are what public leaderboards and profiles show).
  const [updated] = await db
    .update(users)
    .set({ leetcodeUsername, leetcodeVerified: false, verifyToken: null, verifyExpiresAt: null })
    .where(eq(users.id, user.id))
    .returning();
  return updated;
}

/**
 * Adds problems to the shared catalog and the user's list. Re-sending the same problems is safe:
 * the earliest known solve date wins, and missing tags get filled in.
 */
export async function upsertSolves(userId: string, items: SolvedInput[]) {
  // De-duplicate by slug, keeping the earliest date.
  const bySlug = new Map<string, SolvedInput>();
  for (const it of items) {
    const prev = bySlug.get(it.slug);
    if (!prev) bySlug.set(it.slug, it);
    else if (it.solvedAt && (!prev.solvedAt || it.solvedAt < prev.solvedAt)) bySlug.set(it.slug, { ...prev, solvedAt: it.solvedAt });
  }
  const list = [...bySlug.values()];
  if (!list.length) return { added: 0, updated: 0, ids: new Map<string, string>() };

  return db.transaction(async (tx) => {
    for (let i = 0; i < list.length; i += 500) {
      const chunk = list.slice(i, i + 500);
      await tx
        .insert(problems)
        .values(chunk.map((p) => {
          // NeetCode's list is trusted; anything else is the user's word until checked against LeetCode.
          const nc = NC_BY_SLUG.get(p.slug);
          return {
            slug: p.slug,
            frontendId: p.frontendId ? cleanText(String(p.frontendId), 10) : null,
            title: nc?.title ?? (cleanText(p.title) || p.slug),
            difficulty: nc?.difficulty ?? p.difficulty,
            tags: (p.tags ?? []).map((t) => cleanText(t, 60)).filter(Boolean).slice(0, 20),
            url: `https://leetcode.com/problems/${p.slug}/`,
            source: "LEETCODE" as const,
            needsCheck: true,
          };
        }))
        .onConflictDoUpdate({
          target: problems.slug,
          set: {
            // Fill gaps without overwriting good data.
            tags: sql`case when cardinality(${problems.tags}) = 0 then excluded.tags else ${problems.tags} end`,
            frontendId: sql`coalesce(${problems.frontendId}, excluded.frontend_id)`,
          },
        });
    }

    const slugs = list.map((p) => p.slug);
    const catalog = await tx
      .select({ id: problems.id, slug: problems.slug })
      .from(problems)
      .where(sql`${problems.slug} = any(${sql`array[${sql.join(slugs.map((s) => sql`${s}`), sql`, `)}]::text[]`})`);
    const idBySlug = new Map(catalog.map((c) => [c.slug, c.id]));

    let added = 0;
    let updated = 0;
    const ids = new Map<string, string>();
    for (let i = 0; i < list.length; i += 500) {
      const chunk = list.slice(i, i + 500).filter((p) => idBySlug.has(p.slug));
      if (!chunk.length) continue;
      const rows = await tx
        .insert(userProblems)
        .values(chunk.map((p) => ({ userId, problemId: idBySlug.get(p.slug)!, solvedAt: p.solvedAt ?? null })))
        .onConflictDoUpdate({
          target: [userProblems.userId, userProblems.problemId],
          // LEAST ignores NULLs, so a known date always replaces an unknown one.
          set: { solvedAt: sql`least(${userProblems.solvedAt}, excluded.solved_at)` },
        })
        .returning({ id: userProblems.id, problemId: userProblems.problemId, inserted: sql<boolean>`(xmax = 0)` });
      for (const r of rows) {
        if (r.inserted) added++;
        else updated++;
      }
      const slugById = new Map([...idBySlug].map(([s, id]) => [id, s]));
      for (const r of rows) ids.set(slugById.get(r.problemId)!, r.id);
    }
    return { added, updated, ids };
  });
}

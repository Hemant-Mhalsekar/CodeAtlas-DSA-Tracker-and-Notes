import { createHash, randomBytes } from "node:crypto";
import { Router } from "express";
import { and, arrayContains, asc, desc, eq, ilike, isNotNull, lte, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/index.js";
import { difficultyEnum, problemStatusEnum, problems, reviews, userProblems } from "../db/schema.js";
import { badRequest, conflict, notFound } from "../lib/http.js";
import { denyDemo } from "../lib/demo.js";
import { currentUser, requireAuth } from "../middleware/requireAuth.js";
import { ensureLeetCodeProblem, parseLeetCodeSlug, slugify } from "../services/problems.js";
import { previewIntervals } from "../services/revision.js";
import { catalogProblemByNumber } from "../services/companies.js";

export const problemsRouter = Router();
problemsRouter.use(requireAuth);

const difficulty = z.enum(difficultyEnum.enumValues);
const status = z.enum(problemStatusEnum.enumValues);

export const problemSelection = {
  id: userProblems.id,
  solvedAt: userProblems.solvedAt,
  status: userProblems.status,
  favorite: userProblems.favorite,
  notes: userProblems.notes,
  note: userProblems.note,
  mistakes: userProblems.mistakes,
  patterns: userProblems.patterns,
  confidence: userProblems.confidence,
  nextReviewAt: userProblems.nextReviewAt,
  lastReviewedAt: userProblems.lastReviewedAt,
  reviewCount: userProblems.reviewCount,
  updatedAt: userProblems.updatedAt,
  shareMode: userProblems.shareMode,
  shareToken: userProblems.shareToken,
  problem: {
    id: problems.id,
    slug: problems.slug,
    frontendId: problems.frontendId,
    title: problems.title,
    difficulty: problems.difficulty,
    tags: problems.tags,
    url: problems.url,
    source: problems.source,
  },
};

/** True when the user has written anything: a quick note or any field of the structured note. */
export const hasNotesSql = sql`(coalesce(length(${userProblems.notes}), 0) > 0 or ${userProblems.note} <> '{}'::jsonb)`;

const listQuery = z.object({
  q: z.string().trim().max(100).optional(),
  difficulty: difficulty.optional(),
  status: status.optional(),
  tag: z.string().trim().max(60).optional(),
  mistake: z.string().trim().max(60).optional(),
  favorite: z.enum(["true", "false"]).optional(),
  hasNotes: z.enum(["true"]).optional(),
  due: z.enum(["true"]).optional(),
  sort: z.enum(["recent", "oldest", "title", "difficulty", "updated"]).default("recent"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

problemsRouter.get("/", async (req, res) => {
  const user = currentUser(req);
  const q = listQuery.parse(req.query);

  const filters: (SQL | undefined)[] = [eq(userProblems.userId, user.id)];
  if (q.q) {
    const like = `%${q.q.replace(/[%_\\]/g, "\\$&")}%`;
    filters.push(or(
      ilike(problems.title, like),
      ilike(userProblems.notes, like),
      sql`${userProblems.note}::text ilike ${like}`,
      eq(problems.frontendId, q.q),
    ));
  }
  if (q.difficulty) filters.push(eq(problems.difficulty, q.difficulty));
  if (q.status) filters.push(eq(userProblems.status, q.status));
  if (q.tag) filters.push(or(arrayContains(problems.tags, [q.tag]), arrayContains(userProblems.patterns, [q.tag])));
  if (q.mistake) filters.push(arrayContains(userProblems.mistakes, [q.mistake]));
  if (q.favorite) filters.push(eq(userProblems.favorite, q.favorite === "true"));
  if (q.hasNotes) filters.push(hasNotesSql);
  if (q.due) filters.push(and(isNotNull(userProblems.nextReviewAt), lte(userProblems.nextReviewAt, new Date())));
  const where = and(...filters);

  // Problems with an unknown solve date (from imported history) go last.
  const recentFirst = sql`${userProblems.solvedAt} desc nulls last`;
  const order = {
    recent: [recentFirst, asc(problems.title)],
    oldest: [sql`${userProblems.solvedAt} asc nulls last`, asc(problems.title)],
    title: [asc(problems.title)],
    difficulty: [desc(problems.difficulty), recentFirst],
    updated: [desc(userProblems.updatedAt)],
  }[q.sort];

  const [items, [{ total }], tagRows, mistakeRows] = await Promise.all([
    db.select(problemSelection).from(userProblems).innerJoin(problems, eq(problems.id, userProblems.problemId))
      .where(where).orderBy(...order).limit(q.pageSize).offset((q.page - 1) * q.pageSize),
    db.select({ total: sql<number>`count(*)::int` }).from(userProblems).innerJoin(problems, eq(problems.id, userProblems.problemId)).where(where),
    db.selectDistinct({ tag: sql<string>`unnest(${problems.tags} || ${userProblems.patterns})` }).from(userProblems)
      .innerJoin(problems, eq(problems.id, userProblems.problemId)).where(eq(userProblems.userId, user.id)),
    db.selectDistinct({ tag: sql<string>`unnest(${userProblems.mistakes})` }).from(userProblems).where(eq(userProblems.userId, user.id)),
  ]);

  res.json({
    items,
    total,
    page: q.page,
    pageSize: q.pageSize,
    tags: tagRows.map((r) => r.tag).sort((a, b) => a.localeCompare(b)),
    mistakes: mistakeRows.map((r) => r.tag).sort((a, b) => a.localeCompare(b)),
  });
});

const createSchema = z
  .object({
    leetcode: z.string().trim().max(200).optional(),
    title: z.string().trim().min(1).max(200).optional(),
    difficulty: difficulty.optional(),
    tags: z.array(z.string().trim().min(1).max(60)).max(15).default([]),
    url: z.url({ protocol: /^https?$/, error: "Use a link starting with http:// or https://" }).max(500).optional().or(z.literal("").transform(() => undefined)),
    source: z.enum(["MANUAL", "OTHER"]).default("MANUAL"),
    solvedAt: z.coerce.date().optional(),
    status: status.default("SOLVED"),
    notes: z.string().max(50_000).optional(),
  })
  .refine((v) => v.leetcode || (v.title && v.difficulty), {
    message: "Give a LeetCode link, or a title and difficulty.",
    path: ["title"],
  });

/** Log a solve by hand: a LeetCode link/slug, or any problem from another platform or a book. */
problemsRouter.post("/", async (req, res) => {
  const user = currentUser(req);
  const input = createSchema.parse(req.body);

  let problem;
  if (input.leetcode && /^#?\d{1,5}$/.test(input.leetcode)) {
    // A problem number: looked up among problems CodeAtlas has seen, then the company-list catalog.
    const n = input.leetcode.replace("#", "");
    [problem] = await db.select().from(problems).where(and(eq(problems.source, "LEETCODE"), eq(problems.frontendId, n))).limit(1);
    const known = problem ? null : catalogProblemByNumber(n);
    if (known) problem = (await ensureLeetCodeProblem(known.slug, known)) ?? undefined;
    if (!problem) throw badRequest(`Couldn't find problem #${n}. Type its name or paste the link instead.`, "unknown_problem_number");
  } else if (input.leetcode) {
    const slug = parseLeetCodeSlug(input.leetcode);
    if (!slug) throw badRequest("That doesn't look like a LeetCode problem link.", "bad_leetcode_link");
    problem = await ensureLeetCodeProblem(slug, input.title ? { title: input.title, difficulty: input.difficulty, tags: input.tags } : undefined);
    if (!problem) {
      throw badRequest("Couldn't load that problem from LeetCode. Add its title and difficulty and try again.", "leetcode_lookup_failed");
    }
  } else {
    // Same title (and same link, if any) → same catalog row, so friends' notes line up. A different
    // link gets its own row, so nobody's link ever shows up on someone else's problem.
    const linkTag = input.url ? `-${createHash("sha256").update(input.url).digest("hex").slice(0, 10)}` : "";
    const slug = `${input.source.toLowerCase()}-${slugify(input.title!)}${linkTag}`;
    [problem] = await db
      .insert(problems)
      .values({ slug, title: input.title!, difficulty: input.difficulty!, tags: input.tags, url: input.url, source: input.source })
      .onConflictDoUpdate({ target: problems.slug, set: { slug } })
      .returning();
  }

  const needsRevision = input.status !== "SOLVED";
  const [created] = await db
    .insert(userProblems)
    .values({
      userId: user.id,
      problemId: problem.id,
      solvedAt: input.solvedAt ?? new Date(),
      status: input.status,
      notes: input.notes,
      nextReviewAt: needsRevision ? new Date() : null,
    })
    .onConflictDoNothing()
    .returning({ id: userProblems.id });
  if (!created) throw conflict(`"${problem.title}" is already in your list.`, "already_logged");

  res.status(201).json(await loadOwned(user.id, created.id));
});

export async function loadOwned(userId: string, id: string) {
  const [row] = await db.select(problemSelection).from(userProblems).innerJoin(problems, eq(problems.id, userProblems.problemId))
    .where(and(eq(userProblems.id, id), eq(userProblems.userId, userId)));
  if (!row) throw notFound("Problem not found in your list.");
  return row;
}

problemsRouter.get("/:id", async (req, res) => {
  const user = currentUser(req);
  const row = await loadOwned(user.id, String(req.params.id));
  const history = await db
    .select({ id: reviews.id, rating: reviews.rating, intervalDays: reviews.intervalDays, reviewedAt: reviews.reviewedAt })
    .from(reviews)
    .where(eq(reviews.userProblemId, row.id))
    .orderBy(desc(reviews.reviewedAt))
    .limit(10);
  res.json({ ...row, reviews: history, intervals: previewIntervals(row.confidence) });
});

const text = (max: number) => z.string().max(max);
const noteSchema = z
  .object({
    approach: text(20_000),
    timeComplexity: text(200),
    timeNote: text(1_000),
    spaceComplexity: text(200),
    spaceNote: text(1_000),
    insights: text(20_000),
    pitfalls: text(20_000),
    code: text(50_000),
    codeLanguage: text(40),
  })
  .partial()
  .strict();

const tagList = z.array(z.string().trim().min(1).max(60)).max(20).transform((l) => [...new Set(l)]);

const patchSchema = z.object({
  notes: z.string().max(50_000).nullable().optional(),
  note: noteSchema.optional(),
  mistakes: tagList.optional(),
  patterns: tagList.optional(),
  status: status.optional(),
  favorite: z.boolean().optional(),
  solvedAt: z.coerce.date().nullable().optional(),
});

problemsRouter.patch("/:id", async (req, res) => {
  const user = currentUser(req);
  const id = String(req.params.id);
  const { note, ...input } = patchSchema.parse(req.body);
  const current = await loadOwned(user.id, id);

  const set: Record<string, unknown> = { ...input };
  if (note) {
    // Merge the sent fields into the stored note; empty strings remove a field.
    const merged = { ...current.note, ...note };
    for (const k of Object.keys(merged) as (keyof typeof merged)[]) if (!merged[k]?.trim()) delete merged[k];
    set.note = merged;
  }
  // Marking a problem for revision puts it in today's queue (unless it's already scheduled).
  if (input.status && input.status !== "SOLVED" && !current.nextReviewAt) set.nextReviewAt = new Date();

  if (Object.keys(set).length) {
    await db.update(userProblems).set(set).where(and(eq(userProblems.id, id), eq(userProblems.userId, user.id)));
  }
  res.json(await loadOwned(user.id, id));
});

problemsRouter.put("/:id/share", async (req, res) => {
  const user = currentUser(req);
  const id = String(req.params.id);
  const { mode } = z.object({ mode: z.enum(["PRIVATE", "FRIENDS", "PUBLIC"]) }).parse(req.body);
  if (mode === "PUBLIC") denyDemo(user, "Public links");
  const current = await loadOwned(user.id, id);
  const set: Partial<typeof userProblems.$inferInsert> = { shareMode: mode };
  if (mode !== "PRIVATE") {
    if (!current.shareToken) set.shareToken = randomBytes(9).toString("base64url");
    if (current.shareMode === "PRIVATE") set.sharedAt = new Date();
  }
  await db.update(userProblems).set(set).where(and(eq(userProblems.id, id), eq(userProblems.userId, user.id)));
  res.json(await loadOwned(user.id, id));
});

problemsRouter.delete("/:id", async (req, res) => {
  const user = currentUser(req);
  const deleted = await db.delete(userProblems)
    .where(and(eq(userProblems.id, String(req.params.id)), eq(userProblems.userId, user.id)))
    .returning({ id: userProblems.id });
  if (!deleted.length) throw notFound("Problem not found in your list.");
  res.status(204).end();
});

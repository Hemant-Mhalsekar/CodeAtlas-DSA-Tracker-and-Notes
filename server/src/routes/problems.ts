import { Router } from "express";
import { and, arrayContains, asc, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/index.js";
import { difficultyEnum, problemStatusEnum, problems, userProblems } from "../db/schema.js";
import { badRequest, conflict, notFound } from "../lib/http.js";
import { currentUser, requireAuth } from "../middleware/requireAuth.js";
import { ensureLeetCodeProblem, parseLeetCodeSlug, slugify } from "../services/problems.js";

export const problemsRouter = Router();
problemsRouter.use(requireAuth);

const difficulty = z.enum(difficultyEnum.enumValues);
const status = z.enum(problemStatusEnum.enumValues);

const selection = {
  id: userProblems.id,
  solvedAt: userProblems.solvedAt,
  status: userProblems.status,
  favorite: userProblems.favorite,
  notes: userProblems.notes,
  patterns: userProblems.patterns,
  nextReviewAt: userProblems.nextReviewAt,
  updatedAt: userProblems.updatedAt,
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

const listQuery = z.object({
  q: z.string().trim().max(100).optional(),
  difficulty: difficulty.optional(),
  status: status.optional(),
  tag: z.string().trim().max(60).optional(),
  favorite: z.enum(["true", "false"]).optional(),
  sort: z.enum(["recent", "oldest", "title", "difficulty"]).default("recent"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

problemsRouter.get("/", async (req, res) => {
  const user = currentUser(req);
  const q = listQuery.parse(req.query);

  const filters: (SQL | undefined)[] = [eq(userProblems.userId, user.id)];
  if (q.q) {
    const like = `%${q.q.replace(/[%_]/g, "\\$&")}%`;
    filters.push(or(ilike(problems.title, like), ilike(userProblems.notes, like), eq(problems.frontendId, q.q)));
  }
  if (q.difficulty) filters.push(eq(problems.difficulty, q.difficulty));
  if (q.status) filters.push(eq(userProblems.status, q.status));
  if (q.tag) filters.push(arrayContains(problems.tags, [q.tag]));
  if (q.favorite) filters.push(eq(userProblems.favorite, q.favorite === "true"));
  const where = and(...filters);

  // Problems with an unknown solve date (from imported history) go last.
  const recentFirst = sql`${userProblems.solvedAt} desc nulls last`;
  const order = {
    recent: [recentFirst, asc(problems.title)],
    oldest: [sql`${userProblems.solvedAt} asc nulls last`, asc(problems.title)],
    title: [asc(problems.title)],
    difficulty: [desc(problems.difficulty), recentFirst],
  }[q.sort];

  const [items, [{ total }], tagRows] = await Promise.all([
    db.select(selection).from(userProblems).innerJoin(problems, eq(problems.id, userProblems.problemId))
      .where(where).orderBy(...order).limit(q.pageSize).offset((q.page - 1) * q.pageSize),
    db.select({ total: sql<number>`count(*)::int` }).from(userProblems).innerJoin(problems, eq(problems.id, userProblems.problemId)).where(where),
    db.selectDistinct({ tag: sql<string>`unnest(${problems.tags})` }).from(userProblems)
      .innerJoin(problems, eq(problems.id, userProblems.problemId)).where(eq(userProblems.userId, user.id)),
  ]);

  res.json({
    items,
    total,
    page: q.page,
    pageSize: q.pageSize,
    tags: tagRows.map((r) => r.tag).sort((a, b) => a.localeCompare(b)),
  });
});

const createSchema = z
  .object({
    leetcode: z.string().trim().max(200).optional(),
    title: z.string().trim().min(1).max(200).optional(),
    difficulty: difficulty.optional(),
    tags: z.array(z.string().trim().min(1).max(60)).max(15).default([]),
    url: z.url().optional().or(z.literal("").transform(() => undefined)),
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
  if (input.leetcode) {
    const slug = parseLeetCodeSlug(input.leetcode);
    if (!slug) throw badRequest("That doesn't look like a LeetCode problem link.", "bad_leetcode_link");
    problem = await ensureLeetCodeProblem(slug, input.title ? { title: input.title, difficulty: input.difficulty, tags: input.tags } : undefined);
    if (!problem) {
      throw badRequest("Couldn't load that problem from LeetCode. Add its title and difficulty and try again.", "leetcode_lookup_failed");
    }
  } else {
    const slug = `${input.source.toLowerCase()}-${slugify(input.title!)}`;
    [problem] = await db
      .insert(problems)
      .values({ slug, title: input.title!, difficulty: input.difficulty!, tags: input.tags, url: input.url, source: input.source })
      .onConflictDoUpdate({ target: problems.slug, set: { slug } })
      .returning();
  }

  const [created] = await db
    .insert(userProblems)
    .values({
      userId: user.id,
      problemId: problem.id,
      solvedAt: input.solvedAt ?? new Date(),
      status: input.status,
      notes: input.notes,
    })
    .onConflictDoNothing()
    .returning({ id: userProblems.id });
  if (!created) throw conflict(`"${problem.title}" is already in your list.`, "already_logged");

  const [row] = await db.select(selection).from(userProblems).innerJoin(problems, eq(problems.id, userProblems.problemId))
    .where(eq(userProblems.id, created.id));
  res.status(201).json(row);
});

async function loadOwned(userId: string, id: string) {
  const [row] = await db.select(selection).from(userProblems).innerJoin(problems, eq(problems.id, userProblems.problemId))
    .where(and(eq(userProblems.id, id), eq(userProblems.userId, userId)));
  if (!row) throw notFound("Problem not found in your list.");
  return row;
}

problemsRouter.get("/:id", async (req, res) => {
  res.json(await loadOwned(currentUser(req).id, req.params.id));
});

const patchSchema = z.object({
  notes: z.string().max(50_000).nullable().optional(),
  status: status.optional(),
  favorite: z.boolean().optional(),
  patterns: z.array(z.string().trim().min(1).max(60)).max(15).optional(),
  solvedAt: z.coerce.date().nullable().optional(),
});

problemsRouter.patch("/:id", async (req, res) => {
  const user = currentUser(req);
  const input = patchSchema.parse(req.body);
  await loadOwned(user.id, req.params.id);
  if (Object.keys(input).length) {
    await db.update(userProblems).set(input).where(and(eq(userProblems.id, req.params.id), eq(userProblems.userId, user.id)));
  }
  res.json(await loadOwned(user.id, req.params.id));
});

problemsRouter.delete("/:id", async (req, res) => {
  const user = currentUser(req);
  const deleted = await db.delete(userProblems)
    .where(and(eq(userProblems.id, req.params.id), eq(userProblems.userId, user.id)))
    .returning({ id: userProblems.id });
  if (!deleted.length) throw notFound("Problem not found in your list.");
  res.status(204).end();
});

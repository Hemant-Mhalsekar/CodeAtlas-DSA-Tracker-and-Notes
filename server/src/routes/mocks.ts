import { Router } from "express";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/index.js";
import { mockInterviews } from "../db/schema.js";
import { TOPIC_BY_ID } from "../data/topics.js";
import { badRequest, conflict, notFound } from "../lib/http.js";
import { currentUser, requireAuth } from "../middleware/requireAuth.js";
import { LEVELS, mockStats, mockView, pickProblems, scoreMock } from "../services/mocks.js";

export const mocksRouter = Router();
mocksRouter.use(requireAuth);

mocksRouter.get("/", async (req, res) => {
  const user = currentUser(req);
  const [rows, stats] = await Promise.all([
    db.select().from(mockInterviews).where(eq(mockInterviews.userId, user.id)).orderBy(desc(mockInterviews.startedAt)).limit(31),
    mockStats(user.id),
  ]);
  const active = rows.find((m) => m.status === "ACTIVE");
  res.json({ active: active ? mockView(active) : null, history: rows.filter((m) => m.status === "FINISHED").slice(0, 30).map(mockView), stats });
});

mocksRouter.post("/", async (req, res) => {
  const user = currentUser(req);
  const input = z.object({
    minutes: z.number().int().min(15).max(180),
    count: z.number().int().min(1).max(3),
    level: z.enum(Object.keys(LEVELS) as [keyof typeof LEVELS, ...(keyof typeof LEVELS)[]]),
    topics: z.array(z.string()).max(6).default([]),
    includeSolved: z.boolean().default(false),
  }).parse(req.body);
  const existing = await db.query.mockInterviews.findFirst({ where: and(eq(mockInterviews.userId, user.id), eq(mockInterviews.status, "ACTIVE")) });
  if (existing) throw conflict("Finish or discard your current mock interview first.", "mock_active");
  const topics = input.topics.filter((t) => TOPIC_BY_ID.has(t));
  const problems = await pickProblems(user.id, input.level, input.count, topics, input.includeSolved);
  const [m] = await db.insert(mockInterviews).values({ userId: user.id, minutes: input.minutes, level: input.level, topics, problems }).returning();
  res.status(201).json(mockView(m));
});

async function own(userId: string, id: string) {
  const m = await db.query.mockInterviews.findFirst({ where: and(eq(mockInterviews.id, id), eq(mockInterviews.userId, userId)) });
  if (!m) throw notFound("Mock interview not found.");
  return m;
}

mocksRouter.get("/:id", async (req, res) => {
  res.json(mockView(await own(currentUser(req).id, String(req.params.id))));
});

mocksRouter.patch("/:id/problems/:index", async (req, res) => {
  const user = currentUser(req);
  const m = await own(user.id, String(req.params.id));
  if (m.status !== "ACTIVE") throw badRequest("This mock interview is over.", "finished");
  const i = Number(req.params.index);
  if (!Number.isInteger(i) || !m.problems[i]) throw notFound("No such problem in this mock.");
  const input = z.object({ outcome: z.enum(["PENDING", "SOLVED", "PARTIAL", "UNSOLVED"]).optional(), notes: z.string().max(20_000).optional() }).parse(req.body);
  const list = m.problems.map((p) => ({ ...p }));
  if (input.notes !== undefined) list[i].notes = input.notes;
  if (input.outcome !== undefined && input.outcome !== list[i].outcome) {
    list[i].outcome = input.outcome;
    list[i].doneAtSec = input.outcome === "PENDING" ? null : Math.round((Date.now() - m.startedAt.getTime()) / 1000);
  }
  const [row] = await db.update(mockInterviews).set({ problems: list }).where(eq(mockInterviews.id, m.id)).returning();
  res.json(mockView(row));
});

const rating = z.number().int().min(1).max(5);
mocksRouter.post("/:id/finish", async (req, res) => {
  const user = currentUser(req);
  const m = await own(user.id, String(req.params.id));
  if (m.status !== "ACTIVE") throw badRequest("This mock interview is already finished.", "finished");
  const { ratings, reflection } = z.object({
    ratings: z.object({ problemSolving: rating, communication: rating, code: rating, complexity: rating }),
    reflection: z.string().trim().max(5_000).optional(),
  }).parse(req.body);
  // Anything still unmarked counts as not solved.
  const list = m.problems.map((p) => (p.outcome === "PENDING" ? { ...p, outcome: "UNSOLVED" as const } : p));
  const [row] = await db.update(mockInterviews)
    .set({ status: "FINISHED", finishedAt: new Date(), problems: list, ratings, reflection: reflection || null, score: scoreMock(list, ratings) })
    .where(eq(mockInterviews.id, m.id)).returning();
  res.json(mockView(row));
});

mocksRouter.delete("/:id", async (req, res) => {
  const user = currentUser(req);
  const m = await own(user.id, String(req.params.id));
  await db.delete(mockInterviews).where(eq(mockInterviews.id, m.id));
  res.json({ ok: true });
});

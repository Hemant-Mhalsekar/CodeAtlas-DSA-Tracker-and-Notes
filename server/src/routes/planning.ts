import { Router } from "express";
import { and, desc, eq, gte, isNotNull, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/index.js";
import { difficultyEnum, focusSessions, friendships, goalKindEnum, goals, planItems, planKindEnum, problems, userProblems, users } from "../db/schema.js";
import { TOPIC_BY_ID } from "../data/topics.js";
import { badRequest, notFound } from "../lib/http.js";
import { publicUser } from "../lib/users.js";
import { currentUser, requireAuth } from "../middleware/requireAuth.js";
import { getDiscover, NEETCODE } from "../services/learn.js";
import { addDay, getGoals, getPlan, isDay, planningPool } from "../services/planning.js";
import { getSummaries } from "../services/summaries.js";
import { friendIds } from "./social.js";
import { loadChallenges } from "../services/challenges.js";

export const planningRouter = Router();
// Already authenticated by socialRouter (mounted first); this guards direct use.
planningRouter.use((req, res, next) => (req.user ? next() : requireAuth(req, res, next)));

const day = z.string().refine(isDay, "Use a date like 2026-12-05");
const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use a month like 2026-12");
const NC = new Map(NEETCODE.map((p) => [p.slug, p]));

// ---- Planner ----

planningRouter.get("/plan", async (req, res) => {
  const { from, to } = z.object({ from: day, to: day }).parse(req.query);
  if (Date.parse(to) - Date.parse(from) > 62 * 864e5) throw badRequest("Ask for at most two months at a time.");
  res.json({ items: await getPlan(currentUser(req).id, from, to) });
});

const itemSchema = z.object({
  date: day,
  kind: z.enum(planKindEnum.enumValues),
  title: z.string().trim().max(200).optional(),
  problemSlug: z.string().trim().regex(/^[a-z0-9-]+$/).max(150).optional(),
  topic: z.string().trim().max(80).optional(),
  note: z.string().trim().max(500).optional(),
});

planningRouter.post("/plan", async (req, res) => {
  const user = currentUser(req);
  const input = itemSchema.parse(req.body);
  let { title } = input;
  let difficulty: (typeof difficultyEnum.enumValues)[number] | null = null;
  let topic = input.topic ?? null;
  if (input.problemSlug) {
    const nc = NC.get(input.problemSlug);
    const known = nc ? null : await db.query.problems.findFirst({ where: eq(problems.slug, input.problemSlug) });
    title ??= nc?.title ?? known?.title;
    difficulty = nc?.difficulty ?? known?.difficulty ?? null;
    topic ??= nc?.pattern ?? known?.tags[0] ?? null;
  }
  if (input.kind === "REVISION") title ??= "Revision queue";
  if (!title) throw badRequest("Give the task a title.", "title_required");
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(planItems).where(and(eq(planItems.userId, user.id), eq(planItems.date, input.date)));
  if (n >= 20) throw badRequest("That day already has 20 tasks.", "day_full");
  const [row] = await db.insert(planItems).values({ userId: user.id, date: input.date, kind: input.kind, title, problemSlug: input.problemSlug ?? null, difficulty, topic, note: input.note ?? null, position: n }).returning();
  res.status(201).json((await getPlan(user.id, row.date, row.date)).find((i) => i.id === row.id));
});

planningRouter.patch("/plan/:id", async (req, res) => {
  const user = currentUser(req);
  const input = z.object({ date: day.optional(), done: z.boolean().optional(), title: z.string().trim().min(1).max(200).optional(), note: z.string().trim().max(500).nullable().optional(), position: z.number().int().min(0).max(100).optional() }).parse(req.body);
  const [row] = await db.update(planItems).set(input).where(and(eq(planItems.id, String(req.params.id)), eq(planItems.userId, user.id))).returning();
  if (!row) throw notFound("Task not found.");
  res.json((await getPlan(user.id, row.date, row.date)).find((i) => i.id === row.id));
});

planningRouter.delete("/plan/:id", async (req, res) => {
  const user = currentUser(req);
  const gone = await db.delete(planItems).where(and(eq(planItems.id, String(req.params.id)), eq(planItems.userId, user.id))).returning({ id: planItems.id });
  if (!gone.length) throw notFound("Task not found.");
  res.status(204).end();
});

/** Things worth adding to the plan (not already planned in the next two weeks). */
planningRouter.get("/plan/suggestions", async (req, res) => {
  const user = currentUser(req);
  const { today } = z.object({ today: day }).parse(req.query);
  const [d, planned] = await Promise.all([
    getDiscover(user.id, await friendIds(user.id)),
    db.select({ slug: planItems.problemSlug }).from(planItems).where(and(eq(planItems.userId, user.id), gte(planItems.date, addDay(today, -14)), lte(planItems.date, addDay(today, 14)))),
  ]);
  const skip = new Set(planned.map((p) => p.slug));
  const seen = new Set<string>();
  const items = [...d.weak, ...d.sheetNext, ...d.friends]
    .filter((p) => !skip.has(p.slug) && !seen.has(p.slug) && seen.add(p.slug))
    .slice(0, 8)
    .map((p) => ({ slug: p.slug, title: p.title, difficulty: p.difficulty, topic: p.topic || NC.get(p.slug)?.pattern || "", reason: p.reason }));
  res.json({ items });
});

/** Fill the next days with problems (interview focus topics first) and a daily revision slot. */
planningRouter.post("/plan/auto", async (req, res) => {
  const user = currentUser(req);
  const { from, days, perDay } = z.object({ from: day, days: z.number().int().min(1).max(14).default(7), perDay: z.number().int().min(1).max(5).default(2) }).parse(req.body);
  const to = addDay(from, days - 1);
  // Look back two weeks too, so problems planned (but not yet solved) earlier aren't planned again.
  const [recentPlan, d] = await Promise.all([getPlan(user.id, addDay(from, -14), to), getDiscover(user.id, [])]);
  const existing = recentPlan.filter((i) => i.date >= from);
  const plannedSlugs = new Set(recentPlan.map((i) => i.problemSlug));
  const fallback = [...d.weak, ...d.sheetNext].map((p) => ({ slug: p.slug, title: p.title, difficulty: p.difficulty as "EASY" | "MEDIUM" | "HARD", topic: p.topic }));
  const pool = (await planningPool(user.id, user.interviewFocus, fallback)).filter((p) => !plannedSlugs.has(p.slug));
  const values: (typeof planItems.$inferInsert)[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDay(from, i);
    const already = existing.filter((x) => x.date === date);
    const need = Math.max(0, perDay - already.filter((x) => x.kind === "PROBLEM").length);
    for (let k = 0; k < need && pool.length; k++) {
      const p = pool.shift()!;
      values.push({ userId: user.id, date, kind: "PROBLEM", title: p.title, problemSlug: p.slug, difficulty: p.difficulty, topic: p.topic, position: already.length + k });
    }
    if (!already.some((x) => x.kind === "REVISION")) values.push({ userId: user.id, date, kind: "REVISION", title: "Revision queue", position: 99 });
  }
  if (values.length) await db.insert(planItems).values(values);
  res.status(201).json({ added: values.length });
});

// ---- Goals ----

planningRouter.get("/goals", async (req, res) => {
  const { month: m, today } = z.object({ month, today: day }).parse(req.query);
  res.json({ goals: await getGoals(currentUser(req).id, m, today) });
});

planningRouter.put("/goals", async (req, res) => {
  const user = currentUser(req);
  const input = z.object({ month, kind: z.enum(goalKindEnum.enumValues), target: z.number().int().min(1).max(1000), topicId: z.string().optional() }).parse(req.body);
  if (input.kind === "TOPIC" && !TOPIC_BY_ID.has(input.topicId ?? "")) throw badRequest("Pick a topic.", "topic_required");
  const topicId = input.kind === "TOPIC" ? input.topicId! : "";
  const [row] = await db.insert(goals).values({ userId: user.id, month: input.month, kind: input.kind, topicId, target: input.target })
    .onConflictDoUpdate({ target: [goals.userId, goals.month, goals.kind, goals.topicId], set: { target: input.target } }).returning();
  res.json({ id: row.id });
});

planningRouter.delete("/goals/:id", async (req, res) => {
  const user = currentUser(req);
  const gone = await db.delete(goals).where(and(eq(goals.id, String(req.params.id)), eq(goals.userId, user.id))).returning({ id: goals.id });
  if (!gone.length) throw notFound("Goal not found.");
  res.status(204).end();
});

// ---- Interview countdown ----

planningRouter.put("/me/interview", async (req, res) => {
  const user = currentUser(req);
  const input = z.object({ date: day, title: z.string().trim().min(1).max(80), focus: z.array(z.string()).max(6).default([]) }).parse(req.body);
  const focus = input.focus.filter((f) => TOPIC_BY_ID.has(f));
  const [u] = await db.update(users).set({ interviewDate: input.date, interviewTitle: input.title, interviewFocus: focus }).where(eq(users.id, user.id)).returning();
  res.json({ user: publicUser(u) });
});

planningRouter.delete("/me/interview", async (req, res) => {
  const user = currentUser(req);
  const [u] = await db.update(users).set({ interviewDate: null, interviewTitle: null, interviewFocus: [] }).where(eq(users.id, user.id)).returning();
  res.json({ user: publicUser(u) });
});

// ---- Focus timer ----

planningRouter.post("/focus/sessions", async (req, res) => {
  const user = currentUser(req);
  const input = z.object({ minutes: z.number().int().min(1).max(180), startedAt: z.coerce.date(), userProblemId: z.string().optional(), label: z.string().trim().max(120).optional() }).parse(req.body);
  if (input.startedAt.getTime() > Date.now() + 60e3) throw badRequest("Start time is in the future.");
  if (input.userProblemId) {
    const own = await db.query.userProblems.findFirst({ where: and(eq(userProblems.id, input.userProblemId), eq(userProblems.userId, user.id)) });
    if (!own) throw notFound("Problem not found in your list.");
  }
  const [row] = await db.insert(focusSessions).values({ userId: user.id, ...input }).returning();
  res.status(201).json({ id: row.id });
});

planningRouter.get("/focus/stats", async (req, res) => {
  const user = currentUser(req);
  const { todayStart, weekStart } = z.object({ todayStart: z.coerce.date(), weekStart: z.coerce.date() }).parse(req.query);
  const since = todayStart < weekStart ? todayStart : weekStart;
  const rows = await db.select({ id: focusSessions.id, minutes: focusSessions.minutes, startedAt: focusSessions.startedAt, label: focusSessions.label, userProblemId: focusSessions.userProblemId, title: problems.title, frontendId: problems.frontendId })
    .from(focusSessions)
    .leftJoin(userProblems, eq(userProblems.id, focusSessions.userProblemId))
    .leftJoin(problems, eq(problems.id, userProblems.problemId))
    .where(and(eq(focusSessions.userId, user.id), gte(focusSessions.startedAt, since)))
    .orderBy(desc(focusSessions.startedAt));
  const today = rows.filter((r) => r.startedAt >= todayStart);
  const week = rows.filter((r) => r.startedAt >= weekStart);
  const perProblem = new Map<string, { title: string; minutes: number; userProblemId: string }>();
  for (const r of week) if (r.userProblemId && r.title) {
    const p = perProblem.get(r.userProblemId) ?? { title: r.frontendId ? `${r.frontendId}. ${r.title}` : r.title, minutes: 0, userProblemId: r.userProblemId };
    p.minutes += r.minutes;
    perProblem.set(r.userProblemId, p);
  }
  res.json({
    todayMinutes: today.reduce((s, r) => s + r.minutes, 0),
    todaySessions: today.length,
    weekMinutes: week.reduce((s, r) => s + r.minutes, 0),
    weekSessions: week.length,
    recent: today.slice(0, 10).map((r) => ({ id: r.id, minutes: r.minutes, startedAt: r.startedAt, label: r.title ? (r.frontendId ? `${r.frontendId}. ${r.title}` : r.title) : r.label })),
    topProblems: [...perProblem.values()].sort((a, b) => b.minutes - a.minutes).slice(0, 5),
  });
});

// ---- Reminders (computed on request; in-app only for now) ----

planningRouter.get("/reminders", async (req, res) => {
  const user = currentUser(req);
  const { today, hour, todayStart } = z.object({ today: day, hour: z.coerce.number().int().min(0).max(23), todayStart: z.coerce.date() }).parse(req.query);
  const out: { id: string; kind: string; title: string; body: string; href: string; tone: "info" | "warning" | "success" }[] = [];

  const [[{ due }], plan, [{ solvedToday }], summary, monthGoals, [{ requests }]] = await Promise.all([
    db.select({ due: sql<number>`count(*)::int` }).from(userProblems).where(and(eq(userProblems.userId, user.id), isNotNull(userProblems.nextReviewAt), lte(userProblems.nextReviewAt, new Date()))),
    getPlan(user.id, today, today),
    db.select({ solvedToday: sql<number>`count(*)::int` }).from(userProblems).where(and(eq(userProblems.userId, user.id), gte(userProblems.solvedAt, todayStart))),
    getSummaries([user.id]).then((m) => m.get(user.id)!),
    getGoals(user.id, today.slice(0, 7), today),
    db.select({ requests: sql<number>`count(*)::int` }).from(friendships).where(and(eq(friendships.receiverId, user.id), eq(friendships.status, "PENDING"))),
  ]);

  if (due > 0) out.push({ id: `revision-${today}`, kind: "revision", title: `${due} problem${due > 1 ? "s" : ""} due for revision`, body: "Recall them before they fade.", href: "/revision/session", tone: "info" });
  const left = plan.filter((p) => !p.done);
  if (left.length) out.push({ id: `plan-${today}-${left.length}`, kind: "plan", title: `${left.length} planned task${left.length > 1 ? "s" : ""} left today`, body: left.slice(0, 2).map((p) => p.title).join(", ") + (left.length > 2 ? "…" : ""), href: "/planner", tone: "info" });
  if (summary.currentStreak > 0 && solvedToday === 0 && hour >= 18) out.push({ id: `streak-${today}`, kind: "streak", title: `Your ${summary.currentStreak}-day streak ends tonight`, body: "Solve one problem to keep it going.", href: "/discover", tone: "warning" });
  for (const g of monthGoals.filter((g) => g.status === "behind")) out.push({ id: `goal-${g.id}-${today}`, kind: "goal", title: `Behind on your goal: ${g.label}`, body: `${g.current}/${g.target} so far. About ${g.perDayNeeded} a day gets you there.`, href: "/planner", tone: "warning" });
  if (user.interviewDate) {
    const daysLeft = Math.round((Date.parse(user.interviewDate) - Date.parse(today)) / 864e5);
    if (daysLeft >= 0 && daysLeft <= 14) out.push({ id: `interview-${today}`, kind: "interview", title: daysLeft === 0 ? `${user.interviewTitle} is today. Good luck!` : `${user.interviewTitle} in ${daysLeft} day${daysLeft > 1 ? "s" : ""}`, body: "Check your plan for the days left.", href: "/planner", tone: daysLeft <= 3 ? "warning" : "info" });
  }
  const challengeList = await loadChallenges(user.id);
  const invites = challengeList.filter((c) => c.myStatus === "INVITED" && c.status !== "finished");
  if (invites.length) out.push({ id: `challenge-invites-${invites.map((c) => c.id).join(".")}`, kind: "challenge", title: invites.length === 1 ? `${invites[0].creator?.displayName ?? invites[0].creator?.username ?? "A friend"} challenged you` : `${invites.length} challenge invites`, body: invites.length === 1 ? invites[0].title : "Accept to start competing.", href: "/challenges", tone: "success" });
  for (const c of challengeList.filter((c) => c.myStatus === "JOINED" && c.status === "active" && c.endsAt.getTime() - Date.now() < 864e5)) {
    const mine = c.members.find((m) => m.me);
    if (mine && !mine.completedAt) out.push({ id: `challenge-ending-${c.id}`, kind: "challenge", title: `"${c.title}" ends within a day`, body: `You're at ${mine.count}/${c.target}, ranked #${mine.rank} of ${c.members.length}.`, href: "/challenges", tone: "warning" });
  }
  if (requests > 0) out.push({ id: `friends-${requests}`, kind: "friends", title: `${requests} friend request${requests > 1 ? "s" : ""}`, body: "Someone wants to practice with you.", href: "/friends", tone: "success" });
  res.json({ reminders: out });
});


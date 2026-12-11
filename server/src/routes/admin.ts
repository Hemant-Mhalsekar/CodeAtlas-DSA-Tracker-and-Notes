import { Router } from "express";
import { and, count, desc, eq, gte, ilike, inArray, isNotNull, or, sql, sum } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/index.js";
import { aiShared, aiUsage, extensionTokens, jobRuns, leetcodeSnapshots, problems, reviews, userProblems, users, voiceNotes } from "../db/schema.js";
import { requireAdmin } from "../lib/admin.js";
import { HttpError, notFound } from "../lib/http.js";
import { currentUser, requireAuth } from "../middleware/requireAuth.js";
import { aiEnabled, env } from "../env.js";
import { aiModels, aiTraffic, lastFailure, lastSuccess } from "../services/ai.js";
import { MAX_LIVE_DEMOS } from "../services/demo.js";
import { JOBS } from "../services/jobs.js";

/** The admin page: how CodeAtlas is doing. Only usernames in ADMIN_USERNAMES get in. */
export const adminRouter = Router();
adminRouter.use(requireAuth, requireAdmin);

const startOfUtcDay = (d = new Date()) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
const daysAgo = (n: number) => new Date(startOfUtcDay().getTime() - n * 86_400_000);
const today = () => new Date().toISOString().slice(0, 10);
const num = (v: unknown) => Number(v ?? 0);
const real = eq(users.isDemo, false);

/** Per-day counts for the last `days` days (UTC), oldest first, with zero-filled gaps. */
function series(rows: { day: string; n: number }[], days: number) {
  const by = new Map(rows.map((r) => [r.day, num(r.n)]));
  return Array.from({ length: days }, (_, i) => {
    const day = daysAgo(days - 1 - i).toISOString().slice(0, 10);
    return { day, count: by.get(day) ?? 0 };
  });
}
const dayOf = (col: unknown) => sql<string>`to_char(${col} at time zone 'UTC', 'YYYY-MM-DD')`;

adminRouter.get("/overview", async (_req, res) => {
  const t0 = startOfUtcDay();
  const w = daysAgo(6);
  const [[u], [p], [r], [v], [demos], signups] = await Promise.all([
    db.select({
      total: count(),
      newWeek: sql<number>`count(*) filter (where ${users.createdAt} >= ${w})`,
      activeToday: sql<number>`count(*) filter (where ${users.lastSeenAt} >= ${t0})`,
      activeWeek: sql<number>`count(*) filter (where ${users.lastSeenAt} >= ${w})`,
      linked: sql<number>`count(*) filter (where ${users.leetcodeUsername} is not null)`,
    }).from(users).where(real),
    db.select({ total: count(), today: sql<number>`count(*) filter (where ${userProblems.createdAt} >= ${t0})` })
      .from(userProblems).innerJoin(users, eq(users.id, userProblems.userId)).where(real),
    db.select({ total: count(), today: sql<number>`count(*) filter (where ${reviews.reviewedAt} >= ${t0})` })
      .from(reviews).innerJoin(users, eq(users.id, reviews.userId)).where(real),
    db.select({ total: count(), today: sql<number>`count(*) filter (where ${voiceNotes.createdAt} >= ${t0})` }).from(voiceNotes),
    db.select({ live: count() }).from(users).where(eq(users.isDemo, true)),
    db.select({ day: dayOf(users.createdAt), n: count() }).from(users)
      .where(and(real, gte(users.createdAt, daysAgo(13)))).groupBy(dayOf(users.createdAt)),
  ]);
  res.json({
    users: { total: num(u.total), newThisWeek: num(u.newWeek), activeToday: num(u.activeToday), activeThisWeek: num(u.activeWeek), leetcodeLinked: num(u.linked) },
    problems: { total: num(p.total), today: num(p.today) },
    revisions: { total: num(r.total), today: num(r.today) },
    voiceNotes: { total: num(v.total), today: num(v.today) },
    demos: { live: num(demos.live), max: MAX_LIVE_DEMOS },
    signups: series(signups, 14),
  });
});

adminRouter.get("/ai", async (_req, res) => {
  const [[usedToday], week, [shared], topShared, topUsers] = await Promise.all([
    db.select({ requests: sum(aiUsage.count), people: count() }).from(aiUsage).where(eq(aiUsage.day, today())),
    db.select({ day: aiUsage.day, n: sum(aiUsage.count) }).from(aiUsage)
      .where(gte(aiUsage.day, daysAgo(6).toISOString().slice(0, 10))).groupBy(aiUsage.day),
    db.select({ answers: count(), reused: sum(aiShared.uses) }).from(aiShared),
    db.select({ kind: aiShared.kind, key: aiShared.key, uses: aiShared.uses, model: aiShared.model, createdAt: aiShared.createdAt, content: aiShared.content })
      .from(aiShared).orderBy(desc(aiShared.uses), desc(aiShared.createdAt)).limit(15),
    db.select({ id: users.id, username: users.username, count: aiUsage.count }).from(aiUsage)
      .innerJoin(users, eq(users.id, aiUsage.userId)).where(eq(aiUsage.day, today())).orderBy(desc(aiUsage.count)).limit(10),
  ]);
  // Shared keys start with the problem id (hints are "<id>:<level>"): show the problem's title.
  const ids = [...new Set(topShared.map((s) => s.key.split(":")[0]))];
  const titles = ids.length
    ? new Map((await db.select({ id: problems.id, title: problems.title, frontendId: problems.frontendId }).from(problems).where(inArray(problems.id, ids)))
        .map((p) => [p.id, p.frontendId ? `${p.frontendId}. ${p.title}` : p.title]))
    : new Map<string, string>();
  res.json({
    enabled: aiEnabled,
    dailyLimit: env.AI_DAILY_LIMIT,
    models: aiModels(),
    today: { requests: num(usedToday.requests), people: num(usedToday.people) },
    week: series(week.map((d) => ({ day: d.day, n: num(d.n) })), 7),
    traffic: aiTraffic(),
    lastSuccess,
    lastFailure,
    shared: {
      answers: num(shared.answers),
      requestsSaved: num(shared.reused),
      top: topShared.map((s) => ({
        kind: s.kind,
        key: s.key,
        problem: titles.get(s.key.split(":")[0]) ?? s.key,
        level: s.kind === "hint" ? Number(s.key.split(":")[1]) || null : null,
        uses: s.uses,
        model: s.model,
        createdAt: s.createdAt,
        preview: s.content.slice(0, 280),
      })),
    },
    topUsersToday: topUsers,
  });
});

/** Removes a shared answer (a bad one): the next person who asks gets a fresh answer. */
adminRouter.delete("/ai/shared", async (req, res) => {
  const { kind, key } = z.object({ kind: z.string().min(1), key: z.string().min(1) }).parse(req.body ?? {});
  const gone = await db.delete(aiShared).where(and(eq(aiShared.kind, kind), eq(aiShared.key, key))).returning({ key: aiShared.key });
  if (!gone.length) throw notFound("That shared answer is already gone.");
  res.status(204).end();
});

adminRouter.get("/health", async (_req, res) => {
  const [[dbSize], tables, [voice], runs, failing] = await Promise.all([
    db.execute<{ bytes: string }>(sql`select pg_database_size(current_database())::text as bytes`).then((r) => r.rows),
    db.execute<{ name: string; bytes: string; rows: string }>(sql`
      select c.relname as name, pg_total_relation_size(c.oid)::text as bytes, greatest(c.reltuples, 0)::bigint::text as rows
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where c.relkind = 'r' and n.nspname = 'public'
      order by pg_total_relation_size(c.oid) desc limit 8`).then((r) => r.rows),
    db.select({ bytes: sum(voiceNotes.size), notes: count() }).from(voiceNotes),
    db.select().from(jobRuns).orderBy(desc(jobRuns.startedAt)).limit(60),
    db.select({
      username: users.username, leetcodeUsername: users.leetcodeUsername,
      error: leetcodeSnapshots.lastError, lastSyncedAt: leetcodeSnapshots.lastSyncedAt,
    }).from(leetcodeSnapshots).innerJoin(users, eq(users.id, leetcodeSnapshots.userId))
      .where(and(real, isNotNull(leetcodeSnapshots.lastError))).orderBy(desc(leetcodeSnapshots.lastSyncedAt)).limit(25),
  ]);
  const jobs = (Object.keys(JOBS) as (keyof typeof JOBS)[]).map((job) => {
    const mine = runs.filter((r) => r.job === job);
    return { job, name: JOBS[job], last: mine[0] ?? null, recent: mine.slice(0, 8) };
  });
  res.json({
    server: {
      startedAt: new Date(Date.now() - process.uptime() * 1000).toISOString(),
      node: process.version,
      commit: process.env.RENDER_GIT_COMMIT?.slice(0, 7) ?? null,
      memoryMb: Math.round(process.memoryUsage().rss / 1048576),
    },
    database: { bytes: num(dbSize?.bytes), tables: tables.map((t) => ({ name: t.name, bytes: num(t.bytes), rows: num(t.rows) })) },
    voice: { bytes: num(voice.bytes), notes: num(voice.notes) },
    jobs,
    syncFailures: failing,
  });
});

const PAGE = 25;

adminRouter.get("/users", async (req, res) => {
  const { q, page, demo } = z.object({
    q: z.string().trim().max(80).optional(),
    page: z.coerce.number().int().min(0).max(1000).default(0),
    demo: z.enum(["true", "false"]).optional(),
  }).parse(req.query);
  const where = and(
    demo === "true" ? eq(users.isDemo, true) : real,
    q ? or(ilike(users.username, `%${q}%`), ilike(users.email, `%${q}%`), ilike(users.displayName, `%${q}%`), ilike(users.leetcodeUsername, `%${q}%`)) : undefined,
  );
  const problemsCount = db.select({ userId: userProblems.userId, n: count().as("n") }).from(userProblems).groupBy(userProblems.userId).as("pc");
  const [rows, [total]] = await Promise.all([
    db.select({
      id: users.id, username: users.username, displayName: users.displayName, email: users.email,
      leetcodeUsername: users.leetcodeUsername, leetcodeVerified: users.leetcodeVerified, isDemo: users.isDemo,
      createdAt: users.createdAt, lastSeenAt: users.lastSeenAt, problems: sql<number>`coalesce(${problemsCount.n}, 0)`,
    }).from(users).leftJoin(problemsCount, eq(problemsCount.userId, users.id)).where(where)
      .orderBy(sql`${users.lastSeenAt} desc nulls last`, desc(users.createdAt)).limit(PAGE).offset(page * PAGE),
    db.select({ n: count() }).from(users).where(where),
  ]);
  res.json({ items: rows.map((r) => ({ ...r, problems: num(r.problems) })), total: num(total.n), page, pageSize: PAGE });
});

/** One user's account details and activity counts. Never their notes. */
adminRouter.get("/users/:id", async (req, res) => {
  const id = String(req.params.id);
  const u = await db.query.users.findFirst({ where: eq(users.id, id) });
  if (!u) throw notFound("User not found.");
  const [[p], [r], [v], [ai], [ext], snap] = await Promise.all([
    db.select({ n: count() }).from(userProblems).where(eq(userProblems.userId, id)),
    db.select({ n: count(), last: sql<Date | null>`max(${reviews.reviewedAt})` }).from(reviews).where(eq(reviews.userId, id)),
    db.select({ n: count(), bytes: sum(voiceNotes.size) }).from(voiceNotes).where(eq(voiceNotes.userId, id)),
    db.select({ n: aiUsage.count }).from(aiUsage).where(and(eq(aiUsage.userId, id), eq(aiUsage.day, today()))),
    db.select({ n: count() }).from(extensionTokens).where(and(eq(extensionTokens.userId, id), sql`${extensionTokens.revokedAt} is null`)),
    db.query.leetcodeSnapshots.findFirst({ where: eq(leetcodeSnapshots.userId, id) }),
  ]);
  res.json({
    id: u.id, username: u.username, displayName: u.displayName, email: u.email, isDemo: u.isDemo,
    createdAt: u.createdAt, lastSeenAt: u.lastSeenAt, google: Boolean(u.googleId), hasPassword: Boolean(u.passwordHash),
    leetcode: u.leetcodeUsername ? { username: u.leetcodeUsername, verified: u.leetcodeVerified, lastSyncedAt: snap?.lastSyncedAt ?? null, lastError: snap?.lastError ?? null, solved: snap?.totalSolved ?? null } : null,
    reminders: { email: u.reminderEmail, push: u.reminderPush, weekly: u.weeklyEmail, hour: u.reminderHour, timezone: u.timezone },
    counts: { problems: num(p.n), revisions: num(r.n), lastRevision: r.last, voiceNotes: num(v.n), voiceBytes: num(v.bytes), extensionConnections: num(ext.n) },
    ai: { usedToday: num(ai?.n), limit: env.AI_DAILY_LIMIT },
  });
});

const target = async (id: string) => {
  const u = await db.query.users.findFirst({ where: eq(users.id, id) });
  if (!u) throw notFound("User not found.");
  return u;
};

adminRouter.post("/users/:id/reset-ai", async (req, res) => {
  const u = await target(String(req.params.id));
  await db.delete(aiUsage).where(and(eq(aiUsage.userId, u.id), eq(aiUsage.day, today())));
  res.status(204).end();
});

/** Signs the user out of the website and the phone app everywhere, and disconnects the extension. */
adminRouter.post("/users/:id/sign-out", async (req, res) => {
  const u = await target(String(req.params.id));
  await db.update(users).set({ sessionVersion: sql`${users.sessionVersion} + 1` }).where(eq(users.id, u.id));
  await db.update(extensionTokens).set({ revokedAt: new Date() }).where(and(eq(extensionTokens.userId, u.id), sql`${extensionTokens.revokedAt} is null`));
  res.status(204).end();
});

/** Deletes an account and everything in it. The username must be typed to confirm. */
adminRouter.delete("/users/:id", async (req, res) => {
  const me = currentUser(req);
  const u = await target(String(req.params.id));
  if (u.id === me.id) throw new HttpError(400, "Delete your own account from Settings instead.", "own_account");
  const { confirm } = z.object({ confirm: z.string().trim() }).parse(req.body ?? {});
  if (confirm.toLowerCase() !== u.username.toLowerCase()) throw new HttpError(400, "Type their username exactly to confirm.", "confirm_mismatch");
  await db.delete(users).where(eq(users.id, u.id));
  console.log(`[admin] ${me.username} deleted account ${u.username}`);
  res.status(204).end();
});

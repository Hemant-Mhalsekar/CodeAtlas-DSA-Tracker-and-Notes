import { Router } from "express";
import { and, count, desc, eq, gte, ilike, inArray, isNotNull, isNull, or, sql, sum } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/index.js";
import QRCode from "qrcode";
import { adminAudit, adminSecurity, announcements, feedback, FEEDBACK_KINDS, FEEDBACK_STATUSES, aiShared, aiUsage, extensionTokens, jobRuns, leetcodeSnapshots, problems, reviews, userProblems, users, voiceNotes } from "../db/schema.js";
import { adminByUsernameOnly, adminUnlock, audit, clearAdminCookie, requireAdmin, requireAdminUnlocked, requireSameOrigin, setAdminCookie, ADMIN_IDLE_MS, ADMIN_MAX_MS } from "../lib/admin.js";
import { decryptSecret, encryptSecret, hashBackupCode, newBackupCodes, newSecret, otpauthUrl, verifyCode } from "../lib/totp.js";
import { HttpError, notFound } from "../lib/http.js";
import { currentUser, requireAuth } from "../middleware/requireAuth.js";
import { aiEnabled, emailProvider, emailWarning, env } from "../env.js";
import { aiAvailable, aiModels, aiTraffic, lastFailure, lastSuccess } from "../services/ai.js";
import { MAX_LIVE_DEMOS } from "../services/demo.js";
import { JOBS } from "../services/jobs.js";
import { feedbackReplyEmail } from "../services/digest.js";
import { getMailer } from "../services/notify.js";
import { prewarmCoverage, prewarmState, startPrewarm, stopPrewarm } from "../services/prewarm.js";

/**
 * The admin page: how CodeAtlas is doing. Only accounts in ADMIN_USER_IDS / ADMIN_USERNAMES get
 * in (everyone else: 404), and only after entering a code from their authenticator app.
 */
export const adminRouter = Router();
adminRouter.use(requireAuth, requireAdmin, requireSameOrigin);

// ---- Two-step verification: set up, unlock, lock ----

const MAX_FAILURES = 5;
const LOCKOUT_MS = 15 * 60 * 1000;

const securityOf = (userId: string) => db.query.adminSecurity.findFirst({ where: eq(adminSecurity.userId, userId) });

adminRouter.get("/session", async (req, res) => {
  const me = currentUser(req);
  const sec = await securityOf(me.id);
  const unlock = adminUnlock(req);
  res.json({
    totpEnabled: Boolean(sec?.enabledAt),
    unlocked: Boolean(unlock && sec?.enabledAt),
    hardLimitAt: unlock ? new Date(unlock.unlockedAt + ADMIN_MAX_MS).toISOString() : null,
    idleMinutes: ADMIN_IDLE_MS / 60_000,
    backupCodesLeft: sec?.enabledAt ? sec.backupCodes.length : null,
    lockedUntil: sec?.lockedUntil && sec.lockedUntil > new Date() ? sec.lockedUntil : null,
    userId: me.id,
    byUsernameOnly: adminByUsernameOnly(me),
  });
});

/** Starts setup: a new secret and its QR code. Only before two-step verification is on. */
adminRouter.post("/setup/start", async (req, res) => {
  const me = currentUser(req);
  const sec = await securityOf(me.id);
  if (sec?.enabledAt) throw new HttpError(409, "Two-step verification is already set up.", "totp_enabled");
  const secret = newSecret();
  const stored = encryptSecret(secret, env.JWT_SECRET);
  await db.insert(adminSecurity).values({ userId: me.id, totpSecret: stored })
    .onConflictDoUpdate({ target: adminSecurity.userId, set: { totpSecret: stored, lastStep: 0, failedAttempts: 0, lockedUntil: null } });
  const url = otpauthUrl(secret, me.username);
  res.json({ secret, otpauthUrl: url, qr: await QRCode.toDataURL(url, { margin: 1, width: 220 }) });
});

/** Counts a wrong code; after five, unlocking is refused for 15 minutes. */
async function wrongCode(req: Parameters<typeof audit>[0], userId: string, failures: number) {
  const n = failures + 1;
  const lock = n >= MAX_FAILURES;
  await db.update(adminSecurity)
    .set({ failedAttempts: lock ? 0 : n, lockedUntil: lock ? new Date(Date.now() + LOCKOUT_MS) : null })
    .where(eq(adminSecurity.userId, userId));
  await audit(req, lock ? "unlock_locked_out" : "unlock_failed");
  throw lock
    ? new HttpError(429, "Too many wrong codes. Admin is locked for 15 minutes.", "admin_lockout")
    : new HttpError(400, `That code didn't work. ${MAX_FAILURES - n} ${MAX_FAILURES - n === 1 ? "try" : "tries"} left before a 15-minute lock.`, "bad_code");
}

function refuseIfLocked(sec: { lockedUntil: Date | null }) {
  if (sec.lockedUntil && sec.lockedUntil > new Date()) {
    const mins = Math.ceil((sec.lockedUntil.getTime() - Date.now()) / 60_000);
    throw new HttpError(429, `Too many wrong codes. Try again in ${mins} minute${mins === 1 ? "" : "s"}.`, "admin_lockout");
  }
}

const codeBody = z.object({ code: z.string().trim().min(6).max(20) });

/** Finishes setup with the first code from the app; returns the backup codes (shown once). */
adminRouter.post("/setup/confirm", async (req, res) => {
  const me = currentUser(req);
  const { code } = codeBody.parse(req.body ?? {});
  const sec = await securityOf(me.id);
  if (!sec) throw new HttpError(400, "Start the setup first.", "no_setup");
  if (sec.enabledAt) throw new HttpError(409, "Two-step verification is already set up.", "totp_enabled");
  refuseIfLocked(sec);
  const step = verifyCode(decryptSecret(sec.totpSecret, env.JWT_SECRET), code, sec.lastStep);
  if (step === null) await wrongCode(req, me.id, sec.failedAttempts);
  const codes = newBackupCodes();
  await db.update(adminSecurity)
    .set({ enabledAt: new Date(), lastStep: step!, backupCodes: codes.map(hashBackupCode), failedAttempts: 0, lockedUntil: null })
    .where(eq(adminSecurity.userId, me.id));
  await audit(req, "totp_setup");
  res.json({ backupCodes: codes, ...setAdminCookie(res, me) });
});

/** Unlocks admin with a 6-digit code, or a backup code (each works once). */
adminRouter.post("/unlock", async (req, res) => {
  const me = currentUser(req);
  const { code } = codeBody.parse(req.body ?? {});
  const sec = await securityOf(me.id);
  if (!sec?.enabledAt) throw new HttpError(400, "Set up two-step verification first.", "no_setup");
  refuseIfLocked(sec);
  const digits = code.replace(/\s+/g, "");
  if (/^\d{6}$/.test(digits)) {
    const step = verifyCode(decryptSecret(sec.totpSecret, env.JWT_SECRET), digits, sec.lastStep);
    if (step === null) await wrongCode(req, me.id, sec.failedAttempts);
    await db.update(adminSecurity).set({ lastStep: step!, failedAttempts: 0 }).where(eq(adminSecurity.userId, me.id));
    await audit(req, "unlock");
    return void res.json({ backupCodesLeft: sec.backupCodes.length, ...setAdminCookie(res, me) });
  }
  const hash = hashBackupCode(code);
  if (!sec.backupCodes.includes(hash)) await wrongCode(req, me.id, sec.failedAttempts);
  const left = sec.backupCodes.filter((h) => h !== hash);
  await db.update(adminSecurity).set({ backupCodes: left, failedAttempts: 0 }).where(eq(adminSecurity.userId, me.id));
  await audit(req, "unlock_backup_code", undefined, `${left.length} backup codes left`);
  res.json({ backupCodesLeft: left.length, ...setAdminCookie(res, me) });
});

adminRouter.post("/lock", async (req, res) => {
  clearAdminCookie(res);
  await audit(req, "lock");
  res.status(204).end();
});

// Everything below needs the code.
adminRouter.use(requireAdminUnlocked);

/** New backup codes (the old ones stop working). Needs a current code from the app. */
adminRouter.post("/backup-codes", async (req, res) => {
  const me = currentUser(req);
  const { code } = codeBody.parse(req.body ?? {});
  const sec = await securityOf(me.id);
  if (!sec?.enabledAt) throw new HttpError(400, "Set up two-step verification first.", "no_setup");
  refuseIfLocked(sec);
  const step = verifyCode(decryptSecret(sec.totpSecret, env.JWT_SECRET), code, sec.lastStep);
  if (step === null) await wrongCode(req, me.id, sec.failedAttempts);
  const codes = newBackupCodes();
  await db.update(adminSecurity).set({ backupCodes: codes.map(hashBackupCode), lastStep: step!, failedAttempts: 0 }).where(eq(adminSecurity.userId, me.id));
  await audit(req, "backup_codes_renewed");
  res.json({ backupCodes: codes });
});

/** The audit log, newest first. */
adminRouter.get("/audit", async (req, res) => {
  const { page } = z.object({ page: z.coerce.number().int().min(0).max(1000).default(0) }).parse(req.query);
  const [items, [total]] = await Promise.all([
    db.select().from(adminAudit).orderBy(desc(adminAudit.at)).limit(50).offset(page * 50),
    db.select({ n: count() }).from(adminAudit),
  ]);
  res.json({ items, total: num(total.n), page, pageSize: 50 });
});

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
  // Versions in use over the last 30 days.
  const month = daysAgo(29);
  const [appVersions, extVersions, [openFeedback]] = await Promise.all([
    db.select({ version: users.appVersion, n: count() }).from(users).where(and(real, gte(users.appSeenAt, month))).groupBy(users.appVersion).orderBy(desc(count())),
    db.select({ version: users.extensionVersion, n: count() }).from(users).where(and(real, gte(users.extensionSeenAt, month))).groupBy(users.extensionVersion).orderBy(desc(count())),
    db.select({ n: count() }).from(feedback).where(eq(feedback.status, "OPEN")),
  ]);
  res.json({
    users: { total: num(u.total), newThisWeek: num(u.newWeek), activeToday: num(u.activeToday), activeThisWeek: num(u.activeWeek), leetcodeLinked: num(u.linked) },
    problems: { total: num(p.total), today: num(p.today) },
    revisions: { total: num(r.total), today: num(r.today) },
    voiceNotes: { total: num(v.total), today: num(v.today) },
    demos: { live: num(demos.live), max: MAX_LIVE_DEMOS },
    signups: series(signups, 14),
    versions: {
      app: appVersions.map((v) => ({ version: v.version ?? "?", users: num(v.n) })),
      extension: extVersions.map((v) => ({ version: v.version ?? "?", users: num(v.n) })),
    },
    openFeedback: num(openFeedback.n),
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
    prewarm: { ...prewarmState(), coverage: await prewarmCoverage() },
  });
});

/** Starts (or stops) pre-generating shared answers for the NeetCode 150. */
adminRouter.post("/ai/prewarm", async (req, res) => {
  const { action } = z.object({ action: z.enum(["start", "stop"]) }).parse(req.body ?? {});
  if (action === "start") {
    if (!aiAvailable()) throw new HttpError(400, "AI is off on the server.", "ai_disabled");
    startPrewarm();
  } else stopPrewarm();
  await audit(req, action === "start" ? "prewarm_start" : "prewarm_stop");
  res.json(prewarmState());
});

/** Removes a shared answer (a bad one): the next person who asks gets a fresh answer. */
adminRouter.delete("/ai/shared", async (req, res) => {
  const { kind, key } = z.object({ kind: z.string().min(1), key: z.string().min(1) }).parse(req.body ?? {});
  const gone = await db.delete(aiShared).where(and(eq(aiShared.kind, kind), eq(aiShared.key, key))).returning({ key: aiShared.key });
  if (!gone.length) throw notFound("That shared answer is already gone.");
  await audit(req, "delete_shared_answer", { id: key, label: kind });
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
    email: { provider: emailProvider, from: emailProvider ? env.EMAIL_FROM : null, warning: emailWarning },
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
  await audit(req, "view_user", { id: u.id, label: u.username });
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
  await audit(req, "reset_ai_allowance", { id: u.id, label: u.username });
  res.status(204).end();
});

/** Signs the user out of the website and the phone app everywhere, and disconnects the extension. */
adminRouter.post("/users/:id/sign-out", async (req, res) => {
  const u = await target(String(req.params.id));
  await db.update(users).set({ sessionVersion: sql`${users.sessionVersion} + 1` }).where(eq(users.id, u.id));
  await db.update(extensionTokens).set({ revokedAt: new Date() }).where(and(eq(extensionTokens.userId, u.id), sql`${extensionTokens.revokedAt} is null`));
  await audit(req, "sign_out_user", { id: u.id, label: u.username });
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
  await audit(req, "delete_user", { id: u.id, label: u.username }, `${u.email}`);
  console.log(`[admin] ${me.username} deleted account ${u.username}`);
  res.status(204).end();
});

// ---- Feedback inbox ----

adminRouter.get("/feedback", async (req, res) => {
  const { status, kind, page } = z.object({
    status: z.enum([...FEEDBACK_STATUSES, "ALL"]).default("OPEN"),
    kind: z.enum([...FEEDBACK_KINDS, "ALL"]).default("ALL"),
    page: z.coerce.number().int().min(0).max(1000).default(0),
  }).parse(req.query);
  const where = and(status === "ALL" ? undefined : eq(feedback.status, status), kind === "ALL" ? undefined : eq(feedback.kind, kind));
  const [items, [total], counts] = await Promise.all([
    db.select({
      id: feedback.id, kind: feedback.kind, title: feedback.title, body: feedback.body, page: feedback.page, platform: feedback.platform,
      appVersion: feedback.appVersion, status: feedback.status, reply: feedback.reply, repliedAt: feedback.repliedAt, createdAt: feedback.createdAt,
      userId: feedback.userId, username: users.username,
    }).from(feedback).innerJoin(users, eq(users.id, feedback.userId)).where(where).orderBy(desc(feedback.createdAt)).limit(30).offset(page * 30),
    db.select({ n: count() }).from(feedback).where(where),
    db.select({ status: feedback.status, n: count() }).from(feedback).groupBy(feedback.status),
  ]);
  res.json({ items, total: num(total.n), page, pageSize: 30, counts: Object.fromEntries(counts.map((c) => [c.status, num(c.n)])) });
});

/** Changes a report's status and/or replies to it; the user sees a "new reply" badge. */
adminRouter.patch("/feedback/:id", async (req, res) => {
  const input = z.object({
    status: z.enum(FEEDBACK_STATUSES).optional(),
    reply: z.string().trim().max(2000).optional(),
    notify: z.boolean().default(true),
  }).parse(req.body ?? {});
  const row = await db.query.feedback.findFirst({ where: eq(feedback.id, String(req.params.id)) });
  if (!row) throw notFound("That report is gone.");
  const set: Partial<typeof feedback.$inferInsert> = {};
  if (input.status && input.status !== row.status) set.status = input.status;
  if (input.reply !== undefined && input.reply !== (row.reply ?? "")) Object.assign(set, { reply: input.reply || null, repliedAt: input.reply ? new Date() : null });
  if (!Object.keys(set).length) return void res.json({ emailed: false });
  set.seenByUser = false;
  await db.update(feedback).set(set).where(eq(feedback.id, row.id));
  // A new reply is also emailed, so people hear back without checking the page. Never fails the save.
  let emailed = false;
  let emailError: string | null = null;
  const mailer = getMailer();
  if (input.notify && set.reply && mailer) {
    const owner = await db.query.users.findFirst({ where: eq(users.id, row.userId) });
    if (owner && !owner.isDemo) {
      try {
        await mailer.send(feedbackReplyEmail(owner, { title: row.title, reply: set.reply, status: set.status ?? row.status }));
        emailed = true;
      } catch (e) {
        emailError = e instanceof Error ? e.message : String(e);
      }
    }
  }
  await audit(req, "feedback_update", { id: row.id, label: row.title }, [set.status && `status ${set.status}`, set.reply !== undefined && (set.reply ? "replied" : "removed reply"), emailed && "emailed"].filter(Boolean).join(", "));
  res.json({ emailed, emailError });
});

// ---- Announcement banner ----

adminRouter.get("/announcements", async (_req, res) => {
  const items = await db.select().from(announcements).orderBy(desc(announcements.startsAt)).limit(20);
  res.json({ items });
});

adminRouter.post("/announcements", async (req, res) => {
  const me = currentUser(req);
  const input = z.object({
    message: z.string().trim().min(3).max(280),
    tone: z.enum(["info", "warning"]).default("info"),
    link: z.url({ protocol: /^https?$/ }).max(300).optional().or(z.literal("").transform(() => undefined)),
    hours: z.number().int().min(1).max(24 * 60).optional(),
  }).parse(req.body ?? {});
  const now = new Date();
  // One banner at a time: end the one that's showing.
  await db.update(announcements).set({ endsAt: now }).where(or(isNull(announcements.endsAt), gte(announcements.endsAt, now)));
  const [a] = await db.insert(announcements).values({
    message: input.message, tone: input.tone, link: input.link ?? null, startsAt: now,
    endsAt: input.hours ? new Date(now.getTime() + input.hours * 3600_000) : null, createdBy: me.username,
  }).returning();
  await audit(req, "announcement_start", { id: a.id, label: input.message.slice(0, 80) });
  res.status(201).json(a);
});

adminRouter.post("/announcements/:id/end", async (req, res) => {
  const [a] = await db.update(announcements).set({ endsAt: new Date() }).where(eq(announcements.id, String(req.params.id))).returning();
  if (!a) throw notFound("Not found.");
  await audit(req, "announcement_end", { id: a.id, label: a.message.slice(0, 80) });
  res.status(204).end();
});

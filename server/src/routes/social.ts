import { earnedAchievements } from "../services/achievements.js";
import { Router } from "express";
import { and, desc, eq, gte, ilike, inArray, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/index.js";
import { friendships, problems, userProblems, users, type User } from "../db/schema.js";
import { badRequest, conflict, HttpError, notFound } from "../lib/http.js";
import { publicUser } from "../lib/users.js";
import { currentUser, optionalAuth, requireAuth } from "../middleware/requireAuth.js";
import { getHeatmap, getSummaries } from "../services/summaries.js";
import { startOfWeek, dayKey } from "../services/streaks.js";

export const socialRouter = Router();

/** What other people may see about a user. */
export function userCard(u: User) {
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    avatarUrl: u.avatarUrl,
    leetcodeUsername: u.leetcodeVerified ? u.leetcodeUsername : null,
    leetcodeVerified: u.leetcodeVerified,
  };
}

type Relation = { status: "self" | "friends" | "outgoing" | "incoming" | "none"; requestId?: string };

async function relationsWith(me: string, others: string[]): Promise<Map<string, Relation>> {
  const map = new Map<string, Relation>(others.map((o) => [o, { status: o === me ? "self" : "none" }]));
  if (!others.length) return map;
  const rows = await db.select().from(friendships).where(
    and(
      or(and(eq(friendships.senderId, me), inArray(friendships.receiverId, others)), and(eq(friendships.receiverId, me), inArray(friendships.senderId, others))),
      ne(friendships.status, "REJECTED"),
    ),
  );
  for (const r of rows) {
    const other = r.senderId === me ? r.receiverId : r.senderId;
    map.set(other, r.status === "ACCEPTED" ? { status: "friends", requestId: r.id } : { status: r.senderId === me ? "outgoing" : "incoming", requestId: r.id });
  }
  return map;
}

export async function friendIds(me: string): Promise<string[]> {
  const rows = await db.select({ a: friendships.senderId, b: friendships.receiverId }).from(friendships)
    .where(and(eq(friendships.status, "ACCEPTED"), or(eq(friendships.senderId, me), eq(friendships.receiverId, me))));
  return rows.map((r) => (r.a === me ? r.b : r.a));
}

// ---- Account settings ----

const settingsSchema = z.object({
  displayName: z.string().trim().min(1).max(60).optional(),
  profilePublic: z.boolean().optional(),
  shareActivity: z.boolean().optional(),
});

socialRouter.patch("/me", requireAuth, async (req, res) => {
  const user = currentUser(req);
  const input = settingsSchema.parse(req.body);
  const [updated] = Object.keys(input).length ? await db.update(users).set(input).where(eq(users.id, user.id)).returning() : [user];
  res.json({ user: publicUser(updated) });
});

// ---- Finding people ----

socialRouter.get("/users/search", requireAuth, async (req, res) => {
  const me = currentUser(req);
  const q = z.string().trim().min(2, "Type at least 2 characters").max(40).parse(req.query.q ?? "");
  const like = `%${q.replace(/[%_\\]/g, "\\$&")}%`;
  const rows = await db.select().from(users)
    .where(and(ne(users.id, me.id), eq(users.isDemo, false), or(ilike(users.username, like), ilike(users.displayName, like), and(eq(users.leetcodeVerified, true), ilike(users.leetcodeUsername, like)))))
    .orderBy(sql`(lower(${users.username}) = lower(${q})) desc`, users.username)
    .limit(10);
  const rel = await relationsWith(me.id, rows.map((r) => r.id));
  res.json({ users: rows.map((u) => ({ ...userCard(u), relation: rel.get(u.id) })) });
});

// Public profiles are viewable without logging in (for sharing); private ones only by friends.
socialRouter.get("/users/:username", optionalAuth, async (req, res) => {
  const me = req.user;
  const u = await db.query.users.findFirst({ where: sql`lower(${users.username}) = lower(${String(req.params.username)})` });
  if (!u) throw notFound("No CodeAtlas user with that username.");
  // Demo accounts are only visible to themselves and their sample friends.
  if (u.isDemo && (!me || (me.id !== u.id && !(await friendIds(me.id)).includes(u.id)))) throw notFound("No CodeAtlas user with that username.");
  const rel: Relation = me ? (await relationsWith(me.id, [u.id])).get(u.id)! : { status: "none" };
  if (!u.profilePublic && rel.status !== "self" && rel.status !== "friends") {
    throw new HttpError(403, me ? "This profile is private. Send a friend request to see it." : "This profile is private.", "private_profile");
  }
  const [summaries, heatmap, topTags, recent] = await Promise.all([
    getSummaries([u.id]),
    getHeatmap(u.id),
    db.select({ tag: sql<string>`t`, count: sql<number>`count(*)::int` })
      .from(sql`${userProblems} join ${problems} on ${problems.id} = ${userProblems.problemId}, unnest(${problems.tags}) as t`)
      .where(eq(userProblems.userId, u.id)).groupBy(sql`t`).orderBy(sql`count(*) desc, t`).limit(8),
    u.shareActivity || rel.status === "self"
      ? db.select({ title: problems.title, frontendId: problems.frontendId, difficulty: problems.difficulty, solvedAt: userProblems.solvedAt })
        .from(userProblems).innerJoin(problems, eq(problems.id, userProblems.problemId))
        .where(and(eq(userProblems.userId, u.id), sql`${userProblems.solvedAt} is not null`))
        .orderBy(desc(userProblems.solvedAt)).limit(8)
      : Promise.resolve(null),
  ]);
  // Notes this viewer may read: public ones, plus friends-only ones for friends (and the owner).
  const modes: ("PUBLIC" | "FRIENDS")[] = rel.status === "self" || rel.status === "friends" ? ["PUBLIC", "FRIENDS"] : ["PUBLIC"];
  const sharedNotes = await db.select({ token: userProblems.shareToken, mode: userProblems.shareMode, title: problems.title, frontendId: problems.frontendId, difficulty: problems.difficulty, updatedAt: userProblems.updatedAt })
    .from(userProblems).innerJoin(problems, eq(problems.id, userProblems.problemId))
    .where(and(eq(userProblems.userId, u.id), inArray(userProblems.shareMode, modes), sql`(${userProblems.note} <> '{}'::jsonb or coalesce(${userProblems.notes}, '') <> '')`))
    .orderBy(desc(userProblems.updatedAt)).limit(20);
  const achievements = (await earnedAchievements([u.id])).get(u.id) ?? [];
  res.json({ user: { ...userCard(u), createdAt: u.createdAt }, relation: rel, summary: summaries.get(u.id), heatmap, topTags, recent, sharedNotes, achievements });
});

// Everything below needs a logged-in user.
socialRouter.use(requireAuth);

// ---- Friends ----

socialRouter.get("/friends", async (req, res) => {
  const me = currentUser(req);
  const rows = await db.select().from(friendships)
    .where(and(or(eq(friendships.senderId, me.id), eq(friendships.receiverId, me.id)), inArray(friendships.status, ["PENDING", "ACCEPTED"])))
    .orderBy(desc(friendships.createdAt));
  const ids = [...new Set(rows.map((r) => (r.senderId === me.id ? r.receiverId : r.senderId)))];
  const [people, summaries] = await Promise.all([
    ids.length ? db.select().from(users).where(inArray(users.id, ids)) : Promise.resolve([]),
    getSummaries(rows.filter((r) => r.status === "ACCEPTED").map((r) => (r.senderId === me.id ? r.receiverId : r.senderId))),
  ]);
  const byId = new Map(people.map((p) => [p.id, p]));
  const friends = [];
  const incoming = [];
  const outgoing = [];
  for (const r of rows) {
    const otherId = r.senderId === me.id ? r.receiverId : r.senderId;
    const other = byId.get(otherId);
    if (!other) continue;
    if (r.status === "ACCEPTED") friends.push({ ...userCard(other), friendshipId: r.id, since: r.respondedAt ?? r.createdAt, summary: summaries.get(otherId) });
    else if (r.receiverId === me.id) incoming.push({ requestId: r.id, user: userCard(other), sentAt: r.createdAt });
    else outgoing.push({ requestId: r.id, user: userCard(other), sentAt: r.createdAt });
  }
  friends.sort((a, b) => (b.summary?.thisWeek ?? 0) - (a.summary?.thisWeek ?? 0) || (b.summary?.totalSolved ?? 0) - (a.summary?.totalSolved ?? 0));
  res.json({ friends, incoming, outgoing });
});

const MAX_FRIENDS = 200;

socialRouter.post("/friends/requests", async (req, res) => {
  const me = currentUser(req);
  const { username } = z.object({ username: z.string().trim().min(1).max(40) }).parse(req.body);
  const other = await db.query.users.findFirst({ where: sql`lower(${users.username}) = lower(${username})` });
  if (!other) throw notFound("No CodeAtlas user with that username.");
  if (other.id === me.id) throw badRequest("You can't add yourself.", "self");
  if (me.isDemo !== other.isDemo) {
    if (me.isDemo) throw new HttpError(403, "Adding real people isn't available in the demo. Create a free account to use it.", "demo_restricted");
    throw notFound("No CodeAtlas user with that username.");
  }

  const rel = (await relationsWith(me.id, [other.id])).get(other.id)!;
  if (rel.status === "friends") throw conflict("You're already friends.", "already_friends");
  if (rel.status === "outgoing") throw conflict("Request already sent.", "already_requested");
  if ((await friendIds(me.id)).length >= MAX_FRIENDS) throw badRequest(`You can have up to ${MAX_FRIENDS} friends.`, "too_many");

  if (rel.status === "incoming") {
    // They already asked us: sending a request back means yes.
    await db.update(friendships).set({ status: "ACCEPTED", respondedAt: new Date() }).where(eq(friendships.id, rel.requestId!));
    return void res.status(200).json({ status: "friends", requestId: rel.requestId });
  }
  // Re-sending after a decline reuses the old row.
  const [row] = await db.insert(friendships).values({ senderId: me.id, receiverId: other.id })
    .onConflictDoUpdate({ target: [friendships.senderId, friendships.receiverId], set: { status: "PENDING", createdAt: new Date(), respondedAt: null } })
    .returning();
  res.status(201).json({ status: "outgoing", requestId: row.id });
});

async function incomingRequest(me: string, id: string) {
  const row = await db.query.friendships.findFirst({ where: and(eq(friendships.id, id), eq(friendships.receiverId, me), eq(friendships.status, "PENDING")) });
  if (!row) throw notFound("Friend request not found.");
  return row;
}

socialRouter.post("/friends/requests/:id/accept", async (req, res) => {
  const me = currentUser(req);
  const row = await incomingRequest(me.id, String(req.params.id));
  await db.update(friendships).set({ status: "ACCEPTED", respondedAt: new Date() }).where(eq(friendships.id, row.id));
  res.json({ status: "friends" });
});

socialRouter.post("/friends/requests/:id/decline", async (req, res) => {
  const me = currentUser(req);
  const row = await incomingRequest(me.id, String(req.params.id));
  await db.update(friendships).set({ status: "REJECTED", respondedAt: new Date() }).where(eq(friendships.id, row.id));
  res.json({ status: "none" });
});

/** Cancel a request you sent, or remove a friend. */
socialRouter.delete("/friends/:id", async (req, res) => {
  const me = currentUser(req);
  const deleted = await db.delete(friendships)
    .where(and(eq(friendships.id, String(req.params.id)), or(eq(friendships.senderId, me.id), and(eq(friendships.receiverId, me.id), eq(friendships.status, "ACCEPTED")))))
    .returning({ id: friendships.id });
  if (!deleted.length) throw notFound("Not found.");
  res.status(204).end();
});

/** What your friends solved over the last two weeks. */
socialRouter.get("/friends/activity", async (req, res) => {
  const me = currentUser(req);
  const ids = await friendIds(me.id);
  if (!ids.length) return void res.json({ items: [] });
  const rows = await db
    .select({ id: userProblems.id, solvedAt: userProblems.solvedAt, slug: problems.slug, title: problems.title, frontendId: problems.frontendId, difficulty: problems.difficulty, url: problems.url, user: { id: users.id, username: users.username, displayName: users.displayName, avatarUrl: users.avatarUrl } })
    .from(userProblems).innerJoin(problems, eq(problems.id, userProblems.problemId)).innerJoin(users, eq(users.id, userProblems.userId))
    .where(and(inArray(userProblems.userId, ids), eq(users.shareActivity, true), gte(userProblems.solvedAt, new Date(Date.now() - 14 * 864e5))))
    .orderBy(desc(userProblems.solvedAt)).limit(40);
  // Mark the ones you've solved too.
  const mine = new Set((await db.select({ slug: problems.slug }).from(userProblems).innerJoin(problems, eq(problems.id, userProblems.problemId))
    .where(and(eq(userProblems.userId, me.id), inArray(problems.slug, [...new Set(rows.map((r) => r.slug))].concat("__none__"))))).map((r) => r.slug));
  res.json({ items: rows.map((r) => ({ ...r, youSolved: mine.has(r.slug) })) });
});

// ---- Leaderboard ----

const boardQuery = z.object({
  scope: z.enum(["global", "friends"]).default("friends"),
  period: z.enum(["week", "all"]).default("week"),
});

socialRouter.get("/leaderboard", async (req, res) => {
  const me = currentUser(req);
  const { scope, period } = boardQuery.parse(req.query);
  let members: User[];
  if (scope === "friends") {
    const ids = [me.id, ...(await friendIds(me.id))];
    members = await db.select().from(users).where(inArray(users.id, ids));
  } else {
    // Global: verified LeetCode accounts with public profiles (cap keeps this cheap at small scale).
    members = await db.select().from(users).where(and(eq(users.leetcodeVerified, true), eq(users.profilePublic, true), eq(users.isDemo, false))).limit(2000);
  }
  const summaries = await getSummaries(members.map((m) => m.id));
  const metric = (id: string) => (period === "week" ? summaries.get(id)!.thisWeek : summaries.get(id)!.totalSolved);
  const ranked = members
    .map((m) => ({ user: userCard(m), solved: metric(m.id), streak: summaries.get(m.id)!.currentStreak, isMe: m.id === me.id }))
    .sort((a, b) => b.solved - a.solved || b.streak - a.streak || a.user.username.localeCompare(b.user.username));
  // Ties share a rank.
  let rank = 0;
  let prev: number | null = null;
  const rows = ranked.map((r, i) => {
    if (r.solved !== prev) rank = i + 1;
    prev = r.solved;
    return { rank, ...r };
  });
  const top = rows.slice(0, 50);
  const meRow = rows.find((r) => r.isMe);
  res.json({
    scope,
    period,
    weekStart: startOfWeek(dayKey(new Date())),
    rows: top,
    me: meRow && !top.includes(meRow) ? meRow : null,
    eligible: scope === "friends" || (me.leetcodeVerified && me.profilePublic),
    total: rows.length,
  });
});

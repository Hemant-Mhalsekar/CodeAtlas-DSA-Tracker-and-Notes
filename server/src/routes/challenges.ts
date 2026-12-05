import { Router } from "express";
import { and, count, eq, gt, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/index.js";
import { challengeMembers, challenges, goalKindEnum, users } from "../db/schema.js";
import { TOPIC_BY_ID } from "../data/topics.js";
import { badRequest, HttpError, notFound } from "../lib/http.js";
import { currentUser, requireAuth } from "../middleware/requireAuth.js";
import { kindLabel, loadChallenges } from "../services/challenges.js";
import { friendIds } from "./social.js";

export const challengesRouter = Router();
challengesRouter.use(requireAuth);

const MAX_MEMBERS = 10;
const MAX_OPEN_CREATED = 5;
const DAY = 864e5;

challengesRouter.get("/", async (req, res) => {
  const user = currentUser(req);
  const all = await loadChallenges(user.id);
  const byEnd = (a: { endsAt: Date }, b: { endsAt: Date }) => a.endsAt.getTime() - b.endsAt.getTime();
  res.json({
    invites: all.filter((c) => c.myStatus === "INVITED" && c.status !== "finished").sort(byEnd),
    active: all.filter((c) => c.myStatus === "JOINED" && c.status !== "finished").sort(byEnd),
    finished: all.filter((c) => c.myStatus === "JOINED" && c.status === "finished").sort((a, b) => byEnd(b, a)).slice(0, 12),
  });
});

challengesRouter.get("/:id", async (req, res) => {
  const [c] = await loadChallenges(currentUser(req).id, String(req.params.id));
  if (!c) throw notFound("Challenge not found.");
  res.json(c);
});

/** Usernames → user ids, all of which must be the creator's friends. */
async function friendsByUsername(me: string, usernames: string[]) {
  if (!usernames.length) return [];
  const lower = [...new Set(usernames.map((u) => u.trim().toLowerCase()))];
  const found = await db.select({ id: users.id, username: users.username }).from(users).where(inArray(sql`lower(${users.username})`, lower));
  const friends = new Set(await friendIds(me));
  const bad = lower.filter((u) => !found.some((f) => f.username.toLowerCase() === u && friends.has(f.id)));
  if (bad.length) throw badRequest(`You can only invite friends: ${bad.join(", ")}`, "not_friends");
  return found.map((f) => f.id);
}

challengesRouter.post("/", async (req, res) => {
  const user = currentUser(req);
  const input = z.object({
    title: z.string().trim().max(80).optional(),
    kind: z.enum(goalKindEnum.enumValues),
    topicId: z.string().optional(),
    target: z.number().int().min(1).max(200),
    startsAt: z.coerce.date(),
    days: z.number().int().min(1).max(31),
    invite: z.array(z.string()).max(MAX_MEMBERS - 1).default([]),
  }).parse(req.body);
  if (input.kind === "TOPIC" && !TOPIC_BY_ID.has(input.topicId ?? "")) throw badRequest("Pick a topic.", "topic_required");
  const now = Date.now();
  // A challenge may start up to a week back (e.g. "this week"), as long as it hasn't already ended.
  if (input.startsAt.getTime() < now - 7 * DAY || input.startsAt.getTime() > now + 30 * DAY) throw badRequest("Pick a start date between a week ago and 30 days from now.", "bad_start");
  if (input.startsAt.getTime() + input.days * DAY <= now) throw badRequest("That challenge would already be over.", "bad_start");
  const [{ open }] = await db.select({ open: count() }).from(challenges).where(and(eq(challenges.creatorId, user.id), gt(challenges.endsAt, new Date())));
  if (open >= MAX_OPEN_CREATED) throw badRequest(`You can run ${MAX_OPEN_CREATED} challenges at a time.`, "too_many");
  const invitees = (await friendsByUsername(user.id, input.invite)).filter((id) => id !== user.id);
  const topicId = input.kind === "TOPIC" ? input.topicId! : "";
  const title = input.title || `${input.target} ${kindLabel(input.kind, topicId, input.target)} in ${input.days} day${input.days > 1 ? "s" : ""}`;

  const id = await db.transaction(async (tx) => {
    const [c] = await tx.insert(challenges).values({ creatorId: user.id, title, kind: input.kind, topicId, target: input.target, startsAt: input.startsAt, endsAt: new Date(input.startsAt.getTime() + input.days * DAY) }).returning();
    await tx.insert(challengeMembers).values([
      { challengeId: c.id, userId: user.id, status: "JOINED", respondedAt: new Date() },
      ...invitees.map((u) => ({ challengeId: c.id, userId: u })),
    ]);
    return c.id;
  });
  const [c] = await loadChallenges(user.id, id);
  res.status(201).json(c);
});

async function getOwn(userId: string, id: string) {
  const c = await db.query.challenges.findFirst({ where: eq(challenges.id, id) });
  const m = c && await db.query.challengeMembers.findFirst({ where: and(eq(challengeMembers.challengeId, id), eq(challengeMembers.userId, userId)) });
  if (!c || !m || m.status === "DECLINED") throw notFound("Challenge not found.");
  return { c, m };
}

challengesRouter.post("/:id/invite", async (req, res) => {
  const user = currentUser(req);
  const { c } = await getOwn(user.id, String(req.params.id));
  if (c.creatorId !== user.id) throw new HttpError(403, "Only the person who started the challenge can invite.", "forbidden");
  if (c.endsAt <= new Date()) throw badRequest("This challenge has ended.", "ended");
  const { usernames } = z.object({ usernames: z.array(z.string()).min(1).max(MAX_MEMBERS) }).parse(req.body);
  const ids = (await friendsByUsername(user.id, usernames)).filter((id) => id !== user.id);
  const existing = await db.select().from(challengeMembers).where(eq(challengeMembers.challengeId, c.id));
  const fresh = ids.filter((id) => !existing.some((e) => e.userId === id && e.status !== "DECLINED"));
  if (existing.filter((e) => e.status !== "DECLINED").length + fresh.length > MAX_MEMBERS) throw badRequest(`A challenge can have up to ${MAX_MEMBERS} people.`, "too_many_members");
  for (const u of fresh) {
    await db.insert(challengeMembers).values({ challengeId: c.id, userId: u })
      .onConflictDoUpdate({ target: [challengeMembers.challengeId, challengeMembers.userId], set: { status: "INVITED", respondedAt: null } });
  }
  const [out] = await loadChallenges(user.id, c.id);
  res.json(out);
});

challengesRouter.post("/:id/respond", async (req, res) => {
  const user = currentUser(req);
  const { accept } = z.object({ accept: z.boolean() }).parse(req.body);
  const { c, m } = await getOwn(user.id, String(req.params.id));
  if (m.status !== "INVITED") throw badRequest("You've already answered this invite.", "answered");
  if (c.endsAt <= new Date()) throw badRequest("This challenge has ended.", "ended");
  await db.update(challengeMembers).set({ status: accept ? "JOINED" : "DECLINED", respondedAt: new Date() }).where(eq(challengeMembers.id, m.id));
  if (!accept) return res.json({ ok: true });
  const [out] = await loadChallenges(user.id, c.id);
  res.json(out);
});

challengesRouter.post("/:id/leave", async (req, res) => {
  const user = currentUser(req);
  const { c, m } = await getOwn(user.id, String(req.params.id));
  if (c.creatorId === user.id) throw badRequest("You started this challenge; cancel it instead.", "creator");
  await db.update(challengeMembers).set({ status: "DECLINED", respondedAt: new Date() }).where(eq(challengeMembers.id, m.id));
  res.json({ ok: true });
});

challengesRouter.delete("/:id", async (req, res) => {
  const user = currentUser(req);
  const { c } = await getOwn(user.id, String(req.params.id));
  if (c.creatorId !== user.id) throw new HttpError(403, "Only the person who started the challenge can cancel it.", "forbidden");
  await db.delete(challenges).where(eq(challenges.id, c.id));
  res.json({ ok: true });
});

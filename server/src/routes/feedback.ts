import { Router } from "express";
import { and, count, desc, eq, gte, isNull, lte, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/index.js";
import { announcements, feedback, FEEDBACK_KINDS } from "../db/schema.js";
import { denyDemo } from "../lib/demo.js";
import { HttpError, notFound } from "../lib/http.js";
import { clientVersion, currentUser, requireAuth } from "../middleware/requireAuth.js";
import { cleanText } from "../services/problems.js";

/** Bug reports, ideas and questions: send one, see your own with their status and replies. */
export const feedbackRouter = Router();

export const FEEDBACK_PER_DAY = 10;

const mine = { id: feedback.id, kind: feedback.kind, title: feedback.title, body: feedback.body, page: feedback.page, platform: feedback.platform, status: feedback.status, reply: feedback.reply, repliedAt: feedback.repliedAt, seenByUser: feedback.seenByUser, createdAt: feedback.createdAt, updatedAt: feedback.updatedAt };

feedbackRouter.get("/", requireAuth, async (req, res) => {
  const user = currentUser(req);
  const items = await db.select(mine).from(feedback).where(eq(feedback.userId, user.id)).orderBy(desc(feedback.createdAt)).limit(100);
  res.json({ items, unread: items.filter((i) => !i.seenByUser).length });
});

feedbackRouter.post("/", requireAuth, async (req, res) => {
  const user = currentUser(req);
  denyDemo(user, "Sending feedback");
  const input = z.object({
    kind: z.enum(FEEDBACK_KINDS),
    title: z.string().transform((t) => cleanText(t, 200)).pipe(z.string().min(3, "Add a short title (at least 3 characters).").max(120, "Keep the title under 120 characters.")),
    body: z.string().trim().min(3, "Add a few words about it.").max(4000, "Keep it under 4,000 characters."),
    page: z.string().trim().max(200).optional(),
  }).parse(req.body ?? {});
  const since = new Date(Date.now() - 24 * 3600_000);
  const [{ n }] = await db.select({ n: count() }).from(feedback).where(and(eq(feedback.userId, user.id), gte(feedback.createdAt, since)));
  if (n >= FEEDBACK_PER_DAY) throw new HttpError(429, `You can send ${FEEDBACK_PER_DAY} reports a day. Thanks for all of them!`, "feedback_limit");
  const client = clientVersion(req.headers["x-codeatlas-client"]);
  const [row] = await db.insert(feedback).values({
    userId: user.id, kind: input.kind, title: input.title, body: input.body, page: input.page ?? null,
    platform: client?.kind ?? (req.extensionTokenId ? "extension" : "web"), appVersion: client?.version ?? null,
  }).returning(mine);
  res.status(201).json(row);
});

/** Marks replies and status changes as read. */
feedbackRouter.post("/seen", requireAuth, async (req, res) => {
  const user = currentUser(req);
  await db.update(feedback).set({ seenByUser: true }).where(and(eq(feedback.userId, user.id), eq(feedback.seenByUser, false)));
  res.status(204).end();
});

feedbackRouter.delete("/:id", requireAuth, async (req, res) => {
  const user = currentUser(req);
  const gone = await db.delete(feedback).where(and(eq(feedback.id, String(req.params.id)), eq(feedback.userId, user.id))).returning({ id: feedback.id });
  if (!gone.length) throw notFound("Not found.");
  res.status(204).end();
});

/** The banner everyone sees, if one is running. Public, so the login page can show it too. */
export const announcementsRouter = Router();
announcementsRouter.get("/current", async (_req, res) => {
  const now = new Date();
  const [a] = await db.select({ id: announcements.id, message: announcements.message, tone: announcements.tone, link: announcements.link, startsAt: announcements.startsAt, endsAt: announcements.endsAt })
    .from(announcements)
    .where(and(lte(announcements.startsAt, now), or(isNull(announcements.endsAt), gte(announcements.endsAt, now))))
    .orderBy(desc(announcements.startsAt)).limit(1);
  res.setHeader("Cache-Control", "public, max-age=60");
  res.json({ announcement: a ?? null });
});

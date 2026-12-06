/**
 * Shared notes. A note can be PRIVATE (default), shared with FRIENDS, or PUBLIC (anyone with the link).
 * Links look like /n/<token>; the token stays the same if the note is made private and shared again.
 */
import { Router } from "express";
import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import { problems, userProblems, users } from "../db/schema.js";
import { HttpError, notFound } from "../lib/http.js";
import { currentUser, optionalAuth, requireAuth } from "../middleware/requireAuth.js";
import { friendIds, userCard } from "./social.js";

export const sharedRouter = Router();

/** A note worth showing: something in the structured note or the quick notes. */
export const hasContent = sql`(${userProblems.note} <> '{}'::jsonb or coalesce(${userProblems.notes}, '') <> '')`;

const sharedSelection = {
  id: userProblems.id,
  token: userProblems.shareToken,
  mode: userProblems.shareMode,
  userId: userProblems.userId,
  note: userProblems.note,
  notes: userProblems.notes,
  patterns: userProblems.patterns,
  mistakes: userProblems.mistakes,
  solvedAt: userProblems.solvedAt,
  updatedAt: userProblems.updatedAt,
  sharedAt: userProblems.sharedAt,
  problem: { id: problems.id, slug: problems.slug, frontendId: problems.frontendId, title: problems.title, difficulty: problems.difficulty, tags: problems.tags, url: problems.url, source: problems.source },
};

sharedRouter.get("/:token", optionalAuth, async (req, res) => {
  const [row] = await db.select(sharedSelection).from(userProblems).innerJoin(problems, eq(problems.id, userProblems.problemId))
    .where(eq(userProblems.shareToken, String(req.params.token)));
  if (!row || row.mode === "PRIVATE") throw notFound("This note isn't shared (or the link is wrong).");
  const author = (await db.query.users.findFirst({ where: eq(users.id, row.userId) }))!;
  const me = req.user;
  const isOwner = me?.id === author.id;
  if (row.mode === "FRIENDS" && !isOwner) {
    if (!me) throw new HttpError(401, `Log in to read ${author.displayName ?? author.username}'s note. It's shared with friends only.`, "login_required");
    if (!(await friendIds(me.id)).includes(author.id)) throw new HttpError(403, `Only ${author.displayName ?? author.username}'s friends can read this note.`, "friends_only");
  }
  // Viewers who have the same problem get a link to their own notes.
  const mine = me && !isOwner
    ? await db.query.userProblems.findFirst({ where: and(eq(userProblems.userId, me.id), eq(userProblems.problemId, row.problem.id)), columns: { id: true } })
    : null;
  const { userId: _u, id, ...rest } = row;
  res.json({ ...rest, author: userCard(author), isOwner, myProblemId: isOwner ? id : mine?.id ?? null });
});

/** Friends' shared notes on the same problem as one of mine. */
sharedRouter.get("/for/:userProblemId", requireAuth, async (req, res) => {
  const me = currentUser(req);
  const own = await db.query.userProblems.findFirst({ where: and(eq(userProblems.id, String(req.params.userProblemId)), eq(userProblems.userId, me.id)) });
  if (!own) throw notFound("Problem not found in your list.");
  const friends = await friendIds(me.id);
  if (!friends.length) return res.json({ notes: [] });
  const rows = await db.select({ token: userProblems.shareToken, note: userProblems.note, notes: userProblems.notes, updatedAt: userProblems.updatedAt, user: users })
    .from(userProblems).innerJoin(users, eq(users.id, userProblems.userId))
    .where(and(eq(userProblems.problemId, own.problemId), inArray(userProblems.userId, friends), ne(userProblems.shareMode, "PRIVATE"), hasContent))
    .orderBy(desc(userProblems.updatedAt)).limit(10);
  res.json({
    notes: rows.map((r) => ({
      token: r.token, updatedAt: r.updatedAt, author: userCard(r.user),
      excerpt: (r.note.approach || r.note.insights || r.notes || r.note.pitfalls || "").replace(/^\s*(?:[-*+]|\d+\.)\s+/gm, "").replace(/[#*`>_~]/g, "").replace(/\s+/g, " ").trim().slice(0, 180),
      complexity: [r.note.timeComplexity, r.note.spaceComplexity].filter(Boolean).join(" · ") || null,
    })),
  });
});

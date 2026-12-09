import express, { Router } from "express";
import { and, asc, count, eq, sum } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/index.js";
import { userProblems, voiceNotes } from "../db/schema.js";
import { denyDemo } from "../lib/demo.js";
import { badRequest, notFound } from "../lib/http.js";
import { currentUser, requireAuth } from "../middleware/requireAuth.js";

/** Voice notes on a problem, recorded in the phone app. */
export const voiceRouter = Router();
voiceRouter.use(requireAuth);

export const VOICE_LIMITS = { maxBytes: 3 * 1024 * 1024, maxMs: 5 * 60_000, perProblem: 10, perUserBytes: 100 * 1024 * 1024 };
const AUDIO_TYPES = ["audio/mp4", "audio/m4a", "audio/x-m4a", "audio/aac", "audio/mpeg", "audio/ogg", "audio/webm", "audio/wav"];

const meta = { id: voiceNotes.id, durationMs: voiceNotes.durationMs, mimeType: voiceNotes.mimeType, size: voiceNotes.size, createdAt: voiceNotes.createdAt };

async function ownProblem(userId: string, id: string) {
  const row = await db.query.userProblems.findFirst({ where: and(eq(userProblems.id, id), eq(userProblems.userId, userId)) });
  if (!row) throw notFound("Problem not found in your list.");
  return row;
}

voiceRouter.get("/", async (req, res) => {
  const user = currentUser(req);
  const { problem } = z.object({ problem: z.string().min(1) }).parse(req.query);
  await ownProblem(user.id, problem);
  const items = await db.select(meta).from(voiceNotes)
    .where(and(eq(voiceNotes.userId, user.id), eq(voiceNotes.userProblemId, problem))).orderBy(asc(voiceNotes.createdAt));
  res.json({ items });
});

/** Upload: the raw audio is the body; `problem` and `durationMs` go in the query string. */
voiceRouter.post("/", express.raw({ type: () => true, limit: VOICE_LIMITS.maxBytes }), async (req, res) => {
  const user = currentUser(req);
  denyDemo(user, "Voice notes");
  const { problem, durationMs } = z.object({
    problem: z.string().min(1),
    durationMs: z.coerce.number().int().min(300).max(VOICE_LIMITS.maxMs),
  }).parse(req.query);
  const mimeType = String(req.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
  if (!AUDIO_TYPES.includes(mimeType)) throw badRequest("That isn't a supported audio file.", "bad_audio_type");
  const data = req.body;
  if (!Buffer.isBuffer(data) || data.length < 100) throw badRequest("The recording is empty.", "empty_audio");
  await ownProblem(user.id, problem);

  const [[{ onProblem }], [{ used }]] = await Promise.all([
    db.select({ onProblem: count() }).from(voiceNotes).where(and(eq(voiceNotes.userId, user.id), eq(voiceNotes.userProblemId, problem))),
    db.select({ used: sum(voiceNotes.size) }).from(voiceNotes).where(eq(voiceNotes.userId, user.id)),
  ]);
  if (onProblem >= VOICE_LIMITS.perProblem) throw badRequest(`You can keep up to ${VOICE_LIMITS.perProblem} voice notes on a problem.`, "too_many_voice_notes");
  if (Number(used ?? 0) + data.length > VOICE_LIMITS.perUserBytes) throw badRequest("You've used all your voice note space. Delete some old ones first.", "voice_storage_full");

  const [row] = await db.insert(voiceNotes)
    .values({ userId: user.id, userProblemId: problem, durationMs, mimeType, size: data.length, data })
    .returning(meta);
  res.status(201).json(row);
});

voiceRouter.get("/:id/audio", async (req, res) => {
  const user = currentUser(req);
  const row = await db.query.voiceNotes.findFirst({ where: and(eq(voiceNotes.id, String(req.params.id)), eq(voiceNotes.userId, user.id)) });
  if (!row) throw notFound("Voice note not found.");
  res.setHeader("Content-Type", row.mimeType);
  res.setHeader("Content-Length", String(row.data.length));
  res.setHeader("Cache-Control", "private, max-age=31536000, immutable");
  res.end(row.data);
});

voiceRouter.delete("/:id", async (req, res) => {
  const user = currentUser(req);
  const deleted = await db.delete(voiceNotes).where(and(eq(voiceNotes.id, String(req.params.id)), eq(voiceNotes.userId, user.id))).returning({ id: voiceNotes.id });
  if (!deleted.length) throw notFound("Voice note not found.");
  res.status(204).end();
});

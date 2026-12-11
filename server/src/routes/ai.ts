import { Router } from "express";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/index.js";
import { problems, userProblems } from "../db/schema.js";
import { denyDemo } from "../lib/demo.js";
import { badRequest } from "../lib/http.js";
import { currentUser, requireAuth } from "../middleware/requireAuth.js";
import { ask, describeProblem, hashOf, hintPrompt, mistakesPrompt, notesFromSpeech, patternPrompt, reviewPrompt, usage } from "../services/ai.js";
import { loadOwned } from "./problems.js";

/** AI helpers: hints, note review, "why this pattern" and the mistake coach. */
export const aiRouter = Router();
aiRouter.use(requireAuth);

const refresh = z.object({ refresh: z.boolean().optional() });

aiRouter.get("/status", async (req, res) => {
  res.json(await usage(currentUser(req).id));
});

aiRouter.post("/problems/:id/hint", async (req, res) => {
  const user = currentUser(req);
  denyDemo(user, "AI helpers");
  const { level, refresh: again } = refresh.extend({ level: z.union([z.literal(1), z.literal(2), z.literal(3)]) }).parse(req.body);
  const p = await loadOwned(user.id, String(req.params.id));
  res.json(await ask(user.id, "hint", `${p.id}:${level}`, hintPrompt(p, level), {
    refresh: again,
    maxTokens: level === 3 ? 600 : 300,
    sharedKey: `${p.problem.id}:${level}`,
  }));
});

aiRouter.post("/problems/:id/pattern", async (req, res) => {
  const user = currentUser(req);
  denyDemo(user, "AI helpers");
  const { refresh: again } = refresh.parse(req.body ?? {});
  const p = await loadOwned(user.id, String(req.params.id));
  res.json(await ask(user.id, "pattern", p.id, patternPrompt(p), { refresh: again, sharedKey: p.problem.id }));
});

aiRouter.post("/problems/:id/review", async (req, res) => {
  const user = currentUser(req);
  denyDemo(user, "AI helpers");
  const { refresh: again } = refresh.parse(req.body ?? {});
  const p = await loadOwned(user.id, String(req.params.id));
  const hasNotes = Object.values(p.note ?? {}).some((v) => typeof v === "string" && v.trim()) || Boolean(p.notes?.trim());
  if (!hasNotes) throw badRequest("Write some notes first (an approach, complexity or code), then ask for a review.", "no_notes");
  // A new review after the notes change; the same notes give the saved review back.
  const key = `${p.id}:${hashOf([p.note, p.notes, p.mistakes])}`;
  res.json(await ask(user.id, "review", key, reviewPrompt(p), { refresh: again, maxTokens: 600 }));
});

/** Turns what the user said about a problem (speech-to-text) into note fields to review and save. */
aiRouter.post("/problems/:id/voice-notes", async (req, res) => {
  const user = currentUser(req);
  denyDemo(user, "AI helpers");
  const { transcript } = z.object({ transcript: z.string().trim().min(15, "Say a little more first.").max(8000) }).parse(req.body ?? {});
  const p = await loadOwned(user.id, String(req.params.id));
  res.json(await notesFromSpeech(user.id, describeProblem(p), transcript));
});

aiRouter.post("/mistakes", async (req, res) => {
  const user = currentUser(req);
  denyDemo(user, "AI helpers");
  const { refresh: again } = refresh.parse(req.body ?? {});
  const rows = await db
    .select({ title: problems.title, mistakes: userProblems.mistakes, pitfalls: sql<string | null>`${userProblems.note}->>'pitfalls'` })
    .from(userProblems).innerJoin(problems, eq(problems.id, userProblems.problemId))
    .where(and(eq(userProblems.userId, user.id)));
  const counts = new Map<string, number>();
  for (const r of rows) for (const m of r.mistakes) counts.set(m, (counts.get(m) ?? 0) + 1);
  const pitfalls = rows.filter((r) => r.pitfalls?.trim()).slice(0, 15).map((r) => ({ title: r.title, text: r.pitfalls! }));
  if (!counts.size && !pitfalls.length) {
    throw badRequest("Tag the mistakes you make on a few problems (or write pitfalls in your notes) first.", "no_mistakes");
  }
  const sorted = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 12);
  const key = hashOf([sorted, pitfalls.map((p) => p.title)]);
  res.json(await ask(user.id, "mistakes", key, mistakesPrompt(sorted, pitfalls, rows.length), { refresh: again, maxTokens: 600 }));
});

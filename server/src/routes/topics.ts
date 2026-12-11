import { Router } from "express";
import { z } from "zod";
import { TOPIC_BY_ID } from "../data/topics.js";
import { denyDemo } from "../lib/demo.js";
import { notFound } from "../lib/http.js";
import { currentUser, requireAuth } from "../middleware/requireAuth.js";
import { addDay, clientToday } from "../services/planning.js";
import { getTrack, getWeekly, joinWeekly, leaveTrack, listTracks, startTrack } from "../services/topics.js";
import { syncAchievements } from "../services/achievements.js";

/** Solo topic tracks and the weekly topic challenge. */
export const topicsRouter = Router();

topicsRouter.get("/tracks", requireAuth, async (req, res) => {
  res.json({ tracks: await listTracks(currentUser(req).id, clientToday(req.query.today)) });
});

topicsRouter.get("/tracks/:id", requireAuth, async (req, res) => {
  const track = await getTrack(currentUser(req).id, String(req.params.id), clientToday(req.query.today));
  if (!track) throw notFound("No such topic.");
  res.json(track);
});

/** Starts a track (or changes its deadline): no deadline, or 7 / 14 / 30 days from today. */
topicsRouter.post("/tracks/:id", requireAuth, async (req, res) => {
  const user = currentUser(req);
  const id = String(req.params.id);
  if (!TOPIC_BY_ID.has(id)) throw notFound("No such topic.");
  const { days, today } = z.object({ days: z.union([z.literal(7), z.literal(14), z.literal(30)]).nullable().default(null), today: z.string().optional() }).parse(req.body ?? {});
  await startTrack(user.id, id, days ? addDay(clientToday(today), days) : null);
  res.json(await getTrack(user.id, id, clientToday(today)));
});

topicsRouter.delete("/tracks/:id", requireAuth, async (req, res) => {
  await leaveTrack(currentUser(req).id, String(req.params.id));
  res.status(204).end();
});

topicsRouter.get("/weekly-challenge", requireAuth, async (req, res) => {
  const user = currentUser(req);
  const weekly = await getWeekly(user.id);
  // Finishing the week can earn a badge: check now rather than waiting for the next sync.
  if (weekly.joined && weekly.myCount >= weekly.target) await syncAchievements(user.id).catch(() => undefined);
  res.json(weekly);
});

topicsRouter.post("/weekly-challenge", requireAuth, async (req, res) => {
  const user = currentUser(req);
  const { join } = z.object({ join: z.boolean() }).parse(req.body ?? {});
  if (join) denyDemo(user, "The weekly challenge");
  await joinWeekly(user.id, join);
  res.json(await getWeekly(user.id));
});

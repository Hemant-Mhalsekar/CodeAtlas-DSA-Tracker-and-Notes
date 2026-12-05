import { Router } from "express";
import { z } from "zod";
import { currentUser, requireAuth } from "../middleware/requireAuth.js";
import { getContests } from "../services/contests.js";
import { getWeeklyReport } from "../services/report.js";
import { friendIds } from "./social.js";

export const insightsRouter = Router();
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

insightsRouter.get("/contests", requireAuth, async (req, res) => {
  const user = currentUser(req);
  res.json(await getContests(user.id, await friendIds(user.id)));
});

/** ?start=<local Monday YYYY-MM-DD>&startAt=<that Monday's local midnight, ISO>&today=<local YYYY-MM-DD> */
insightsRouter.get("/report/weekly", requireAuth, async (req, res) => {
  const user = currentUser(req);
  const { start, startAt, today } = z.object({ start: day, startAt: z.coerce.date(), today: day }).parse(req.query);
  res.json(await getWeeklyReport(user.id, start, startAt, today, await friendIds(user.id)));
});

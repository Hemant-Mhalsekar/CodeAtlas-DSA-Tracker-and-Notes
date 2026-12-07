import { Router } from "express";
import { currentUser, requireAuth } from "../middleware/requireAuth.js";
import { addDailyToPlan, dailyFor } from "../services/daily.js";
import { clientToday } from "../services/planning.js";

export const dailyRouter = Router();
dailyRouter.use(requireAuth);

/** LeetCode's daily question with this user's state; `daily` is null if LeetCode can't be reached. */
dailyRouter.get("/", async (req, res) => {
  res.json({ daily: await dailyFor(currentUser(req).id, clientToday(req.query.today)) });
});

dailyRouter.post("/plan", async (req, res) => {
  const user = currentUser(req);
  const today = clientToday(req.body?.today);
  await addDailyToPlan(user.id, today);
  res.status(201).json({ daily: await dailyFor(user.id, today) });
});

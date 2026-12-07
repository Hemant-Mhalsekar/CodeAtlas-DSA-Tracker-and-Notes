import { Router } from "express";
import { currentUser, requireAuth } from "../middleware/requireAuth.js";
import { markSeen, syncAchievements } from "../services/achievements.js";

export const achievementsRouter = Router();
achievementsRouter.use(requireAuth);

/** Every achievement with progress; newly earned ones come back with seen: false. */
achievementsRouter.get("/", async (req, res) => {
  const list = await syncAchievements(currentUser(req).id);
  res.json({ achievements: list, earned: list.filter((a) => a.earned).length, total: list.length });
});

/** The app has shown the celebration for everything earned so far. */
achievementsRouter.post("/seen", async (req, res) => {
  await markSeen(currentUser(req).id);
  res.status(204).end();
});

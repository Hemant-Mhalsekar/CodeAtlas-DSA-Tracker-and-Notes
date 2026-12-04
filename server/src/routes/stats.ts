import { Router } from "express";
import { currentUser, requireAuth } from "../middleware/requireAuth.js";
import { getDashboard } from "../services/stats.js";

export const statsRouter = Router();
statsRouter.use(requireAuth);

/** Everything the dashboard needs in one request. */
statsRouter.get("/dashboard", async (req, res) => {
  res.json(await getDashboard(currentUser(req).id));
});

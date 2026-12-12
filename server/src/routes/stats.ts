import { Router } from "express";
import { currentUser, requireAuth } from "../middleware/requireAuth.js";
import { getDashboard } from "../services/stats.js";
import { clientToday, getPlan } from "../services/planning.js";

export const statsRouter = Router();
statsRouter.use(requireAuth);

/** Everything the dashboard needs in one request. */
statsRouter.get("/dashboard", async (req, res) => {
  res.json(await getDashboard(currentUser(req).id));
});

/**
 * Just what the phone's home-screen widget shows. The widget fetches this on its own every
 * half hour or so (Android decides exactly when), so it stays current without opening the app.
 */
statsRouter.get("/widget", async (req, res) => {
  const user = currentUser(req);
  const today = clientToday(req.query.today);
  const [dash, plan] = await Promise.all([getDashboard(user.id), getPlan(user.id, today, today)]);
  const todays = plan.filter((p) => p.date === today);
  const next = todays.find((p) => !p.done);
  res.setHeader("Cache-Control", "no-store");
  res.json({
    due: dash.revision.dueCount,
    streak: dash.streaks.current,
    planDone: todays.filter((p) => p.done).length,
    planTotal: todays.length,
    next: next?.title ?? null,
  });
});

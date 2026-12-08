import { companiesForProblem } from "../services/companies.js";
import { Router } from "express";
import { currentUser, requireAuth } from "../middleware/requireAuth.js";
import { notFound } from "../lib/http.js";
import { getDiscover, getProblemLearning, getSheet, getSheets, getSkillMap } from "../services/learn.js";
import { friendIds } from "./social.js";
import { loadOwned } from "./problems.js";

export const learnRouter = Router();
learnRouter.use(requireAuth);

learnRouter.get("/skills", async (req, res) => {
  res.json(await getSkillMap(currentUser(req).id));
});

learnRouter.get("/sheets", async (req, res) => {
  res.json({ sheets: await getSheets(currentUser(req).id) });
});

learnRouter.get("/sheets/:id", async (req, res) => {
  const sheet = await getSheet(currentUser(req).id, String(req.params.id));
  if (!sheet) throw notFound("Sheet not found.");
  res.json(sheet);
});

learnRouter.get("/discover", async (req, res) => {
  const me = currentUser(req);
  res.json(await getDiscover(me.id, await friendIds(me.id)));
});

/** Learning links for one of your problems (the "Learn" panel on the problem page). */
learnRouter.get("/problems/:id", async (req, res) => {
  const p = await loadOwned(currentUser(req).id, String(req.params.id));
  res.json({ ...getProblemLearning(p.problem.slug, p.problem.tags, p.patterns), companies: p.problem.source === "LEETCODE" ? companiesForProblem(p.problem.slug) : [] });
});

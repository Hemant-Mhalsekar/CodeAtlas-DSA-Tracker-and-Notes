import { Router } from "express";
import { z } from "zod";
import { difficultyEnum } from "../db/schema.js";
import { currentUser, requireAuth } from "../middleware/requireAuth.js";
import { companyDetail, listCompanies, planCompany } from "../services/companies.js";
import { clientToday, isDay } from "../services/planning.js";

export const companiesRouter = Router();
companiesRouter.use(requireAuth);

companiesRouter.get("/", async (req, res) => {
  res.json(await listCompanies(currentUser(req).id));
});

companiesRouter.get("/:id", async (req, res) => {
  res.json(await companyDetail(currentUser(req).id, String(req.params.id), clientToday(req.query.today)));
});

companiesRouter.post("/:id/plan", async (req, res) => {
  const input = z.object({
    start: z.string().refine(isDay, "Invalid date"),
    days: z.number().int().min(1).max(60),
    perDay: z.number().int().min(1).max(5),
    difficulty: z.enum(difficultyEnum.enumValues).optional(),
  }).parse(req.body);
  res.status(201).json(await planCompany(currentUser(req).id, String(req.params.id), input));
});

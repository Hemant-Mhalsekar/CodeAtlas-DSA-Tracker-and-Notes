import { Router } from "express";
import rateLimit from "express-rate-limit";
import { env } from "../env.js";
import { zip } from "../lib/zip.js";
import { currentUser, requireAuth } from "../middleware/requireAuth.js";
import { fullExport, hasNotes, noteFileName, noteMarkdown, notesIndex, problemRows, problemsCsv } from "../services/export.js";

export const exportRouter = Router();
exportRouter.use(requireAuth);
exportRouter.use(rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skip: () => env.NODE_ENV === "test",
  keyGenerator: (req) => `user:${req.user?.id ?? "anon"}`,
  message: { error: "That's a lot of exports. Try again in an hour.", code: "rate_limited" },
}));

const stamp = () => new Date().toISOString().slice(0, 10);
const attach = (res: import("express").Response, name: string, type: string) => {
  res.setHeader("Content-Type", type);
  res.setHeader("Content-Disposition", `attachment; filename="${name}"`);
  res.setHeader("Cache-Control", "no-store");
};

exportRouter.get("/problems.csv", async (req, res) => {
  const user = currentUser(req);
  attach(res, `codeatlas-problems-${stamp()}.csv`, "text/csv; charset=utf-8");
  res.send(problemsCsv(await problemRows(user.id)));
});

/** One Markdown file per problem with notes (works in Obsidian, Notion, VS Code), plus an index. */
exportRouter.get("/notes.zip", async (req, res) => {
  const user = currentUser(req);
  const rows = (await problemRows(user.id)).filter(hasNotes);
  const used = new Set<string>(["README.md"]);
  const names = new Map(rows.map((r) => [r, noteFileName(r, used)] as const));
  const folder = `codeatlas-notes-${stamp()}`;
  const files = [
    { name: `${folder}/README.md`, data: notesIndex(rows, names, user.username) },
    ...rows.map((r) => ({ name: `${folder}/${names.get(r)}`, data: noteMarkdown(r) })),
  ];
  attach(res, `${folder}.zip`, "application/zip");
  res.send(zip(files));
});

exportRouter.get("/data.json", async (req, res) => {
  const user = currentUser(req);
  attach(res, `codeatlas-data-${stamp()}.json`, "application/json; charset=utf-8");
  res.send(JSON.stringify(await fullExport(user.id), null, 2));
});

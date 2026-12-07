/** Everything a user can download about themselves: notes as Markdown, problems as CSV, all data as JSON. */
import { asc, desc, eq } from "drizzle-orm";
import { db } from "../db/index.js";
import {
  focusSessions, goals, mockInterviews, planItems, problems, reviews, userAchievements, userProblems, users, type StructuredNote,
} from "../db/schema.js";

export async function problemRows(userId: string) {
  return db
    .select({
      id: userProblems.id, solvedAt: userProblems.solvedAt, status: userProblems.status, favorite: userProblems.favorite, notes: userProblems.notes,
      note: userProblems.note, patterns: userProblems.patterns, mistakes: userProblems.mistakes, reviewCount: userProblems.reviewCount,
      lastReviewedAt: userProblems.lastReviewedAt, nextReviewAt: userProblems.nextReviewAt, shareMode: userProblems.shareMode, updatedAt: userProblems.updatedAt,
      slug: problems.slug, title: problems.title, frontendId: problems.frontendId, difficulty: problems.difficulty, tags: problems.tags, source: problems.source, url: problems.url,
    })
    .from(userProblems).innerJoin(problems, eq(problems.id, userProblems.problemId))
    .where(eq(userProblems.userId, userId))
    .orderBy(desc(userProblems.solvedAt), asc(problems.title));
}
type Row = Awaited<ReturnType<typeof problemRows>>[number];

const problemUrl = (r: Pick<Row, "source" | "slug" | "url">) => (r.source === "LEETCODE" ? `https://leetcode.com/problems/${r.slug}/` : r.url ?? "");
const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : "");

// ---- CSV ----

const csvCell = (v: unknown) => {
  let s = v === null || v === undefined ? "" : String(v);
  // Stop spreadsheet apps treating a cell as a formula.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function problemsCsv(rows: Row[]): string {
  const head = ["Number", "Title", "Difficulty", "Source", "URL", "Status", "Solved", "Favorite", "Patterns", "Mistakes", "Topics", "Revisions", "Next revision", "Has notes"];
  const lines = rows.map((r) => [
    r.frontendId ?? "", r.title, r.difficulty, r.source, problemUrl(r), r.status, day(r.solvedAt), r.favorite ? "yes" : "", r.patterns.join("; "),
    r.mistakes.join("; "), r.tags.join("; "), r.reviewCount, day(r.nextReviewAt), r.notes?.trim() || Object.keys(r.note).length ? "yes" : "",
  ].map(csvCell).join(","));
  // BOM so Excel opens it as UTF-8.
  return "﻿" + [head.join(","), ...lines].join("\r\n") + "\r\n";
}

// ---- Markdown ----

const yaml = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
const STATUS: Record<string, string> = { SOLVED: "Solved", NEED_REVISION: "Needs revision", HARD_CONCEPT: "Hard concept" };

export function noteMarkdown(r: Row): string {
  const n: StructuredNote = r.note ?? {};
  const fm = [
    "---",
    `title: ${yaml(r.frontendId ? `${r.frontendId}. ${r.title}` : r.title)}`,
    problemUrl(r) && `url: ${problemUrl(r)}`,
    `difficulty: ${r.difficulty.toLowerCase()}`,
    `status: ${yaml(STATUS[r.status] ?? r.status)}`,
    r.solvedAt && `solved: ${day(r.solvedAt)}`,
    r.patterns.length && `patterns: [${r.patterns.map(yaml).join(", ")}]`,
    r.tags.length && `tags: [${r.tags.map(yaml).join(", ")}]`,
    r.reviewCount && `revisions: ${r.reviewCount}`,
    "---",
  ].filter(Boolean);
  const out = [...fm, "", `# ${r.frontendId ? `${r.frontendId}. ` : ""}${r.title}`, ""];
  const section = (title: string, body?: string) => body?.trim() && out.push(`## ${title}`, "", body.trim(), "");
  section("Notes", r.notes ?? "");
  section("Approach", n.approach);
  const cx = [n.timeComplexity && `- Time: ${n.timeComplexity}${n.timeNote ? ` (${n.timeNote})` : ""}`, n.spaceComplexity && `- Space: ${n.spaceComplexity}${n.spaceNote ? ` (${n.spaceNote})` : ""}`].filter(Boolean).join("\n");
  section("Complexity", cx);
  section("Insights", n.insights);
  section("Pitfalls", n.pitfalls);
  if (n.code?.trim()) out.push("## Code", "", "```" + (n.codeLanguage ?? "").toLowerCase().replace(/[^a-z0-9+#-]/g, ""), n.code.replace(/```/g, "ʼʼʼ"), "```", "");
  if (r.mistakes.length) section("Mistakes", r.mistakes.map((m) => `- ${m}`).join("\n"));
  return out.join("\n");
}

export const hasNotes = (r: Row) => Boolean(r.notes?.trim()) || Object.values(r.note ?? {}).some((v) => typeof v === "string" && v.trim());

/** File name like "0001-two-sum.md", unique within the export. */
export function noteFileName(r: Row, used: Set<string>): string {
  const base = `${r.frontendId ? r.frontendId.padStart(4, "0") + "-" : ""}${r.slug}`.replace(/[^a-z0-9-]/gi, "-").slice(0, 80) || "note";
  let name = `${base}.md`;
  for (let i = 2; used.has(name); i++) name = `${base}-${i}.md`;
  used.add(name);
  return name;
}

export function notesIndex(rows: Row[], files: Map<Row, string>, username: string): string {
  const lines = [`# CodeAtlas notes for @${username}`, "", `Exported ${day(new Date())}. ${rows.length} problem${rows.length === 1 ? "" : "s"} with notes.`, ""];
  for (const r of rows) lines.push(`- [${r.frontendId ? `${r.frontendId}. ` : ""}${r.title}](${encodeURI(files.get(r)!)}) · ${r.difficulty.toLowerCase()}`);
  return lines.join("\n") + "\n";
}

// ---- Everything ----

export async function fullExport(userId: string) {
  const [u, list, revs, plan, goalRows, focus, mocks, ach] = await Promise.all([
    db.query.users.findFirst({ where: eq(users.id, userId) }),
    problemRows(userId),
    db.select().from(reviews).where(eq(reviews.userId, userId)).orderBy(asc(reviews.reviewedAt)),
    db.select().from(planItems).where(eq(planItems.userId, userId)).orderBy(asc(planItems.date)),
    db.select().from(goals).where(eq(goals.userId, userId)),
    db.select().from(focusSessions).where(eq(focusSessions.userId, userId)).orderBy(asc(focusSessions.startedAt)),
    db.select().from(mockInterviews).where(eq(mockInterviews.userId, userId)).orderBy(asc(mockInterviews.startedAt)),
    db.select().from(userAchievements).where(eq(userAchievements.userId, userId)),
  ]);
  const strip = <T extends Record<string, unknown>>(o: T, keys: string[]) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
  return {
    format: "codeatlas-export",
    version: 1,
    exportedAt: new Date().toISOString(),
    // Secrets and internal fields are left out.
    user: u && strip(u, ["id", "passwordHash", "googleId", "sessionVersion", "verifyToken", "verifyExpiresAt", "lastDigestDate", "lastWeeklyDate", "demoExpiresAt"]),
    problems: list,
    reviews: revs.map((r) => strip(r, ["userId"])),
    plan: plan.map((p) => strip(p, ["userId"])),
    goals: goalRows.map((g) => strip(g, ["userId"])),
    focusSessions: focus.map((f) => strip(f, ["userId"])),
    mockInterviews: mocks.map((m) => strip(m, ["userId"])),
    achievements: ach.map((a) => ({ id: a.achievementId, earnedAt: a.earnedAt })),
  };
}

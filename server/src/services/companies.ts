/**
 * Company interview lists: LeetCode problems reported at each company, most frequent first.
 * Data: github.com/hxu296/leetcode-company-wise-problems-2022 (MIT, May 2022), built by
 * server/scripts/build-companies.py. `frequency` is how often the problem was reported.
 */
import { and, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import { planItems, problems, userProblems } from "../db/schema.js";
import type { Difficulty } from "../db/schema.js";
import data from "../data/companies.json" with { type: "json" };
import { badRequest, notFound } from "../lib/http.js";
import { addDay } from "./planning.js";
import { NEETCODE, leetcodeUrl } from "./learn.js";

interface Raw { source: string; license: string; updated: string; companies: { name: string; problems: [string, number][] }[]; problems: Record<string, [string, Difficulty | null, string | null]> }
const RAW = data as unknown as Raw;
const NC = new Map(NEETCODE.map((p) => [p.slug, p]));

export const companyId = (name: string) => name.toLowerCase().replace(/\(.*?\)/g, "").trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export interface CompanyProblem { slug: string; title: string; difficulty: Difficulty; frontendId: string | null; frequency: number; nc150: boolean }
export const COMPANIES = RAW.companies.map((c) => ({
  id: companyId(c.name),
  name: c.name,
  problems: c.problems.map(([slug, frequency]): CompanyProblem => {
    const [title, difficulty, frontendId] = RAW.problems[slug];
    return { slug, title, difficulty: difficulty ?? "MEDIUM", frontendId, frequency, nc150: Boolean(NC.get(slug)?.nc150) };
  }),
})).sort((a, b) => b.problems.length - a.problems.length || a.name.localeCompare(b.name));
const BY_ID = new Map(COMPANIES.map((c) => [c.id, c]));
export const COMPANY_SOURCE = { url: RAW.source, license: RAW.license, updated: RAW.updated };

/** LeetCode problem number → slug, from the company lists' catalog (about 1,800 problems). */
const BY_NUMBER = new Map(Object.entries(RAW.problems).filter(([, v]) => v[2]).map(([slug, [title, difficulty, n]]) => [n!, { slug, title, difficulty: difficulty ?? undefined }]));
export const catalogProblemByNumber = (n: string) => BY_NUMBER.get(n.replace(/^0+/, "")) ?? null;

/** Companies a problem was reported at, most frequent first. */
const BY_PROBLEM = new Map<string, { id: string; name: string; frequency: number }[]>();
for (const c of COMPANIES) for (const p of c.problems) BY_PROBLEM.set(p.slug, [...(BY_PROBLEM.get(p.slug) ?? []), { id: c.id, name: c.name, frequency: p.frequency }]);
for (const list of BY_PROBLEM.values()) list.sort((a, b) => b.frequency - a.frequency);
/** Title and difficulty for any problem in the company lists. */
export function companyProblem(slug: string): { title: string; difficulty: Difficulty } | null {
  const p = RAW.problems[slug];
  return p ? { title: p[0], difficulty: p[1] ?? "MEDIUM" } : null;
}

export const companiesForProblem = (slug: string, limit = 8) => (BY_PROBLEM.get(slug) ?? []).slice(0, limit).map(({ id, name }) => ({ id, name }));

async function mySolved(userId: string) {
  const rows = await db.select({ id: userProblems.id, slug: problems.slug, status: userProblems.status })
    .from(userProblems).innerJoin(problems, eq(problems.id, userProblems.problemId))
    .where(and(eq(userProblems.userId, userId), eq(problems.source, "LEETCODE")));
  return new Map(rows.map((r) => [r.slug, r]));
}

const count = (list: CompanyProblem[], d: Difficulty) => list.filter((p) => p.difficulty === d).length;

export async function listCompanies(userId: string) {
  const solved = await mySolved(userId);
  return {
    source: COMPANY_SOURCE,
    companies: COMPANIES.map((c) => ({
      id: c.id,
      name: c.name,
      total: c.problems.length,
      solved: c.problems.filter((p) => solved.has(p.slug)).length,
      easy: count(c.problems, "EASY"),
      medium: count(c.problems, "MEDIUM"),
      hard: count(c.problems, "HARD"),
      top: c.problems.slice(0, 3).map((p) => p.title),
    })),
  };
}

export async function companyDetail(userId: string, id: string, today: string) {
  const c = BY_ID.get(id);
  if (!c) throw notFound("No list for that company.");
  const [solved, planned] = await Promise.all([
    mySolved(userId),
    db.select({ slug: planItems.problemSlug, date: planItems.date }).from(planItems)
      .where(and(eq(planItems.userId, userId), gte(planItems.date, today), inArray(planItems.problemSlug, c.problems.map((p) => p.slug)))),
  ]);
  const plannedOn = new Map(planned.map((p) => [p.slug!, p.date]));
  return {
    id: c.id,
    name: c.name,
    source: COMPANY_SOURCE,
    total: c.problems.length,
    solved: c.problems.filter((p) => solved.has(p.slug)).length,
    maxFrequency: c.problems[0]?.frequency ?? 1,
    problems: c.problems.map((p) => {
      const mine = solved.get(p.slug);
      return { ...p, url: leetcodeUrl(p.slug), solved: Boolean(mine), userProblemId: mine?.id ?? null, status: mine?.status ?? null, plannedFor: plannedOn.get(p.slug) ?? null };
    }),
  };
}

/**
 * Puts the company's most frequent unsolved problems on the planner, `perDay` a day from `start`,
 * skipping anything already planned in that window. Returns how many were added.
 */
export async function planCompany(userId: string, id: string, opts: { start: string; days: number; perDay: number; difficulty?: Difficulty }) {
  const c = BY_ID.get(id);
  if (!c) throw notFound("No list for that company.");
  const end = addDay(opts.start, opts.days - 1);
  const [solved, existing] = await Promise.all([
    mySolved(userId),
    db.select({ date: planItems.date, slug: planItems.problemSlug, n: sql<number>`1` }).from(planItems)
      .where(and(eq(planItems.userId, userId), gte(planItems.date, opts.start), lte(planItems.date, end))),
  ]);
  const taken = new Set(existing.map((e) => e.slug).filter(Boolean));
  const perDayUsed = new Map<string, number>();
  for (const e of existing) perDayUsed.set(e.date, (perDayUsed.get(e.date) ?? 0) + 1);
  const queue = c.problems.filter((p) => !solved.has(p.slug) && !taken.has(p.slug) && (!opts.difficulty || p.difficulty === opts.difficulty));
  if (!queue.length) throw badRequest(`You've already solved or planned every ${c.name} problem${opts.difficulty ? " at that difficulty" : ""}.`, "nothing_to_plan");

  const rows: (typeof planItems.$inferInsert)[] = [];
  for (let d = 0; d < opts.days && queue.length; d++) {
    const date = addDay(opts.start, d);
    const used = perDayUsed.get(date) ?? 0;
    for (let k = 0; k < opts.perDay && queue.length && used + k < 20; k++) {
      const p = queue.shift()!;
      rows.push({ userId, date, kind: "PROBLEM", title: p.title, problemSlug: p.slug, difficulty: p.difficulty, topic: NC.get(p.slug)?.pattern ?? null, note: `${c.name} prep`, position: used + k });
    }
  }
  if (rows.length) await db.insert(planItems).values(rows);
  return { added: rows.length, from: opts.start, to: rows.length ? rows[rows.length - 1].date : opts.start, remaining: queue.length };
}

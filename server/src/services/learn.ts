import { and, eq, gte, inArray } from "drizzle-orm";
import { db } from "../db/index.js";
import { problems, userProblems } from "../db/schema.js";
import { SHEETS, TOPIC_BY_PATTERN, TOPICS, type Topic } from "../data/topics.js";
import neetcodeData from "../data/neetcode.json" with { type: "json" };

export interface NcProblem {
  slug: string;
  title: string;
  pattern: string;
  difficulty: "EASY" | "MEDIUM" | "HARD";
  video: string | null;
  blind75: boolean;
  nc150: boolean;
  premium: boolean;
}

export const NEETCODE = neetcodeData as NcProblem[];
const NC_BY_SLUG = new Map(NEETCODE.map((p) => [p.slug, p]));
const TOPIC_ORDER = new Map(TOPICS.map((t, i) => [t.id, i]));
const DIFF_ORDER = { EASY: 0, MEDIUM: 1, HARD: 2 } as const;

export const videoUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;
export const leetcodeUrl = (slug: string) => `https://leetcode.com/problems/${slug}/`;

interface Solved {
  slug: string;
  tags: string[];
  patterns: string[];
  status: string;
  hasNotes: boolean;
  id: string;
  nextReviewAt: Date | null;
}

async function solvedFor(userId: string): Promise<Map<string, Solved>> {
  const rows = await db
    .select({ id: userProblems.id, slug: problems.slug, tags: problems.tags, patterns: userProblems.patterns, status: userProblems.status, notes: userProblems.notes, note: userProblems.note, nextReviewAt: userProblems.nextReviewAt })
    .from(userProblems).innerJoin(problems, eq(problems.id, userProblems.problemId))
    .where(eq(userProblems.userId, userId));
  return new Map(rows.map((r) => [r.slug, { ...r, hasNotes: Boolean(r.notes?.trim()) || Object.keys(r.note ?? {}).length > 0 }]));
}

/** Which topics a solved problem counts towards: its NeetCode pattern, else topics matching its tags. */
export function topicsForProblem(slug: string, tags: string[], patterns: string[] = []): Topic[] {
  const nc = NC_BY_SLUG.get(slug);
  if (nc) return [TOPIC_BY_PATTERN.get(nc.pattern)!].filter(Boolean);
  const words = new Set([...tags, ...patterns].map((t) => t.toLowerCase()));
  const hits = TOPICS.filter((t) => t.tags.some((tag) => words.has(tag.toLowerCase())) || words.has(t.name.toLowerCase()));
  // A specific pattern beats the generic Arrays & Hashing bucket.
  return hits.length > 1 ? hits.filter((t) => t.id !== "arrays-hashing") : hits;
}

export type Level = "strong" | "learning" | "ready" | "locked";

export function levelFor(solved: number, total: number, prereqsStarted: boolean): Level {
  if (solved >= Math.max(3, Math.ceil(total * 0.6))) return "strong";
  if (solved > 0) return "learning";
  return prereqsStarted ? "ready" : "locked";
}

const problemCard = (p: NcProblem, s?: Solved) => ({
  slug: p.slug,
  title: p.title,
  difficulty: p.difficulty,
  url: leetcodeUrl(p.slug),
  video: p.video ? videoUrl(p.video) : null,
  premium: p.premium,
  solved: Boolean(s),
  userProblemId: s?.id ?? null,
  hasNotes: s?.hasNotes ?? false,
});

export async function getSkillMap(userId: string) {
  const solved = await solvedFor(userId);
  const counts = new Map<string, number>(TOPICS.map((t) => [t.id, 0]));
  for (const s of solved.values()) for (const t of topicsForProblem(s.slug, s.tags, s.patterns)) counts.set(t.id, counts.get(t.id)! + 1);

  const result = TOPICS.map((t) => {
    const list = NEETCODE.filter((p) => p.pattern === t.pattern && p.nc150);
    const total = list.length;
    const n = counts.get(t.id)!;
    const prereqsStarted = t.prereqs.length === 0 || t.prereqs.every((p) => (counts.get(p) ?? 0) > 0);
    const unsolved = NEETCODE.filter((p) => p.pattern === t.pattern && !solved.has(p.slug) && !p.premium)
      .sort((a, b) => Number(b.nc150) - Number(a.nc150) || DIFF_ORDER[a.difficulty] - DIFF_ORDER[b.difficulty]);
    const videos = list.filter((p) => p.video).sort((a, b) => DIFF_ORDER[a.difficulty] - DIFF_ORDER[b.difficulty]).slice(0, 2);
    return {
      id: t.id,
      name: t.name,
      track: t.track,
      description: t.description,
      prereqs: t.prereqs,
      solved: n,
      total,
      level: levelFor(n, total, prereqsStarted),
      recommended: unsolved.slice(0, 3).map((p) => problemCard(p)),
      resources: [
        ...videos.map((p) => ({ kind: "video" as const, title: `NeetCode: ${p.title} explained`, url: videoUrl(p.video!) })),
        { kind: "list" as const, title: `LeetCode ${t.name} problems`, url: `https://leetcode.com/problemset/?topicSlugs=${t.leetcodeTopics[0]}` },
        { kind: "search" as const, title: `${t.name} pattern tutorials on YouTube`, url: `https://www.youtube.com/results?search_query=${encodeURIComponent(`${t.name} leetcode pattern`)}` },
      ],
    };
  });
  return { topics: result, tracks: [...new Set(TOPICS.map((t) => t.track))] };
}

export async function getSheets(userId: string) {
  const solved = await solvedFor(userId);
  return SHEETS.map((s) => {
    const list = NEETCODE.filter((p) => p[s.flag]);
    const done = list.filter((p) => solved.has(p.slug));
    const by = (d: string) => ({ total: list.filter((p) => p.difficulty === d).length, solved: done.filter((p) => p.difficulty === d).length });
    const next = list.find((p) => !solved.has(p.slug));
    return {
      id: s.id, name: s.name, description: s.description,
      total: list.length, solved: done.length,
      withNotes: done.filter((p) => solved.get(p.slug)!.hasNotes).length,
      easy: by("EASY"), medium: by("MEDIUM"), hard: by("HARD"),
      next: next ? problemCard(next) : null,
    };
  });
}

export async function getSheet(userId: string, id: string) {
  const sheet = SHEETS.find((s) => s.id === id);
  if (!sheet) return null;
  const solved = await solvedFor(userId);
  const list = NEETCODE.filter((p) => p[sheet.flag]);
  const groups = [...new Set(list.map((p) => p.pattern))]
    .sort((a, b) => (TOPIC_ORDER.get(TOPIC_BY_PATTERN.get(a)?.id ?? "") ?? 99) - (TOPIC_ORDER.get(TOPIC_BY_PATTERN.get(b)?.id ?? "") ?? 99))
    .map((pattern) => {
      const items = list.filter((p) => p.pattern === pattern).map((p) => problemCard(p, solved.get(p.slug)));
      return { pattern, topicId: TOPIC_BY_PATTERN.get(pattern)?.id ?? null, solved: items.filter((i) => i.solved).length, problems: items };
    });
  return { id: sheet.id, name: sheet.name, description: sheet.description, total: list.length, solved: list.filter((p) => solved.has(p.slug)).length, groups };
}

/** "Learn first" info for one problem page. */
export function getProblemLearning(slug: string, tags: string[], patterns: string[]) {
  const nc = NC_BY_SLUG.get(slug);
  const topics = topicsForProblem(slug, tags, patterns);
  return {
    video: nc?.video ? { title: `NeetCode: ${nc.title} explained`, url: videoUrl(nc.video) } : null,
    inSheets: SHEETS.filter((s) => nc?.[s.flag]).map((s) => ({ id: s.id, name: s.name })),
    topics: topics.map((t) => ({ id: t.id, name: t.name, prereqs: t.prereqs.map((p) => ({ id: p, name: TOPICS.find((x) => x.id === p)!.name })) })),
    links: [
      ...(slug.startsWith("other-") || slug.startsWith("manual-") ? [] : [{ title: "Official editorial", url: `${leetcodeUrl(slug)}editorial/` }]),
      { title: "Video explanations on YouTube", url: `https://www.youtube.com/results?search_query=${encodeURIComponent(`leetcode ${nc?.title ?? slug.replace(/^(other|manual)-/, "").replace(/-/g, " ")} explained`)}` },
    ],
  };
}

/** Rule-based suggestions: weakest open topics, sheet progress, friends' recent solves, topics to explore. */
export async function getDiscover(userId: string, friendIds: string[]) {
  const [{ topics }, sheets, solved] = await Promise.all([getSkillMap(userId), getSheets(userId), solvedFor(userId)]);

  // Weak spots = topics you've started but not mastered (least progress first). Unstarted topics
  // live under "explore"; they're only used here if nothing is in progress.
  const ratio = (t: { solved: number; total: number }) => t.solved / Math.max(1, t.total);
  const learning = topics.filter((t) => t.level === "learning").sort((a, b) => ratio(a) - ratio(b));
  const open = learning.length ? learning : topics.filter((t) => t.level === "ready");
  const weak = open.slice(0, 3).flatMap((t) => t.recommended.slice(0, 2).map((p) => ({ ...p, reason: `Builds your ${t.name}`, topic: t.name })));

  const sheetNext = sheets.filter((s) => s.next && s.solved < s.total).map((s) => ({ ...s.next!, reason: `Next in ${s.name} (${s.solved}/${s.total})`, topic: NC_BY_SLUG.get(s.next!.slug)?.pattern ?? "" }));

  let friends: { slug: string; title: string; difficulty: string; url: string; video: string | null; count: number; reason: string; topic: string }[] = [];
  if (friendIds.length) {
    const rows = await db.select({ slug: problems.slug, title: problems.title, difficulty: problems.difficulty, url: problems.url, userId: userProblems.userId })
      .from(userProblems).innerJoin(problems, eq(problems.id, userProblems.problemId))
      .where(and(inArray(userProblems.userId, friendIds), gte(userProblems.solvedAt, new Date(Date.now() - 14 * 864e5))));
    const agg = new Map<string, { slug: string; title: string; difficulty: string; url: string; users: Set<string> }>();
    for (const r of rows) {
      if (solved.has(r.slug)) continue;
      const a = agg.get(r.slug) ?? { slug: r.slug, title: r.title, difficulty: r.difficulty, url: r.url ?? leetcodeUrl(r.slug), users: new Set() };
      a.users.add(r.userId);
      agg.set(r.slug, a);
    }
    friends = [...agg.values()].sort((a, b) => b.users.size - a.users.size).slice(0, 6).map((a) => ({
      slug: a.slug, title: a.title, difficulty: a.difficulty, url: a.url,
      video: NC_BY_SLUG.get(a.slug)?.video ? videoUrl(NC_BY_SLUG.get(a.slug)!.video!) : null,
      count: a.users.size, reason: `${a.users.size} friend${a.users.size > 1 ? "s" : ""} solved this recently`, topic: NC_BY_SLUG.get(a.slug)?.pattern ?? "",
    }));
  }

  const explore = topics.filter((t) => t.level === "ready").slice(0, 4).map((t) => ({ id: t.id, name: t.name, description: t.description, first: t.recommended[0] ?? null }));
  return { weak, sheetNext, friends, explore };
}

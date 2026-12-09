/**
 * Reads data from leetcode.com using the session the user is already logged in with.
 * Runs inside the content script on leetcode.com, so requests are same-origin and carry the
 * user's cookies. Nothing here writes to LeetCode. LeetCode's internal API changes from time to
 * time, so each step tries more than one method.
 */
import { sleep, toDifficulty, toMillis, type SolvedProblem } from "../shared";

export class LeetCodeApiError extends Error {
  constructor(message: string, public code: "signed_out" | "rate_limited" | "failed" = "failed") {
    super(message);
  }
}

function csrfToken(): string {
  return document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/)?.[1] ?? "";
}

async function request(path: string, init?: RequestInit, attempt = 0): Promise<Response> {
  const res = await fetch(path, { credentials: "include", ...init });
  if (res.status === 429 || res.status === 503) {
    if (attempt >= 4) throw new LeetCodeApiError("LeetCode is rate-limiting requests. Try again in a few minutes.", "rate_limited");
    await sleep(2000 * 2 ** attempt);
    return request(path, init, attempt + 1);
  }
  return res;
}

export async function gql<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const res = await request("/graphql/", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-csrftoken": csrfToken() },
    body: JSON.stringify({ query, variables }),
  });
  const body = (await res.json().catch(() => null)) as { data?: T; errors?: { message: string }[] } | null;
  if (!res.ok || !body?.data || body.errors?.length) {
    throw new LeetCodeApiError(body?.errors?.[0]?.message ?? `LeetCode GraphQL returned ${res.status}`);
  }
  return body.data;
}

export async function getSignedInUser(): Promise<string> {
  const data = await gql<{ userStatus: { isSignedIn: boolean; username: string } }>(
    `query codeatlasUserStatus { userStatus { isSignedIn username } }`,
  );
  if (!data.userStatus?.isSignedIn || !data.userStatus.username) {
    throw new LeetCodeApiError("You're not signed in to LeetCode in this browser. Log in at leetcode.com and try again.", "signed_out");
  }
  return data.userStatus.username;
}

export interface QuestionDetails {
  frontendId: string | null;
  title: string;
  slug: string;
  difficulty: SolvedProblem["difficulty"];
  tags: string[];
}

export async function getQuestion(slug: string): Promise<QuestionDetails | null> {
  const data = await gql<{ question: null | { questionFrontendId: string; title: string; titleSlug: string; difficulty: string; topicTags: { name: string }[] } }>(
    `query codeatlasQuestion($slug: String!) { question(titleSlug: $slug) { questionFrontendId title titleSlug difficulty topicTags { name } } }`,
    { slug },
  );
  const q = data.question;
  return q ? { frontendId: q.questionFrontendId, title: q.title, slug: q.titleSlug, difficulty: toDifficulty(q.difficulty), tags: q.topicTags.map((t) => t.name) } : null;
}

// ---------- Solved list: try each method until one works ----------

type Progress = (message: string, fraction: number) => void;

/** The "Progress" page API: solved problems with tags and last-submission time. */
async function viaProgressList(onProgress: Progress): Promise<SolvedProblem[]> {
  type Q = { frontendId: string; title: string; titleSlug: string; difficulty: string; lastSubmittedAt: string | number | null; topicTags: { name: string }[] | null };
  const out: SolvedProblem[] = [];
  const limit = 100;
  for (let skip = 0; ; skip += limit) {
    const data = await gql<{ userProgressQuestionList: { totalNum: number; questions: Q[] } }>(
      `query codeatlasProgress($filters: UserProgressQuestionListInput) {
        userProgressQuestionList(filters: $filters) {
          totalNum
          questions { frontendId title titleSlug difficulty lastSubmittedAt topicTags { name } }
        }
      }`,
      { filters: { skip, limit, questionStatus: "SOLVED" } },
    );
    const page = data.userProgressQuestionList;
    for (const q of page.questions) {
      out.push({ slug: q.titleSlug, title: q.title, frontendId: q.frontendId, difficulty: toDifficulty(q.difficulty), tags: (q.topicTags ?? []).map((t) => t.name), solvedAt: toMillis(q.lastSubmittedAt) });
    }
    onProgress(`Found ${out.length} of ${page.totalNum} solved problems…`, page.totalNum ? out.length / page.totalNum : 1);
    if (!page.questions.length || out.length >= page.totalNum) break;
    await sleep(300);
  }
  return out;
}

/** The problem-set list filtered to accepted problems (includes tags, no dates). */
async function viaProblemsetList(onProgress: Progress): Promise<SolvedProblem[]> {
  type Q = { frontendQuestionId: string; title: string; titleSlug: string; difficulty: string; status: string | null; topicTags: { name: string }[] };
  const out: SolvedProblem[] = [];
  const limit = 500;
  for (let skip = 0; ; skip += limit) {
    const data = await gql<{ problemsetQuestionList: { total: number; questions: Q[] } }>(
      `query codeatlasProblemset($limit: Int, $skip: Int, $filters: QuestionListFilterInput) {
        problemsetQuestionList: questionList(categorySlug: "", limit: $limit, skip: $skip, filters: $filters) {
          total: totalNum
          questions: data { frontendQuestionId: questionFrontendId title titleSlug difficulty status topicTags { name } }
        }
      }`,
      { limit, skip, filters: { status: "AC" } },
    );
    const page = data.problemsetQuestionList;
    for (const q of page.questions) {
      if (q.status && q.status.toLowerCase() !== "ac") continue;
      out.push({ slug: q.titleSlug, title: q.title, frontendId: q.frontendQuestionId, difficulty: toDifficulty(q.difficulty), tags: q.topicTags.map((t) => t.name), solvedAt: null });
    }
    onProgress(`Found ${out.length} solved problems…`, page.total ? Math.min(1, (skip + limit) / page.total) : 1);
    if (page.questions.length < limit) break;
    await sleep(300);
  }
  return out;
}

/** The classic REST endpoint: every problem with your status (no tags, no dates). */
async function viaProblemsAll(onProgress: Progress): Promise<SolvedProblem[]> {
  const res = await request("/api/problems/all/");
  if (!res.ok) throw new LeetCodeApiError(`/api/problems/all returned ${res.status}`);
  const body = (await res.json()) as {
    stat_status_pairs: { status: string | null; difficulty: { level: number }; stat: { question__title: string; question__title_slug: string; frontend_question_id: number | string } }[];
  };
  const out = body.stat_status_pairs
    .filter((p) => p.status === "ac")
    .map((p) => ({ slug: p.stat.question__title_slug, title: p.stat.question__title, frontendId: String(p.stat.frontend_question_id), difficulty: toDifficulty(p.difficulty.level), tags: [], solvedAt: null }));
  onProgress(`Found ${out.length} solved problems…`, 1);
  return out;
}

export const SOLVED_METHODS = [
  { name: "progress-list", run: viaProgressList },
  { name: "problemset-list", run: viaProblemsetList },
  { name: "problems-all", run: viaProblemsAll },
] as const;

export async function getSolvedProblems(onProgress: Progress): Promise<{ problems: SolvedProblem[]; method: string; tried: string[] }> {
  const tried: string[] = [];
  for (const m of SOLVED_METHODS) {
    try {
      const problems = await m.run(onProgress);
      // An empty list from a method that "worked" might just mean it's broken; try the next one.
      if (problems.length || m === SOLVED_METHODS.at(-1)) return { problems, method: m.name, tried };
      tried.push(`${m.name}: empty`);
    } catch (e) {
      if (e instanceof LeetCodeApiError && e.code === "rate_limited") throw e;
      tried.push(`${m.name}: ${(e as Error).message}`);
    }
  }
  throw new LeetCodeApiError(`Couldn't read your solved problems from LeetCode (${tried.join("; ")}).`);
}

// ---------- Dates: earliest accepted submission per problem ----------

interface Submission {
  slug: string;
  accepted: boolean;
  timestamp: number | null;
  id?: string;
  lang?: string;
  /** Only the REST endpoint includes code. */
  code?: string;
}

interface SubmissionPage {
  submissions: Submission[];
  hasNext: boolean;
  lastKey: string | null;
}

async function submissionsPageRest(offset: number, lastKey: string | null): Promise<SubmissionPage> {
  const params = new URLSearchParams({ offset: String(offset), limit: "20" });
  if (lastKey) params.set("lastkey", lastKey);
  // LeetCode sometimes answers fast back-to-back calls with an empty body; retry a few times.
  for (let attempt = 0; ; attempt++) {
    const res = await request(`/api/submissions/?${params}`);
    const body = (await res.json().catch(() => null)) as {
      submissions_dump?: { title_slug: string; status_display: string; timestamp: string | number; id?: number | string; lang?: string; code?: string }[];
      has_next?: boolean;
      last_key?: string;
    } | null;
    if (res.ok && Array.isArray(body?.submissions_dump)) {
      return {
        submissions: body.submissions_dump.map((s) => ({
          slug: s.title_slug, accepted: s.status_display === "Accepted", timestamp: toMillis(s.timestamp),
          id: s.id === undefined ? undefined : String(s.id), lang: s.lang, code: typeof s.code === "string" ? s.code : undefined,
        })),
        hasNext: Boolean(body.has_next),
        lastKey: body.last_key || null,
      };
    }
    if (attempt >= 3) throw new LeetCodeApiError(`/api/submissions returned ${res.status}`);
    await sleep(1500 * (attempt + 1));
  }
}

async function submissionsPageGql(offset: number, lastKey: string | null): Promise<SubmissionPage> {
  const data = await gql<{ submissionList: { hasNext: boolean; lastKey: string | null; submissions: { id: string; titleSlug: string; statusDisplay: string; timestamp: string; lang: string }[] } }>(
    `query codeatlasSubmissions($offset: Int!, $limit: Int!, $lastKey: String) {
      submissionList(offset: $offset, limit: $limit, lastKey: $lastKey) { hasNext lastKey submissions { id titleSlug statusDisplay timestamp lang } }
    }`,
    { offset, limit: 20, lastKey },
  );
  const l = data.submissionList;
  return {
    submissions: l.submissions.map((s) => ({ slug: s.titleSlug, accepted: s.statusDisplay === "Accepted", timestamp: toMillis(s.timestamp), id: s.id, lang: s.lang })),
    hasNext: l.hasNext,
    lastKey: l.lastKey || null,
  };
}

/** Your own submissions, newest first. Tries the REST endpoint, then GraphQL. */
async function submissionsPage(offset: number, lastKey: string | null): Promise<SubmissionPage> {
  try {
    return await submissionsPageRest(offset, lastKey);
  } catch (e) {
    if (e instanceof LeetCodeApiError && e.code === "rate_limited") throw e;
    return submissionsPageGql(offset, lastKey);
  }
}

/**
 * Walks your submission history (newest first) to find the first time you got each problem
 * Accepted. Stops early once it has gone past every problem's known date, or after `maxPages`.
 */
export async function findFirstAcceptedDates(
  slugs: Set<string>,
  onProgress: Progress,
  maxPages = 250,
): Promise<Map<string, number>> {
  const earliest = new Map<string, number>();
  let lastKey: string | null = null;
  for (let page = 0; page < maxPages; page++) {
    const { submissions, hasNext, lastKey: next } = await submissionsPage(page * 20, lastKey);
    for (const s of submissions) {
      if (!s.accepted || !s.timestamp || !slugs.has(s.slug)) continue;
      const prev = earliest.get(s.slug);
      if (!prev || s.timestamp < prev) earliest.set(s.slug, s.timestamp);
    }
    onProgress(`Reading submission dates… (${(page + 1) * 20} submissions checked)`, Math.min(0.99, (page + 1) / maxPages));
    if (!hasNext) break;
    lastKey = next;
    await sleep(400);
  }
  return earliest;
}

/**
 * Your latest accepted submission of a given problem (used to confirm a live "Accepted").
 * Reads your own submission list; LeetCode's public "recent AC" list is empty for some accounts.
 */
export async function getLatestAccepted(slug: string): Promise<{ slug: string; timestamp: number; id?: string; lang?: string; code?: string } | null> {
  const page = await submissionsPage(0, null);
  const hit = page.submissions.find((s) => s.accepted && s.slug === slug && s.timestamp);
  return hit ? { slug: hit.slug, timestamp: hit.timestamp!, id: hit.id, lang: hit.lang, code: hit.code } : null;
}

/** LeetCode language ids → the names CodeAtlas uses for code blocks. */
const LANGS: Record<string, string> = {
  python: "Python", python3: "Python", pythondata: "Python", java: "Java", cpp: "C++", c: "C", csharp: "C#", javascript: "JavaScript",
  typescript: "TypeScript", golang: "Go", go: "Go", kotlin: "Kotlin", swift: "Swift", rust: "Rust", mysql: "SQL", mssql: "SQL",
  oraclesql: "SQL", postgresql: "SQL", ruby: "Ruby", scala: "Scala", php: "PHP", dart: "Dart",
};
export const languageName = (lang?: string | null) => (lang ? LANGS[lang.toLowerCase()] ?? lang : null);

/** The code of one of your own submissions. */
export async function getSubmissionCode(id: string): Promise<{ code: string; lang: string | null } | null> {
  const n = Number(id);
  if (!Number.isSafeInteger(n) || n <= 0) return null;
  const data = await gql<{ submissionDetails: null | { code: string; lang: { name: string } | null } }>(
    `query codeatlasSubmission($id: Int!) { submissionDetails(submissionId: $id) { code lang { name } } }`,
    { id: n },
  );
  const d = data.submissionDetails;
  return d?.code ? { code: d.code, lang: d.lang?.name ?? null } : null;
}

/**
 * Your most recent Accepted submission for each problem in `wanted`, newest first, walking your
 * submission history until all are found or `maxPages` pages (20 submissions each) are read.
 */
export async function latestAcceptedFor(
  wanted: Set<string>,
  onProgress: (message: string, fraction: number) => void,
  maxPages = 300,
): Promise<Map<string, { id?: string; lang?: string; code?: string }>> {
  const found = new Map<string, { id?: string; lang?: string; code?: string }>();
  let lastKey: string | null = null;
  for (let page = 0; page < maxPages && found.size < wanted.size; page++) {
    const { submissions, hasNext, lastKey: next } = await submissionsPage(page * 20, lastKey);
    for (const s of submissions) {
      if (s.accepted && wanted.has(s.slug) && !found.has(s.slug)) found.set(s.slug, { id: s.id, lang: s.lang, code: s.code });
    }
    onProgress(`Finding your solutions… ${found.size} of ${wanted.size} (${(page + 1) * 20} submissions checked)`, found.size / Math.max(1, wanted.size));
    if (!hasNext) break;
    lastKey = next;
    await sleep(400);
  }
  return found;
}

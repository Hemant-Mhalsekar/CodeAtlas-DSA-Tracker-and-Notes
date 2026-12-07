/**
 * The ONLY place that talks to LeetCode.
 *
 * LeetCode has no official API. This uses the same public GraphQL endpoint its website uses,
 * which can change without notice — keep every query here so a change means editing one file.
 * Only public profile data is read; we never handle LeetCode passwords or session cookies.
 */
import type { Difficulty } from "../db/schema.js";

const ENDPOINT = "https://leetcode.com/graphql";
const TIMEOUT_MS = 10_000;

export class LeetCodeError extends Error {
  constructor(message: string, public code: "not_found" | "unavailable" | "bad_response") {
    super(message);
  }
}

export interface LeetCodeProfile {
  username: string;
  realName: string | null;
  aboutMe: string;
  avatarUrl: string | null;
  ranking: number | null;
  solved: { total: number; easy: number; medium: number; hard: number };
  /** unix seconds (UTC midnight) -> submissions that day */
  calendar: Record<string, number>;
}

export interface LeetCodeAcSubmission {
  title: string;
  slug: string;
  /** unix seconds */
  timestamp: number;
}

export interface LeetCodeQuestion {
  frontendId: string;
  title: string;
  slug: string;
  difficulty: Difficulty;
  tags: string[];
}

export interface ContestSummary {
  rating: number;
  attended: number;
  globalRanking: number | null;
  totalParticipants: number | null;
  topPercentage: number | null;
  badge: string | null;
}

export interface ContestResult {
  title: string;
  slug: string | null;
  /** unix seconds */
  startTime: number;
  rating: number;
  ranking: number;
  solved: number;
  total: number;
  finishSeconds: number;
}

export interface LeetCodeContests {
  /** null when the user has never rated in a contest */
  summary: ContestSummary | null;
  /** attended contests only, oldest first */
  history: ContestResult[];
}

export interface UpcomingContest {
  title: string;
  slug: string;
  /** unix seconds */
  startTime: number;
  /** seconds */
  duration: number;
}

export interface LeetCodeClient {
  getProfile(username: string): Promise<LeetCodeProfile>;
  getContests?(username: string): Promise<LeetCodeContests>;
  getUpcomingContests?(): Promise<UpcomingContest[]>;
  getRecentAccepted(username: string, limit?: number): Promise<LeetCodeAcSubmission[]>;
  getQuestion(slug: string): Promise<LeetCodeQuestion | null>;
  /** Today's LeetCode daily challenge (dates are UTC, like LeetCode's). */
  getDailyQuestion?(): Promise<{ date: string; question: LeetCodeQuestion } | null>;
}

async function gql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  let res: Response;
  try {
    res = await fetch(ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Referer: "https://leetcode.com",
        "User-Agent": "Mozilla/5.0 (compatible; CodeAtlas/0.1)",
      },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new LeetCodeError("Couldn't reach LeetCode. Try again in a few minutes.", "unavailable");
  }
  if (!res.ok) {
    throw new LeetCodeError(`LeetCode responded with ${res.status}. Try again later.`, "unavailable");
  }
  const body = (await res.json().catch(() => null)) as { data?: T; errors?: { message: string }[] } | null;
  if (!body?.data) {
    const msg = body?.errors?.[0]?.message ?? "Unexpected response from LeetCode.";
    if (/does not exist|not found/i.test(msg)) throw new LeetCodeError("No LeetCode user with that username.", "not_found");
    throw new LeetCodeError(msg, "bad_response");
  }
  return body.data;
}

const toDifficulty = (d: string): Difficulty =>
  d?.toUpperCase() === "HARD" ? "HARD" : d?.toUpperCase() === "MEDIUM" ? "MEDIUM" : "EASY";

function parseCalendar(raw: unknown): Record<string, number> {
  if (!raw) return {};
  try {
    const obj = typeof raw === "string" ? JSON.parse(raw) : raw;
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
      const n = Number(v);
      if (Number.isFinite(Number(k)) && Number.isFinite(n) && n > 0) out[k] = n;
    }
    return out;
  } catch {
    return {};
  }
}

const PROFILE_QUERY = `
  query codeatlasProfile($username: String!) {
    matchedUser(username: $username) {
      username
      profile { realName aboutMe userAvatar ranking }
      submitStatsGlobal { acSubmissionNum { difficulty count } }
      submissionCalendar
    }
  }`;

const RECENT_AC_QUERY = `
  query codeatlasRecentAc($username: String!, $limit: Int!) {
    recentAcSubmissionList(username: $username, limit: $limit) { title titleSlug timestamp }
  }`;

const DAILY_QUERY = `
  query codeatlasDaily {
    activeDailyCodingChallengeQuestion { date question { questionFrontendId title titleSlug difficulty topicTags { name } } }
  }`;

const QUESTION_QUERY = `
  query codeatlasQuestion($slug: String!) {
    question(titleSlug: $slug) { questionFrontendId title titleSlug difficulty topicTags { name } }
  }`;

const CONTEST_QUERY = `
  query codeatlasContest($username: String!) {
    userContestRanking(username: $username) { attendedContestsCount rating globalRanking totalParticipants topPercentage badge { name } }
    userContestRankingHistory(username: $username) {
      attended rating ranking problemsSolved totalProblems finishTimeInSeconds
      contest { title titleSlug startTime }
    }
  }`;

const UPCOMING_QUERY = `
  query codeatlasUpcoming { upcomingContests { title titleSlug startTime duration } }`;

export const httpLeetCodeClient: LeetCodeClient = {
  async getProfile(username) {
    type Data = {
      matchedUser: null | {
        username: string;
        profile: { realName: string | null; aboutMe: string | null; userAvatar: string | null; ranking: number | null } | null;
        submitStatsGlobal: { acSubmissionNum: { difficulty: string; count: number }[] } | null;
        submissionCalendar: string | null;
      };
    };
    const data = await gql<Data>(PROFILE_QUERY, { username });
    const u = data.matchedUser;
    if (!u) throw new LeetCodeError("No LeetCode user with that username.", "not_found");
    const counts = Object.fromEntries((u.submitStatsGlobal?.acSubmissionNum ?? []).map((r) => [r.difficulty.toLowerCase(), r.count]));
    return {
      username: u.username,
      realName: u.profile?.realName || null,
      aboutMe: u.profile?.aboutMe ?? "",
      avatarUrl: u.profile?.userAvatar || null,
      ranking: u.profile?.ranking ?? null,
      solved: { total: counts.all ?? 0, easy: counts.easy ?? 0, medium: counts.medium ?? 0, hard: counts.hard ?? 0 },
      calendar: parseCalendar(u.submissionCalendar),
    };
  },

  async getRecentAccepted(username, limit = 20) {
    type Data = { recentAcSubmissionList: { title: string; titleSlug: string; timestamp: string }[] | null };
    const data = await gql<Data>(RECENT_AC_QUERY, { username, limit });
    return (data.recentAcSubmissionList ?? []).map((s) => ({ title: s.title, slug: s.titleSlug, timestamp: Number(s.timestamp) }));
  },

  async getContests(username) {
    type Data = {
      userContestRanking: null | { attendedContestsCount: number; rating: number; globalRanking: number | null; totalParticipants: number | null; topPercentage: number | null; badge: { name: string } | null };
      userContestRankingHistory: null | { attended: boolean; rating: number; ranking: number; problemsSolved: number; totalProblems: number; finishTimeInSeconds: number; contest: { title: string; titleSlug?: string | null; startTime: number | string } }[];
    };
    const data = await gql<Data>(CONTEST_QUERY, { username });
    const r = data.userContestRanking;
    return {
      summary: r && r.attendedContestsCount > 0
        ? { rating: Math.round(r.rating), attended: r.attendedContestsCount, globalRanking: r.globalRanking ?? null, totalParticipants: r.totalParticipants ?? null, topPercentage: r.topPercentage ?? null, badge: r.badge?.name ?? null }
        : null,
      history: (data.userContestRankingHistory ?? [])
        .filter((h) => h.attended)
        .map((h) => ({
          title: h.contest.title,
          slug: h.contest.titleSlug ?? null,
          startTime: Number(h.contest.startTime),
          rating: Math.round(h.rating),
          ranking: h.ranking,
          solved: h.problemsSolved,
          total: h.totalProblems,
          finishSeconds: h.finishTimeInSeconds,
        }))
        .sort((a, b) => a.startTime - b.startTime),
    };
  },

  async getUpcomingContests() {
    type Data = { upcomingContests: { title: string; titleSlug: string; startTime: number | string; duration: number }[] | null };
    const data = await gql<Data>(UPCOMING_QUERY, {});
    return (data.upcomingContests ?? []).map((c) => ({ title: c.title, slug: c.titleSlug, startTime: Number(c.startTime), duration: Number(c.duration) }));
  },

  async getDailyQuestion() {
    type Q = { questionFrontendId: string; title: string; titleSlug: string; difficulty: string; topicTags: { name: string }[] };
    const data = await gql<{ activeDailyCodingChallengeQuestion: null | { date: string; question: Q } }>(DAILY_QUERY, {});
    const d = data.activeDailyCodingChallengeQuestion;
    if (!d?.question) return null;
    const q = d.question;
    return { date: d.date, question: { frontendId: q.questionFrontendId, title: q.title, slug: q.titleSlug, difficulty: toDifficulty(q.difficulty), tags: q.topicTags.map((t) => t.name) } };
  },

  async getQuestion(slug) {
    type Data = { question: null | { questionFrontendId: string; title: string; titleSlug: string; difficulty: string; topicTags: { name: string }[] } };
    const data = await gql<Data>(QUESTION_QUERY, { slug });
    const q = data.question;
    if (!q) return null;
    return {
      frontendId: q.questionFrontendId,
      title: q.title,
      slug: q.titleSlug,
      difficulty: toDifficulty(q.difficulty),
      tags: q.topicTags.map((t) => t.name),
    };
  },
};

let active: LeetCodeClient = httpLeetCodeClient;
export const leetcode = (): LeetCodeClient => active;
/** Tests swap in a fake client. */
export const setLeetCodeClient = (c: LeetCodeClient) => {
  active = c;
};

export const _internal = { parseCalendar, toDifficulty };

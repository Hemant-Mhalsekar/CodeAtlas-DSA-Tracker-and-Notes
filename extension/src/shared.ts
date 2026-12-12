// Types and helpers shared by every part of the extension.

export type Difficulty = "EASY" | "MEDIUM" | "HARD";
export type ProblemStatus = "SOLVED" | "NEED_REVISION" | "HARD_CONCEPT";

export interface SolvedProblem {
  slug: string;
  title: string;
  frontendId?: string | null;
  difficulty: Difficulty;
  tags?: string[];
  /** unix milliseconds, or null when LeetCode doesn't tell us */
  solvedAt?: number | null;
}

export interface CodeAtlasUser {
  username: string;
  displayName: string | null;
  leetcodeUsername: string | null;
  leetcodeVerified: boolean;
}

export type ImportPhase = "idle" | "starting" | "listing" | "dating" | "uploading" | "done" | "error";

export interface ImportState {
  /** "history" (default) imports solved problems; "code" fills notes with accepted code. */
  kind?: "history" | "code";
  phase: ImportPhase;
  message: string;
  /** 0..1 */
  progress: number;
  found?: number;
  added?: number;
  updated?: number;
  leetcodeUsername?: string;
  method?: string;
  error?: string;
  errorCode?: string;
  finishedAt?: number;
}

export interface Settings {
  /** Show the CodeAtlas button on LeetCode problem pages. */
  showButton: boolean;
  /** Save the code of each Accepted submission to the problem's note. Off unless turned on. */
  saveCode: boolean;
}
export const DEFAULT_SETTINGS: Settings = { showButton: true, saveCode: false };

export interface UpdateInfo {
  /** Newest released version, or null when we couldn't tell. */
  latest: string | null;
  downloadUrl: string | null;
  notesUrl: string | null;
  checkedAt: number;
}

export interface JustUpdated {
  from: string;
  to: string;
}

export interface StoredState {
  token?: string;
  apiBase?: string;
  user?: CodeAtlasUser;
  importState?: ImportState;
  settings?: Settings;
  update?: UpdateInfo;
  justUpdated?: JustUpdated;
}

/** The user's CodeAtlas entry for one LeetCode problem. */
export interface ProblemEntry {
  id: string;
  solvedAt: string | null;
  status: ProblemStatus;
  notes: string | null;
  approach: string | null;
  code?: string | null;
  codeLanguage?: string | null;
  patterns: string[];
  favorite: boolean;
  nextReviewAt: string | null;
  lastReviewedAt: string | null;
  reviewCount: number;
}

export interface Summary {
  today: string;
  solvedToday: number;
  totalSolved: number;
  thisWeek: number;
  currentStreak: number;
  longestStreak: number;
  revisionsDue: number;
  plan: { id: string; kind: string; title: string; difficulty: Difficulty | null; done: boolean; url: string | null }[];
  planTotal: number;
  planDone: number;
  daily: DailyQuestion | null;
}

export interface DailyQuestion {
  date: string;
  slug: string;
  title: string;
  frontendId: string;
  difficulty: Difficulty;
  url: string;
  solved: boolean;
  solvedToday: boolean;
  planned: boolean;
}

export interface NoteUpdate {
  notes: string;
  status: ProblemStatus;
  patterns: string[];
  /** Replace the note's code with this solution. */
  code?: { code: string; language: string | null };
}

/** What happened to the submitted code: saved to the note, already there, or kept the note's own code. */
export type CodeSaved = "saved" | "same" | "kept" | null;

// ---- Messages ----

export type Message =
  | { type: "BRIDGE_PING" }
  | { type: "BRIDGE_CONNECT"; token: string }
  | { type: "POPUP_GET_STATE" }
  | { type: "POPUP_START_IMPORT"; relink?: boolean; mode?: "history" | "code" }
  | { type: "POPUP_DISCONNECT" }
  | { type: "LC_READY" }
  | { type: "LC_RUN_IMPORT"; relink?: boolean; mode?: "history" | "code" }
  | { type: "LC_CODE_TARGETS" }
  | { type: "LC_CODE_CHUNK"; items: { slug: string; code: string; codeLanguage: string | null }[] }
  | { type: "LC_IMPORT_PROGRESS"; state: ImportState }
  | { type: "LC_IMPORT_CHUNK"; leetcodeUsername: string; problems: SolvedProblem[]; relink?: boolean }
  | { type: "LC_CAPTURE"; leetcodeUsername: string; problem: SolvedProblem; code?: { code: string; language: string | null } }
  | { type: "LC_SAVE_NOTE"; id: string; update: NoteUpdate }
  | { type: "LC_GET_PROBLEM"; slug: string }
  | { type: "POPUP_GET_SUMMARY"; today: string; offset: number }
  | { type: "POPUP_GET_PROBLEM"; slug: string }
  | { type: "POPUP_CHECK_UPDATE" }
  | { type: "POPUP_ADD_DAILY"; today: string }
  | { type: "POPUP_SEEN_UPDATE" }
  | { type: "POPUP_RELOAD" }
  | { type: "PANEL_OPEN" };

export type Reply<T = unknown> = { ok: true; data: T } | { ok: false; error: string; code?: string; status?: number };

export const SITE_URL = __SITE_URL__;
export const ALLOWED_SITES = __ALLOWED_SITES__;
export const VERSION = __VERSION__;

export function send<T>(msg: Message): Promise<Reply<T>> {
  return chrome.runtime.sendMessage(msg);
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function toDifficulty(v: unknown): Difficulty {
  const s = String(v ?? "").toUpperCase();
  if (s === "HARD" || s === "3") return "HARD";
  if (s === "MEDIUM" || s === "2") return "MEDIUM";
  return "EASY";
}

/** LeetCode timestamps come as seconds (number or string); normalise to ms. */
export function toMillis(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  if (Number.isFinite(n) && n > 0) return n < 1e12 ? n * 1000 : n;
  const d = Date.parse(String(v));
  return Number.isNaN(d) ? null : d;
}

/** "0.1.10" > "0.1.9". Non-numeric parts count as 0. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

/** Picks the newest extension release from GitHub's releases list. */
export function latestExtensionRelease(releases: { tag_name?: string; draft?: boolean; prerelease?: boolean; html_url?: string; assets?: { name?: string; browser_download_url?: string }[] }[]) {
  let best: { version: string; downloadUrl: string | null; notesUrl: string | null } | null = null;
  for (const r of releases) {
    const m = /^extension-v(\d+(?:\.\d+){0,3})$/.exec(r.tag_name ?? "");
    if (!m || r.draft || r.prerelease) continue;
    if (best && compareVersions(m[1], best.version) <= 0) continue;
    const zip = r.assets?.find((a) => a.name === "codeatlas-extension.zip")?.browser_download_url ?? null;
    best = { version: m[1], downloadUrl: zip, notesUrl: r.html_url ?? null };
  }
  return best;
}

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Local calendar date (YYYY-MM-DD) and the browser's UTC offset in minutes. */
export function localToday(now = new Date()) {
  const d = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return { today: d.toISOString().slice(0, 10), offset: now.getTimezoneOffset() };
}

export function shortDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) });
}

export const STATUS_LABEL: Record<ProblemStatus, string> = { SOLVED: "Solved", NEED_REVISION: "Needs revision", HARD_CONCEPT: "Hard concept" };

export function problemSlugFromPath(path: string): string | null {
  return path.match(/^\/problems\/([a-z0-9-]+)/)?.[1] ?? null;
}

/** Shown in the popup right after an update to that version. */
export const WHATS_NEW: Record<string, string[]> = {
  "0.3.6": ["Fixed: long problem titles no longer stretch the popup", "The daily problem shows once: in your plan if you've added it"],
  "0.3.5": ["A cleaner popup: today at a glance, import and settings behind the gear", "A simpler note box: status, note, then patterns"],
  "0.3.3": ["Your saved solution shows in the note box, with code coloured like an IDE"],
  "0.3.2": ["Import my accepted code: puts your solutions into all your notes at once", "Clearer label for problems you haven't solved yet"],
  "0.3.1": ["From now on, new versions replace this one and keep you connected"],
  "0.3.0": [
    "Optional: save your accepted code to the note (turn it on below)",
    "Company tags on problems, and company prep lists on the website",
  ],
  "0.2.2": ["LeetCode's daily question in the popup, with one click to add it to today's plan"],
  "0.2.1": ["Dark mode for the popup and the note box (follows LeetCode's theme)"],
  "0.2.0": [
    "Today at a glance: solves, streak, revisions due and your plan",
    "A CodeAtlas button on LeetCode problems shows your saved note",
    "Patterns, status and Markdown preview in the note box",
    "Update alerts, and new versions replace the old one",
  ],
};

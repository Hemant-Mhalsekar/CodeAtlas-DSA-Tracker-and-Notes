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

export interface StoredState {
  token?: string;
  apiBase?: string;
  user?: CodeAtlasUser;
  importState?: ImportState;
}

// ---- Messages ----

export type Message =
  | { type: "BRIDGE_PING" }
  | { type: "BRIDGE_CONNECT"; token: string }
  | { type: "POPUP_GET_STATE" }
  | { type: "POPUP_START_IMPORT"; relink?: boolean }
  | { type: "POPUP_DISCONNECT" }
  | { type: "LC_READY" }
  | { type: "LC_RUN_IMPORT"; relink?: boolean }
  | { type: "LC_IMPORT_PROGRESS"; state: ImportState }
  | { type: "LC_IMPORT_CHUNK"; leetcodeUsername: string; problems: SolvedProblem[]; relink?: boolean }
  | { type: "LC_CAPTURE"; leetcodeUsername: string; problem: SolvedProblem }
  | { type: "LC_SAVE_NOTE"; id: string; notes: string; status: ProblemStatus };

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

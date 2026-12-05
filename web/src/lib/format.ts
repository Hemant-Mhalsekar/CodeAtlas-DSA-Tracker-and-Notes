import type { Difficulty, ProblemStatus } from "./api";

export const difficultyLabel: Record<Difficulty, string> = { EASY: "Easy", MEDIUM: "Medium", HARD: "Hard" };
export const statusLabel: Record<ProblemStatus, string> = {
  SOLVED: "Solved",
  NEED_REVISION: "Needs Revision",
  HARD_CONCEPT: "Hard Concept",
};

export function formatDate(iso: string | null) {
  if (!iso) return "Date unknown";
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" });
}

export function timeAgo(iso: string, now = Date.now()) {
  const s = Math.round((now - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.round(h / 24);
  if (d === 1) return "Yesterday";
  if (d < 30) return `${d} days ago`;
  return formatDate(iso);
}

export function greeting(date = new Date()) {
  const h = date.getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export const problemLabel = (p: { frontendId: string | null; title: string }) =>
  p.frontendId ? `${p.frontendId}. ${p.title}` : p.title;

export const MISTAKE_PRESETS = [
  "Off-by-one",
  "Missed edge case",
  "TLE",
  "Wrong data structure",
  "Integer overflow",
  "Misread the problem",
  "Forgot base case",
  "Logic bug",
];

export const hasAnyNote = (p: { notes: string | null; note: object }) => Boolean(p.notes?.trim()) || Object.keys(p.note ?? {}).length > 0;

/** "today", "tomorrow", "in 3 days", "2 days ago" */
export function relativeDay(iso: string, now = new Date()) {
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const diff = Math.round((day(new Date(iso)) - day(now)) / 864e5);
  if (diff === 0) return "today";
  if (diff === 1) return "tomorrow";
  if (diff === -1) return "yesterday";
  return diff > 0 ? `in ${diff} days` : `${-diff} days ago`;
}

export const intervalLabel = (days: number) => (days < 30 ? `${days}d` : days < 365 ? `${Math.round(days / 30)}mo` : `${Math.round(days / 365)}y`);

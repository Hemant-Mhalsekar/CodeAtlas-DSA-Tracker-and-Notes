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

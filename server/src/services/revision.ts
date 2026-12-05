/**
 * Spaced repetition. Each problem sits on a step of an interval ladder; a review moves it:
 *   Hard → back to the first step (review again tomorrow)
 *   OK   → one step up
 *   Easy → two steps up
 */
import type { ReviewRating } from "../db/schema.js";

export const INTERVAL_DAYS = [1, 3, 7, 14, 30, 60, 120] as const;
const TOP = INTERVAL_DAYS.length - 1;

export function nextStep(step: number, rating: ReviewRating): number {
  const current = Math.max(0, Math.min(step, TOP));
  if (rating === "HARD") return 0;
  return Math.min(TOP, current + (rating === "EASY" ? 2 : 1));
}

export function schedule(step: number, rating: ReviewRating, now = new Date()) {
  const newStep = nextStep(step, rating);
  const intervalDays = INTERVAL_DAYS[newStep];
  return { step: newStep, intervalDays, nextReviewAt: new Date(now.getTime() + intervalDays * 864e5) };
}

/** What each button would schedule, for showing "Hard · 1d / OK · 3d / Easy · 7d". */
export function previewIntervals(step: number): Record<ReviewRating, number> {
  return {
    HARD: INTERVAL_DAYS[nextStep(step, "HARD")],
    OK: INTERVAL_DAYS[nextStep(step, "OK")],
    EASY: INTERVAL_DAYS[nextStep(step, "EASY")],
  };
}

/** Preset tags for the mistake log; users can add their own too. */
export const MISTAKE_PRESETS = [
  "Off-by-one",
  "Missed edge case",
  "TLE",
  "Wrong data structure",
  "Integer overflow",
  "Misread the problem",
  "Forgot base case",
  "Logic bug",
] as const;

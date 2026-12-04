/**
 * Pure date/streak helpers. Days are UTC calendar days ("YYYY-MM-DD"), matching how LeetCode
 * buckets its submission calendar. (Per-user time zones come with reminders in a later phase.)
 */
export type DayCounts = Map<string, number>;

export const dayKey = (d: Date): string => d.toISOString().slice(0, 10);

export function addDays(day: string, delta: number): string {
  const d = new Date(day + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + delta);
  return dayKey(d);
}

/** LeetCode calendar keys are unix seconds at UTC midnight. */
export function calendarToDays(calendar: Record<string, number>): DayCounts {
  const out: DayCounts = new Map();
  for (const [ts, count] of Object.entries(calendar)) {
    const key = dayKey(new Date(Number(ts) * 1000));
    out.set(key, (out.get(key) ?? 0) + count);
  }
  return out;
}

export function mergeDays(...sources: DayCounts[]): DayCounts {
  const out: DayCounts = new Map();
  for (const src of sources) for (const [k, v] of src) out.set(k, (out.get(k) ?? 0) + v);
  return out;
}

export interface Streaks {
  current: number;
  longest: number;
  activeDays: number;
}

/**
 * Current streak counts back from today; if nothing is solved yet today, it counts back from
 * yesterday instead, so the streak isn't shown as broken until the day is actually over.
 */
export function computeStreaks(days: DayCounts, today: string): Streaks {
  const active = [...days.entries()].filter(([, c]) => c > 0).map(([d]) => d).sort();
  const activeSet = new Set(active);

  let longest = 0;
  let run = 0;
  let prev: string | null = null;
  for (const d of active) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = d;
  }

  let current = 0;
  let cursor = activeSet.has(today) ? today : addDays(today, -1);
  while (activeSet.has(cursor)) {
    current++;
    cursor = addDays(cursor, -1);
  }

  return { current, longest, activeDays: active.length };
}

/** Monday of the UTC week containing `day`. */
export function startOfWeek(day: string): string {
  const dow = new Date(day + "T00:00:00Z").getUTCDay(); // 0 = Sunday
  return addDays(day, dow === 0 ? -6 : 1 - dow);
}

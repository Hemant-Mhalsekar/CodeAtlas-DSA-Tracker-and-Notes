import { eq, inArray } from "drizzle-orm";
import { db } from "../db/index.js";
import { leetcodeSnapshots, users } from "../db/schema.js";
import { leetcode, type UpcomingContest } from "./leetcode.js";

const HOUR = 3600;
const WEEK = 7 * 24 * HOUR;
// Known starts: weekly contests on Sundays 02:30 UTC, biweekly on alternate Saturdays 14:30 UTC.
const WEEKLY_ANCHOR = Date.UTC(2024, 5, 2, 2, 30) / 1000;
const BIWEEKLY_ANCHOR = Date.UTC(2024, 5, 8, 14, 30) / 1000;

/** Next contests from LeetCode's regular schedule, used when LeetCode can't be reached. */
export function scheduledContests(nowSec: number, count = 4): (UpcomingContest & { estimated: true })[] {
  const next = (anchor: number, every: number) => anchor + Math.ceil((nowSec - anchor) / every) * every;
  const out: (UpcomingContest & { estimated: true })[] = [];
  for (let i = 0, w = next(WEEKLY_ANCHOR, WEEK), b = next(BIWEEKLY_ANCHOR, 2 * WEEK); out.length < count && i < 10; i++) {
    if (w <= b) { out.push({ title: "Weekly Contest", slug: "", startTime: w, duration: 90 * 60, estimated: true }); w += WEEK; }
    else { out.push({ title: "Biweekly Contest", slug: "", startTime: b, duration: 90 * 60, estimated: true }); b += 2 * WEEK; }
  }
  return out;
}

let cache: { at: number; items: (UpcomingContest & { estimated?: boolean })[] } | null = null;
const CACHE_MS = 3 * 3600e3;

export async function upcomingContests(now = Date.now()) {
  const nowSec = Math.floor(now / 1000);
  if (!cache || now - cache.at > CACHE_MS) {
    let items: (UpcomingContest & { estimated?: boolean })[] = [];
    try {
      items = (await leetcode().getUpcomingContests?.()) ?? [];
    } catch {
      items = [];
    }
    // LeetCode usually lists only the next contest; fill the following ones from the schedule.
    const merged: (UpcomingContest & { estimated?: boolean })[] = [...items];
    for (const s of scheduledContests(nowSec, 6)) if (!merged.some((m) => Math.abs(m.startTime - s.startTime) < 3 * HOUR)) merged.push(s);
    cache = { at: now, items: merged };
  }
  return cache.items.filter((c) => c.startTime + c.duration > nowSec).sort((a, b) => a.startTime - b.startTime).slice(0, 4);
}
export const _resetContestCache = () => { cache = null; };

export async function getContests(userId: string, friendIds: string[]) {
  const ids = [userId, ...friendIds];
  const [snaps, people, upcoming] = await Promise.all([
    db.select({ userId: leetcodeSnapshots.userId, contest: leetcodeSnapshots.contest, history: leetcodeSnapshots.contestHistory, synced: leetcodeSnapshots.lastSyncedAt })
      .from(leetcodeSnapshots).where(inArray(leetcodeSnapshots.userId, ids)),
    db.select({ id: users.id, username: users.username, displayName: users.displayName, avatarUrl: users.avatarUrl }).from(users).where(inArray(users.id, ids)),
    upcomingContests(),
  ]);
  const mine = snaps.find((s) => s.userId === userId);
  const history = mine?.history ?? [];
  const best = history.reduce<(typeof history)[number] | null>((b, h) => (!b || h.ranking < b.ranking ? h : b), null);
  const peak = history.reduce((m, h) => Math.max(m, h.rating), 0);
  const last = history.at(-1);
  const prev = history.at(-2);
  const board = people
    .map((p) => {
      const s = snaps.find((x) => x.userId === p.id);
      return { ...p, me: p.id === userId, rating: s?.contest?.rating ?? null, attended: s?.contest?.attended ?? 0, lastContest: s?.history.at(-1)?.title ?? null };
    })
    .filter((p) => p.rating !== null)
    .sort((a, b) => b.rating! - a.rating!);
  return {
    linked: Boolean(mine?.synced),
    summary: mine?.contest
      ? { ...mine.contest, peak: Math.max(peak, mine.contest.rating), lastChange: last && prev ? last.rating - prev.rating : null, bestRank: best ? { ranking: best.ranking, title: best.title } : null }
      : null,
    history: history.slice().reverse(),
    upcoming,
    friends: board,
  };
}

/** Contest results inside [from, to) in unix seconds, for the weekly report. */
export async function contestsBetween(userId: string, fromSec: number, toSec: number) {
  const s = await db.query.leetcodeSnapshots.findFirst({ where: eq(leetcodeSnapshots.userId, userId) });
  const h = s?.contestHistory ?? [];
  return h.map((c, i) => ({ ...c, change: i > 0 ? c.rating - h[i - 1].rating : null })).filter((c) => c.startTime >= fromSec && c.startTime < toSec);
}

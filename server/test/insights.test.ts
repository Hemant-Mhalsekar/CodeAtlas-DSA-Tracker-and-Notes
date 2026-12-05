import { beforeEach, describe, expect, it } from "vitest";
import { db } from "../src/db/index.js";
import { focusSessions, problems, reviews, userProblems, users } from "../src/db/schema.js";
import { eq } from "drizzle-orm";
import { _resetContestCache, scheduledContests } from "../src/services/contests.js";
import { addDay } from "../src/services/planning.js";
import { installFakeLeetCode, profile, resetDb, signedInAgent, type FakeLeetCode } from "./helpers.js";

let lc: FakeLeetCode;
beforeEach(async () => {
  await resetDb();
  lc = installFakeLeetCode();
  _resetContestCache();
});

const t = (iso: string) => Math.floor(Date.parse(iso) / 1000);

describe("contests", () => {
  it("syncs rating and history, ranks friends and lists upcoming contests", async () => {
    const now = Math.floor(Date.now() / 1000);
    lc.profiles.alice = profile("alice_lc");
    lc.profiles.bob = profile("bob_lc");
    lc.contests.alice_lc = {
      summary: { rating: 1620, attended: 3, globalRanking: 80000, totalParticipants: 600000, topPercentage: 22.5, badge: null },
      history: [
        { title: "Weekly Contest 470", slug: "weekly-contest-470", startTime: t("2026-10-04T02:30:00Z"), rating: 1500, ranking: 9000, solved: 2, total: 4, finishSeconds: 3000 },
        { title: "Weekly Contest 471", slug: "weekly-contest-471", startTime: t("2026-10-11T02:30:00Z"), rating: 1650, ranking: 2100, solved: 3, total: 4, finishSeconds: 4000 },
        { title: "Biweekly Contest 168", slug: "biweekly-contest-168", startTime: t("2026-10-17T14:30:00Z"), rating: 1620, ranking: 7000, solved: 2, total: 4, finishSeconds: 5000 },
      ],
    };
    lc.contests.bob_lc = { summary: { rating: 1800, attended: 10, globalRanking: 30000, totalParticipants: 600000, topPercentage: 8, badge: "Knight" }, history: [] };
    lc.upcoming = [
      { title: "Weekly Contest 480", slug: "weekly-contest-480", startTime: now + 86400, duration: 5400 },
      { title: "Old", slug: "old", startTime: now - 86400, duration: 5400 },
    ];
    const a = await signedInAgent("alice");
    const b = await signedInAgent("bob");
    await a.post("/api/leetcode/link").send({ username: "alice_lc" }).expect(200);
    await b.post("/api/leetcode/link").send({ username: "bob_lc" }).expect(200);
    const req = (await a.post("/api/friends/requests").send({ username: "bob" }).expect(201)).body;
    await b.post(`/api/friends/requests/${req.requestId}/accept`).expect(200);

    const c = (await a.get("/api/contests").expect(200)).body;
    expect(c.summary).toMatchObject({ rating: 1620, attended: 3, peak: 1650, lastChange: -30, bestRank: { ranking: 2100, title: "Weekly Contest 471" } });
    expect(c.history.map((h: { title: string }) => h.title)).toEqual(["Biweekly Contest 168", "Weekly Contest 471", "Weekly Contest 470"]);
    expect(c.upcoming).toHaveLength(4); // LeetCode's one, plus the rest from the schedule
    expect(c.upcoming.filter((u: { estimated?: boolean }) => !u.estimated).map((u: { title: string }) => u.title)).toEqual(["Weekly Contest 480"]);
    expect(c.friends.map((f: { username: string; me: boolean }) => [f.username, f.me])).toEqual([["bob", false], ["alice", true]]);
  });

  it("a contest lookup failure doesn't fail the sync, and upcoming falls back to the schedule", async () => {
    lc.profiles.x = profile("x_lc");
    lc.upcoming = new Error("down");
    const a = await signedInAgent("xavier");
    await a.post("/api/leetcode/link").send({ username: "x_lc" }).expect(200);
    const c = (await a.get("/api/contests").expect(200)).body;
    expect(c.linked).toBe(true);
    expect(c.summary).toBeNull();
    expect(c.upcoming.length).toBeGreaterThan(0);
    expect(c.upcoming.every((u: { estimated: boolean }) => u.estimated)).toBe(true);
  });

  it("schedule: weekly on Sunday 02:30 UTC and biweekly on Saturday 14:30 UTC", () => {
    const list = scheduledContests(t("2026-12-05T00:00:00Z"), 6);
    for (const c of list) {
      const d = new Date(c.startTime * 1000);
      if (c.title === "Weekly Contest") expect([d.getUTCDay(), d.getUTCHours(), d.getUTCMinutes()]).toEqual([0, 2, 30]);
      else expect([d.getUTCDay(), d.getUTCHours(), d.getUTCMinutes()]).toEqual([6, 14, 30]);
    }
    const bi = list.filter((c) => c.title === "Biweekly Contest");
    expect(bi[1].startTime - bi[0].startTime).toBe(14 * 86400);
    expect(list.map((c) => c.startTime)).toEqual([...list.map((c) => c.startTime)].sort((x, y) => x - y));
  });
});

describe("weekly report", () => {
  it("summarises solves, revisions, focus, plan and friends for a local week", async () => {
    const a = await signedInAgent("alice");
    const me = (await db.query.users.findFirst({ where: eq(users.username, "alice") }))!;
    const start = "2026-11-30"; // Monday
    const startAt = new Date("2026-11-30T00:00:00+05:30");
    const at = (dayIdx: number, h = 12) => new Date(startAt.getTime() + dayIdx * 864e5 + h * 3600e3);
    const mk = async (slug: string, difficulty: "EASY" | "MEDIUM" | "HARD", tags: string[]) =>
      (await db.insert(problems).values({ slug, title: slug, difficulty, tags, url: `https://leetcode.com/problems/${slug}/` }).returning())[0];
    const p1 = await mk("number-of-islands", "MEDIUM", ["Graph"]);
    const p2 = await mk("clone-graph", "MEDIUM", ["Graph"]);
    const p3 = await mk("trapping-rain-water", "HARD", ["Array"]);
    const p4 = await mk("two-sum", "EASY", ["Array"]);
    const [u1] = await db.insert(userProblems).values({ userId: me.id, problemId: p1.id, solvedAt: at(3), mistakes: ["Off-by-one"] }).returning();
    await db.insert(userProblems).values([
      { userId: me.id, problemId: p2.id, solvedAt: at(3, 20), mistakes: ["Off-by-one"] },
      { userId: me.id, problemId: p3.id, solvedAt: at(5) },
      { userId: me.id, problemId: p4.id, solvedAt: at(-3) }, // previous week
    ]);
    await db.insert(reviews).values([
      { userId: me.id, userProblemId: u1.id, rating: "HARD", intervalDays: 1, reviewedAt: at(4) },
      { userId: me.id, userProblemId: u1.id, rating: "OK", intervalDays: 3, reviewedAt: at(6) },
    ]);
    await db.insert(focusSessions).values([{ userId: me.id, minutes: 25, startedAt: at(1) }, { userId: me.id, minutes: 50, startedAt: at(3) }]);
    await a.post("/api/plan").send({ date: addDay(start, 2), kind: "CUSTOM", title: "Read about graphs" }).expect(201);

    const r = (await a.get(`/api/report/weekly?start=${start}&startAt=${encodeURIComponent(startAt.toISOString())}&today=2026-12-05`).expect(200)).body;
    expect(r.week).toEqual({ start, end: "2026-12-06", isCurrent: true });
    expect(r.solved).toMatchObject({ total: 3, prevTotal: 1, easy: 0, medium: 2, hard: 1, byDay: [0, 0, 0, 2, 0, 1, 0], activeDays: 2 });
    expect(r.topics[0]).toEqual({ name: "Graphs", count: 2 });
    expect(r.mistakes).toEqual([{ tag: "Off-by-one", count: 2 }]);
    expect(r.revision).toMatchObject({ total: 2, hard: 1, ok: 1, easy: 0 });
    expect(r.focus).toMatchObject({ minutes: 75, sessions: 2, byDay: [0, 25, 0, 50, 0, 0, 0] });
    expect(r.plan).toEqual({ total: 1, done: 0 });
    expect(r.highlights.join(" ")).toContain("You solved 3 problems, 2 more than the week before.");
    expect(r.highlights.join(" ")).toContain("Your best day was Thursday with 2 problems.");
    expect(r.highlights.join(" ")).toContain("Hard one: trapping-rain-water");

    // A past week isn't "current" and has no current streak
    const past = (await a.get(`/api/report/weekly?start=2026-11-23&startAt=${encodeURIComponent(new Date(startAt.getTime() - 7 * 864e5).toISOString())}&today=2026-12-05`).expect(200)).body;
    expect(past.week.isCurrent).toBe(false);
    expect(past.streak.current).toBeNull();
    expect(past.solved.total).toBe(1);
    await a.get("/api/report/weekly?start=bad").expect(400);
  });
});

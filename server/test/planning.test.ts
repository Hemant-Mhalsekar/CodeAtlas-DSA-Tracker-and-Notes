import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { app, installFakeLeetCode, resetDb, signedInAgent } from "./helpers.js";

const today = new Date().toISOString().slice(0, 10);
const addDay = (d: string, n: number) => new Date(Date.parse(d + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const month = today.slice(0, 7);
const todayStart = today + "T00:00:00Z";

beforeEach(async () => {
  await resetDb();
  const lc = installFakeLeetCode();
  lc.questions["two-sum"] = { frontendId: "1", title: "Two Sum", slug: "two-sum", difficulty: "EASY", tags: ["Array", "Hash Table"] };
});

describe("planner", () => {
  it("adds, moves, completes and deletes tasks; solving a planned problem ticks it off", async () => {
    const a = await signedInAgent();
    const p = (await a.post("/api/plan").send({ date: today, kind: "PROBLEM", problemSlug: "two-sum" }).expect(201)).body;
    expect(p).toMatchObject({ title: "Two Sum", difficulty: "EASY", topic: "Arrays & Hashing", done: false, url: "https://leetcode.com/problems/two-sum/" });
    const custom = (await a.post("/api/plan").send({ date: today, kind: "CUSTOM", title: "Read about tries" }).expect(201)).body;
    await a.post("/api/plan").send({ date: today, kind: "CUSTOM" }).expect(400);

    await a.post("/api/problems").send({ leetcode: "two-sum" }).expect(201);
    const plan = (await a.get(`/api/plan?from=${today}&to=${today}`).expect(200)).body.items;
    expect(plan.find((i: { id: string }) => i.id === p.id)).toMatchObject({ done: true, autoDone: true });

    const moved = (await a.patch(`/api/plan/${custom.id}`).send({ date: addDay(today, 1), done: true }).expect(200)).body;
    expect(moved).toMatchObject({ date: addDay(today, 1), done: true });
    await a.delete(`/api/plan/${custom.id}`).expect(204);
    expect((await a.get(`/api/plan?from=${today}&to=${addDay(today, 6)}`)).body.items).toHaveLength(1);
    await a.get(`/api/plan?from=${today}&to=${addDay(today, 90)}`).expect(400);
  });

  it("auto-plans from interview focus topics with a daily revision slot", async () => {
    const a = await signedInAgent();
    const me = (await a.put("/api/me/interview").send({ date: addDay(today, 20), title: "Google onsite", focus: ["graphs", "not-a-topic"] }).expect(200)).body.user;
    expect(me.interview).toEqual({ date: addDay(today, 20), title: "Google onsite", focus: ["graphs"] });
    const r = (await a.post("/api/plan/auto").send({ from: today, days: 3, perDay: 2 }).expect(201)).body;
    expect(r.added).toBe(9);
    const items = (await a.get(`/api/plan?from=${today}&to=${addDay(today, 2)}`)).body.items;
    expect(items.filter((i: { kind: string }) => i.kind === "PROBLEM").every((i: { topic: string }) => i.topic === "Graphs")).toBe(true);
    // running it again doesn't double up
    expect((await a.post("/api/plan/auto").send({ from: today, days: 3, perDay: 2 }).expect(201)).body.added).toBe(0);
    // planning the following days skips problems already planned earlier
    await a.post("/api/plan/auto").send({ from: addDay(today, 3), days: 2, perDay: 2 }).expect(201);
    const later = (await a.get(`/api/plan?from=${addDay(today, 3)}&to=${addDay(today, 4)}`)).body.items;
    const earlier = new Set(items.map((i: { problemSlug: string | null }) => i.problemSlug).filter(Boolean));
    expect(later.some((i: { problemSlug: string | null }) => i.problemSlug && earlier.has(i.problemSlug))).toBe(false);
    const sugg = (await a.get(`/api/plan/suggestions?today=${today}`).expect(200)).body.items;
    const planned = new Set(items.map((i: { problemSlug: string }) => i.problemSlug));
    expect(sugg.every((s: { slug: string }) => !planned.has(s.slug))).toBe(true);
    await a.delete("/api/me/interview").expect(200);
  });
});

describe("goals", () => {
  it("tracks monthly progress by difficulty and topic", async () => {
    const a = await signedInAgent();
    await a.put("/api/goals").send({ month, kind: "TOTAL", target: 2 }).expect(200);
    await a.put("/api/goals").send({ month, kind: "EASY", target: 5 }).expect(200);
    await a.put("/api/goals").send({ month, kind: "TOPIC", topicId: "arrays-hashing", target: 1 }).expect(200);
    await a.put("/api/goals").send({ month, kind: "TOPIC", target: 1 }).expect(400);
    await a.put("/api/goals").send({ month, kind: "TOTAL", target: 3 }).expect(200); // update, not duplicate
    await a.post("/api/problems").send({ leetcode: "two-sum" }).expect(201);
    await a.post("/api/problems").send({ title: "Book DP", difficulty: "HARD" }).expect(201);
    const g = (await a.get(`/api/goals?month=${month}&today=${today}`).expect(200)).body.goals;
    expect(g.map((x: { kind: string; current: number; target: number }) => [x.kind, x.current, x.target])).toEqual([["TOTAL", 2, 3], ["EASY", 1, 5], ["TOPIC", 1, 1]]);
    expect(g[2].status).toBe("done");
    await a.delete(`/api/goals/${g[0].id}`).expect(204);
  });
});

describe("focus timer", () => {
  it("records sessions and reports today and this week", async () => {
    const a = await signedInAgent();
    const up = (await a.post("/api/problems").send({ leetcode: "two-sum" }).expect(201)).body;
    await a.post("/api/focus/sessions").send({ minutes: 25, startedAt: new Date().toISOString(), userProblemId: up.id }).expect(201);
    await a.post("/api/focus/sessions").send({ minutes: 25, startedAt: new Date().toISOString(), label: "Reading" }).expect(201);
    await a.post("/api/focus/sessions").send({ minutes: 0, startedAt: new Date().toISOString() }).expect(400);
    const b = await signedInAgent("bob");
    await b.post("/api/focus/sessions").send({ minutes: 25, startedAt: new Date().toISOString(), userProblemId: up.id }).expect(404);
    const s = (await a.get(`/api/focus/stats?todayStart=${todayStart}&weekStart=${addDay(today, -6)}T00:00:00Z`).expect(200)).body;
    expect(s).toMatchObject({ todayMinutes: 50, todaySessions: 2, weekMinutes: 50 });
    expect(s.topProblems).toEqual([{ title: "1. Two Sum", minutes: 25, userProblemId: up.id }]);
  });
});

describe("reminders", () => {
  it("lists revision due, plan left, streak risk, goal pace, interview and friend requests", async () => {
    const a = await signedInAgent();
    const b = await signedInAgent("bob");
    await b.post("/api/friends/requests").send({ username: "hemant" }).expect(201);
    const yesterday = new Date(Date.now() - 864e5).toISOString();
    await a.post("/api/problems").send({ title: "Old one", difficulty: "EASY", solvedAt: yesterday, status: "NEED_REVISION" }).expect(201);
    await a.post("/api/plan").send({ date: today, kind: "CUSTOM", title: "Mock interview" }).expect(201);
    await a.put("/api/me/interview").send({ date: addDay(today, 3), title: "Amazon OA" }).expect(200);
    const r = (await a.get(`/api/reminders?today=${today}&hour=21&todayStart=${todayStart}`).expect(200)).body.reminders;
    expect(r.map((x: { kind: string }) => x.kind)).toEqual(["revision", "plan", "streak", "interview", "friends"]);
    const morning = (await a.get(`/api/reminders?today=${today}&hour=9&todayStart=${todayStart}`)).body.reminders;
    expect(morning.map((x: { kind: string }) => x.kind)).not.toContain("streak");
  });
});

describe("public profile still works logged out", () => {
  it("isn't blocked by the planner routes", async () => {
    const b = await signedInAgent("bob");
    void b;
    await request(app).get("/api/users/bob").expect(200);
    await request(app).get("/api/plan?from=2026-01-01&to=2026-01-02").expect(401);
  });
});

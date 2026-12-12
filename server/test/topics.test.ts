import { beforeEach, describe, expect, it } from "vitest";
import { installFakeLeetCode, resetDb, signedInAgent } from "./helpers.js";
import { TOPIC_BY_ID } from "../src/data/topics.js";
import { trackProblems, weekOf, weeklyTopic } from "../src/services/topics.js";

beforeEach(async () => {
  await resetDb();
  installFakeLeetCode();
});

const solve = (agent: Awaited<ReturnType<typeof signedInAgent>>, slug: string, solvedAt = new Date().toISOString()) =>
  agent.post("/api/problems").send({ leetcode: slug, solvedAt }).expect(201);

describe("topic tracks", () => {
  it("orders a topic's NeetCode 150 problems Easy to Hard and tracks progress to the finish", async () => {
    const topic = TOPIC_BY_ID.get("two-pointers")!;
    const list = trackProblems(topic);
    expect(list.length).toBeGreaterThan(3);
    const order = { EASY: 0, MEDIUM: 1, HARD: 2 };
    expect(list.map((p) => order[p.difficulty])).toEqual([...list.map((p) => order[p.difficulty])].sort());

    const me = await signedInAgent("hemant");
    const all = (await me.get("/api/tracks").expect(200)).body.tracks;
    expect(all.find((t: { id: string }) => t.id === "two-pointers")).toMatchObject({ total: list.length, solved: 0, mine: null });

    const started = (await me.post("/api/tracks/two-pointers").send({ days: 14, today: "2026-12-12" }).expect(200)).body;
    expect(started.mine).toMatchObject({ deadline: "2026-12-26", completedAt: null });
    expect(started.nextSlug).toBe(list[0].slug);
    await me.post("/api/tracks/nope").send({}).expect(404);

    for (const p of list) await solve(me, p.slug);
    const done = (await me.get("/api/tracks/two-pointers").expect(200)).body;
    expect(done.solved).toBe(list.length);
    expect(done.mine.completedAt).toBeTruthy();
    expect(done.nextSlug).toBeNull();

    await me.delete("/api/tracks/two-pointers").expect(204);
    expect((await me.get("/api/tracks/two-pointers").expect(200)).body.mine).toBeNull();
  });
});

describe("weekly topic challenge", () => {
  it("picks one topic a week for everyone, in a fixed rotation", () => {
    const a = weeklyTopic("2026-12-07");
    const b = weeklyTopic("2026-12-14");
    expect(a.topic.id).not.toBe(b.topic.id);
    expect(weeklyTopic("2026-12-07").topic.id).toBe(a.topic.id);
    expect(weekOf(new Date("2026-12-13T23:59:00Z"))).toBe("2026-12-07");
    expect(weekOf(new Date("2026-12-14T00:00:00Z"))).toBe("2026-12-14");
  });

  it("counts this week's solves in the topic, ranks people who joined and awards the badge", async () => {
    const { topic, target } = weeklyTopic(weekOf());
    const list = trackProblems(topic);
    const me = await signedInAgent("hemant");
    const friend = await signedInAgent("asha");

    let w = (await me.get("/api/weekly-challenge").expect(200)).body;
    expect(w).toMatchObject({ topic: { id: topic.id }, target, joined: false, myCount: 0, participants: 0 });
    expect(w.suggestions.length).toBeGreaterThan(0);

    w = (await me.post("/api/weekly-challenge").send({ join: true }).expect(200)).body;
    expect(w).toMatchObject({ joined: true, participants: 1 });
    await friend.post("/api/weekly-challenge").send({ join: true }).expect(200);

    // Solves last month don't count; this week's do.
    await solve(me, list[0].slug, new Date(Date.now() - 40 * 86_400_000).toISOString());
    for (const p of list.slice(1, 1 + target)) await solve(me, p.slug);
    await solve(friend, list[1].slug);

    w = (await me.get("/api/weekly-challenge").expect(200)).body;
    expect(w.myCount).toBe(target);
    expect(w.finishers).toBe(1);
    expect(w.leaderboard.map((r: { username: string; count: number }) => [r.username, r.count])).toEqual([["hemant", target], ["asha", 1]]);

    const badges = (await me.get("/api/achievements").expect(200)).body;
    const weekly = (badges.items ?? badges.achievements ?? []).find((a: { id: string }) => a.id === "weekly-1");
    expect(weekly?.earnedAt ?? weekly?.earned).toBeTruthy();

    await friend.post("/api/weekly-challenge").send({ join: false }).expect(200);
    expect((await me.get("/api/weekly-challenge").expect(200)).body.participants).toBe(1);
  });
});

describe("home-screen widget", () => {
  it("returns cards due, streak and today's plan", async () => {
    const me = await signedInAgent("hemant");
    const today = new Date().toISOString().slice(0, 10);
    await me.post("/api/plan").send({ date: today, kind: "PROBLEM", title: "Two Sum", problemSlug: "two-sum" }).expect(201);
    const w = (await me.get(`/api/stats/widget?today=${today}`).expect(200)).body;
    expect(w).toMatchObject({ due: 0, planDone: 0, planTotal: 1, next: "Two Sum" });
    expect(typeof w.streak).toBe("number");
  });
});

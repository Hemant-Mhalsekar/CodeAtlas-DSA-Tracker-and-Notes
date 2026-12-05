import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "../src/db/index.js";
import { challenges, problems, userProblems, users } from "../src/db/schema.js";
import { installFakeLeetCode, resetDb, signedInAgent } from "./helpers.js";
import type request from "supertest";

beforeEach(async () => {
  await resetDb();
  installFakeLeetCode();
});

type Agent = ReturnType<typeof request.agent>;
async function befriend(a: Agent, b: Agent, bName: string) {
  const r = (await a.post("/api/friends/requests").send({ username: bName }).expect(201)).body;
  await b.post(`/api/friends/requests/${r.requestId}/accept`).expect(200);
}
const uid = async (username: string) => (await db.query.users.findFirst({ where: eq(users.username, username) }))!.id;
let n = 0;
async function solve(username: string, difficulty: "EASY" | "MEDIUM" | "HARD", at: Date, tags = ["Array"]) {
  const slug = `p-${++n}`;
  const [p] = await db.insert(problems).values({ slug, title: `Problem ${n}`, difficulty, tags }).returning();
  await db.insert(userProblems).values({ userId: await uid(username), problemId: p.id, solvedAt: at });
}

describe("challenges", () => {
  it("create → invite friends → accept → progress and winner", async () => {
    const a = await signedInAgent("alice");
    const b = await signedInAgent("bob");
    const c = await signedInAgent("carol");
    const d = await signedInAgent("dave");
    await befriend(a, b, "bob");
    await befriend(a, c, "carol");

    // only friends can be invited
    await a.post("/api/challenges").send({ kind: "MEDIUM", target: 2, startsAt: new Date(Date.now() - 3600e3), days: 7, invite: ["dave"] }).expect(400);

    const startsAt = new Date(Date.now() - 2 * 864e5);
    const ch = (await a.post("/api/challenges").send({ kind: "MEDIUM", target: 2, startsAt, days: 7, invite: ["bob", "Carol"] }).expect(201)).body;
    expect(ch).toMatchObject({ title: "2 Medium problems in 7 days", status: "active", myStatus: "JOINED", isCreator: true });
    expect(ch.members).toHaveLength(1);
    expect(ch.invited.map((m: { username: string }) => m.username).sort()).toEqual(["bob", "carol"]);

    // bob sees an invite (also as a reminder), dave can't see it at all
    const bobList = (await b.get("/api/challenges").expect(200)).body;
    expect(bobList.invites).toHaveLength(1);
    const rem = (await b.get(`/api/reminders?today=2026-12-06&hour=10&todayStart=${new Date().toISOString()}`).expect(200)).body.reminders;
    expect(rem.some((r: { kind: string; title: string }) => r.kind === "challenge" && r.title === "alice challenged you")).toBe(true);
    await d.get(`/api/challenges/${ch.id}`).expect(404);

    await b.post(`/api/challenges/${ch.id}/respond`).send({ accept: true }).expect(200);
    await c.post(`/api/challenges/${ch.id}/respond`).send({ accept: false }).expect(200);
    await c.post(`/api/challenges/${ch.id}/respond`).send({ accept: true }).expect(404); // declined: gone

    // solves: before the window and the wrong difficulty don't count
    const h = (hoursAgo: number) => new Date(Date.now() - hoursAgo * 3600e3);
    await solve("alice", "MEDIUM", new Date(startsAt.getTime() - 3600e3));
    await solve("alice", "EASY", h(30));
    await solve("alice", "MEDIUM", h(20));
    await solve("bob", "MEDIUM", h(25));
    await solve("bob", "MEDIUM", h(10)); // bob reaches 2 first
    await solve("alice", "MEDIUM", h(5));

    const got = (await a.get(`/api/challenges/${ch.id}`).expect(200)).body;
    expect(got.members.map((m: { username: string; count: number; rank: number; winner: boolean }) => [m.username, m.count, m.rank, m.winner]))
      .toEqual([["bob", 2, 1, true], ["alice", 2, 2, false]]);
    expect(got.invited).toEqual([]);
    expect(got.recent).toHaveLength(4);

    // a solo challenge alongside doesn't pick up bob's solves
    const solo = (await a.post("/api/challenges").send({ kind: "MEDIUM", target: 5, startsAt, days: 7 }).expect(201)).body;
    expect(solo.members.map((m: { username: string; count: number }) => [m.username, m.count])).toEqual([["alice", 2]]);
    expect(solo.recent.every((r: { me: boolean }) => r.me)).toBe(true);
    expect((await a.get("/api/challenges").expect(200)).body.active).toHaveLength(2);

    // members can't cancel, the creator can't leave
    await b.delete(`/api/challenges/${ch.id}`).expect(403);
    await a.post(`/api/challenges/${ch.id}/leave`).expect(400);
    await b.post(`/api/challenges/${ch.id}/leave`).expect(200);
    expect((await b.get("/api/challenges")).body.active).toEqual([]);
    await a.delete(`/api/challenges/${ch.id}`).expect(200);
    expect((await a.get("/api/challenges")).body.active.map((c: { id: string }) => c.id)).toEqual([solo.id]);
  });

  it("topic challenges, finished ties and limits", async () => {
    const a = await signedInAgent("alice");
    const b = await signedInAgent("bob");
    await befriend(a, b, "bob");
    await a.post("/api/challenges").send({ kind: "TOPIC", target: 3, startsAt: new Date(), days: 3 }).expect(400);
    await a.post("/api/challenges").send({ kind: "TOTAL", target: 3, startsAt: new Date(Date.now() - 6 * 864e5), days: 3 }).expect(400); // already over
    const created = (await a.post("/api/challenges").send({ kind: "TOPIC", topicId: "graphs", target: 5, startsAt: new Date(Date.now() - 864e5), days: 3, invite: ["bob"] }).expect(201)).body;
    expect(created.title).toBe("5 Graphs problems in 3 days");
    // move it into the past
    const startsAt = new Date(Date.now() - 10 * 864e5);
    await db.update(challenges).set({ startsAt, endsAt: new Date(startsAt.getTime() + 3 * 864e5) }).where(eq(challenges.id, created.id));
    const ch = (await a.get(`/api/challenges/${created.id}`)).body;
    expect(ch.status).toBe("finished");
    await b.post(`/api/challenges/${ch.id}/respond`).send({ accept: true }).expect(400); // ended

    const fin = (await a.get("/api/challenges")).body;
    expect(fin.finished).toHaveLength(1);
    expect(fin.finished[0].members[0].winner).toBe(false); // nobody solved anything

    await solve("alice", "MEDIUM", new Date(startsAt.getTime() + 864e5), ["Graph"]);
    await solve("alice", "MEDIUM", new Date(startsAt.getTime() + 864e5), ["Array"]); // not a graph problem
    const again = (await a.get(`/api/challenges/${ch.id}`)).body;
    expect(again.members[0]).toMatchObject({ username: "alice", count: 1, winner: true });

    for (let i = 0; i < 4; i++) await a.post("/api/challenges").send({ kind: "TOTAL", target: 5, startsAt: new Date(), days: 7 }).expect(201);
    await a.post("/api/challenges").send({ kind: "TOTAL", target: 5, startsAt: new Date(), days: 7 }).expect(201);
    await a.post("/api/challenges").send({ kind: "TOTAL", target: 5, startsAt: new Date(), days: 7 }).expect(400);
  });
});

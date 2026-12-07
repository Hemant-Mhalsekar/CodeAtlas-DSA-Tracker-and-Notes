import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";
import { db } from "../src/db/index.js";
import { users } from "../src/db/schema.js";
import { cleanupDemoUsers } from "../src/services/demo.js";
import { app, installFakeLeetCode, resetDb, signedInAgent } from "./helpers.js";

beforeEach(async () => {
  await resetDb();
  installFakeLeetCode();
});

const startDemo = async () => {
  const agent = request.agent(app);
  const res = await agent.post("/api/auth/demo").expect(201);
  return { agent, user: res.body.user };
};

describe("demo accounts", () => {
  it("creates a private sandbox full of sample data and logs the visitor in", async () => {
    const { agent, user } = await startDemo();
    expect(user).toMatchObject({ isDemo: true, displayName: "Demo Coder", leetcodeVerified: true });
    expect(user.username).toMatch(/^demo_[0-9a-f]{8}$/);
    expect(Date.parse(user.demoExpiresAt) - Date.now()).toBeGreaterThan(23 * 3600e3);
    expect((await agent.get("/api/auth/me").expect(200)).body.user.id).toBe(user.id);

    const dash = (await agent.get("/api/stats/dashboard").expect(200)).body;
    expect(dash.totals.total).toBeGreaterThan(200);
    const friends = (await agent.get("/api/friends").expect(200)).body;
    expect(friends.friends.map((f: { displayName: string }) => f.displayName).sort()).toEqual(["Aditya", "Priya", "Rahul"]);
    expect(friends.incoming).toHaveLength(1);
    expect((await agent.get("/api/challenges").expect(200)).body.invites).toHaveLength(1);
    expect((await agent.get("/api/mocks").expect(200)).body.history).toHaveLength(6);
    expect((await agent.get("/api/revision/queue").expect(200)).body.due.length).toBe(3);

    // Two visitors never share data
    const second = await startDemo();
    expect(second.user.id).not.toBe(user.id);
    const theirs = (await second.agent.get("/api/friends")).body.friends.map((f: { id: string }) => f.id);
    expect(theirs.some((id: string) => friends.friends.some((f: { id: string }) => f.id === id))).toBe(false);
  });

  it("blocks actions that reach the real world, but allows normal use", async () => {
    const { agent } = await startDemo();
    for (const [method, path, body] of [
      ["post", "/api/leetcode/link", { username: "someone" }],
      ["post", "/api/leetcode/sync", {}],
      ["delete", "/api/leetcode/link", {}],
      ["post", "/api/extension/token", {}],
      ["put", "/api/notifications", { reminderEmail: true }],
      ["post", "/api/notifications/test", { channel: "email" }],
    ] as const) {
      const r = await agent[method](path).send(body);
      expect([path, r.status, r.body.code]).toEqual([path, 403, "demo_restricted"]);
    }
    const p = (await agent.get("/api/problems?q=two").expect(200)).body.items[0];
    expect((await agent.put(`/api/problems/${p.id}/share`).send({ mode: "PUBLIC" }).expect(403)).body.code).toBe("demo_restricted");
    await agent.put(`/api/problems/${p.id}/share`).send({ mode: "FRIENDS" }).expect(200);
    await agent.patch(`/api/problems/${p.id}`).send({ notes: "trying the demo" }).expect(200);
    await agent.put("/api/notifications").send({ reminderHour: 8 }).expect(200);
  });

  it("keeps demo and real accounts apart", async () => {
    const real = await signedInAgent("alice");
    const { agent, user } = await startDemo();
    // real users can't find, view or add demo users, and demo users can't add real ones
    expect((await real.get("/api/users/search?q=demo").expect(200)).body.users).toEqual([]);
    await real.get(`/api/users/${user.username}`).expect(404);
    await request(app).get(`/api/users/${user.username}`).expect(404);
    await real.post("/api/friends/requests").send({ username: user.username }).expect(404);
    expect((await agent.post("/api/friends/requests").send({ username: "alice" }).expect(403)).body.code).toBe("demo_restricted");
    // demo users never appear on the global leaderboard
    const board = (await real.get("/api/leaderboard?scope=global&period=all").expect(200)).body;
    expect(JSON.stringify(board)).not.toContain(user.username);
    // the demo user can see its sample friends' profiles
    const friend = (await agent.get("/api/friends")).body.friends[0];
    await agent.get(`/api/users/${friend.username}`).expect(200);
  });

  it("deletes expired sandboxes with everything in them", async () => {
    const { user } = await startDemo();
    const before = await db.select().from(users).where(eq(users.isDemo, true));
    expect(before).toHaveLength(5); // the visitor + 4 sample friends
    expect(await cleanupDemoUsers(new Date())).toBe(0);
    expect(await cleanupDemoUsers(new Date(Date.now() + 25 * 3600e3))).toBe(5);
    expect(await db.query.users.findFirst({ where: eq(users.id, user.id) })).toBeUndefined();
  });
});

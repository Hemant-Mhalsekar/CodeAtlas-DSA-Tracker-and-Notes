import { beforeEach, describe, expect, it } from "vitest";
import { installFakeLeetCode, profile, resetDb, signedInAgent } from "./helpers.js";

beforeEach(async () => {
  await resetDb();
  installFakeLeetCode();
});

async function three() {
  const a = await signedInAgent("alice");
  const b = await signedInAgent("bob");
  const c = await signedInAgent("carol");
  return { a, b, c };
}

describe("friends", () => {
  it("search → request → accept → friends list with stats", async () => {
    const { a, b } = await three();
    const found = (await a.get("/api/users/search?q=bo").expect(200)).body.users;
    expect(found.map((u: { username: string }) => u.username)).toEqual(["bob"]);
    expect(found[0].relation.status).toBe("none");

    const sent = (await a.post("/api/friends/requests").send({ username: "BOB" }).expect(201)).body;
    expect((await a.get("/api/users/search?q=bob")).body.users[0].relation.status).toBe("outgoing");
    await a.post("/api/friends/requests").send({ username: "bob" }).expect(409);

    const inbox = (await b.get("/api/friends").expect(200)).body;
    expect(inbox.incoming).toHaveLength(1);
    expect(inbox.incoming[0].user.username).toBe("alice");
    await a.post(`/api/friends/requests/${sent.requestId}/accept`).expect(404); // only the receiver can accept
    await b.post(`/api/friends/requests/${sent.requestId}/accept`).expect(200);

    await b.post("/api/problems").send({ title: "Two Sum", difficulty: "EASY" }).expect(201);
    const list = (await a.get("/api/friends").expect(200)).body;
    expect(list.friends).toHaveLength(1);
    expect(list.friends[0]).toMatchObject({ username: "bob", summary: { totalSolved: 1, thisWeek: 1, currentStreak: 1 } });
  });

  it("a request back to someone who asked you becomes a friendship", async () => {
    const { a, b } = await three();
    await a.post("/api/friends/requests").send({ username: "bob" }).expect(201);
    const r = (await b.post("/api/friends/requests").send({ username: "alice" }).expect(200)).body;
    expect(r.status).toBe("friends");
  });

  it("decline, cancel and unfriend", async () => {
    const { a, b, c } = await three();
    const r1 = (await a.post("/api/friends/requests").send({ username: "bob" })).body;
    await b.post(`/api/friends/requests/${r1.requestId}/decline`).expect(200);
    expect((await a.get("/api/friends")).body.outgoing).toHaveLength(0);
    // can ask again later
    const r2 = (await a.post("/api/friends/requests").send({ username: "bob" }).expect(201)).body;
    await a.delete(`/api/friends/${r2.requestId}`).expect(204); // cancel
    const r3 = (await a.post("/api/friends/requests").send({ username: "carol" })).body;
    await c.post(`/api/friends/requests/${r3.requestId}/accept`).expect(200);
    await c.delete(`/api/friends/${r3.requestId}`).expect(204); // unfriend
    expect((await a.get("/api/friends")).body.friends).toHaveLength(0);
    await a.post("/api/friends/requests").send({ username: "alice" }).expect(400);
    await a.post("/api/friends/requests").send({ username: "nobody" }).expect(404);
  });
});

describe("activity, profiles, privacy", () => {
  it("shows friends' recent solves, marks ones you solved, respects shareActivity", async () => {
    const { a, b } = await three();
    const r = (await a.post("/api/friends/requests").send({ username: "bob" })).body;
    await b.post(`/api/friends/requests/${r.requestId}/accept`);
    await b.post("/api/problems").send({ title: "Two Sum", difficulty: "EASY" }).expect(201);
    await b.post("/api/problems").send({ title: "LRU Cache", difficulty: "MEDIUM" }).expect(201);
    await a.post("/api/problems").send({ title: "Two Sum", difficulty: "EASY" }).expect(201);

    const feed = (await a.get("/api/friends/activity").expect(200)).body.items;
    expect(feed).toHaveLength(2);
    expect(feed.find((i: { title: string }) => i.title === "Two Sum").youSolved).toBe(true);
    expect(feed[0].user.username).toBe("bob");

    await b.patch("/api/me").send({ shareActivity: false }).expect(200);
    expect((await a.get("/api/friends/activity")).body.items).toHaveLength(0);
  });

  it("public profiles, and private ones only for friends", async () => {
    const { a, b } = await three();
    await b.post("/api/problems").send({ title: "Two Sum", difficulty: "EASY", tags: ["Array"] }).expect(201);
    const p = (await a.get("/api/users/bob").expect(200)).body;
    expect(p.user.username).toBe("bob");
    expect(p.summary.totalSolved).toBe(1);
    expect(p.heatmap.length).toBeGreaterThan(360);
    expect(p.topTags).toEqual([{ tag: "Array", count: 1 }]);
    expect(p.recent).toHaveLength(1);
    expect(p.user.passwordHash).toBeUndefined();
    expect(p.user.email).toBeUndefined();

    await b.patch("/api/me").send({ profilePublic: false }).expect(200);
    const blocked = await a.get("/api/users/bob");
    expect(blocked.status).toBe(403);
    const r = (await a.post("/api/friends/requests").send({ username: "bob" })).body;
    await b.post(`/api/friends/requests/${r.requestId}/accept`);
    await a.get("/api/users/bob").expect(200);
    await a.get("/api/users/ghost").expect(404);
  });
});

describe("leaderboards", () => {
  it("friends board ranks you with your friends; global needs a verified LeetCode account", async () => {
    const lc = installFakeLeetCode();
    const { a, b, c } = await three();
    for (const [agent, name] of [[a, "alice_lc"], [b, "bob_lc"]] as const) {
      lc.profiles[name] = profile(name, { solved: { total: name === "bob_lc" ? 300 : 120, easy: 0, medium: 0, hard: 0 } });
      lc.profiles[name].solved = { total: name === "bob_lc" ? 300 : 120, easy: 100, medium: name === "bob_lc" ? 200 : 20, hard: 0 };
      const { body } = await agent.post("/api/leetcode/link").send({ username: name }).expect(200);
      lc.profiles[name].aboutMe = body.token;
      await agent.post("/api/leetcode/verify").expect(200);
    }
    await c.post("/api/problems").send({ title: "Two Sum", difficulty: "EASY" }); // carol: unverified

    const global = (await a.get("/api/leaderboard?scope=global&period=all").expect(200)).body;
    expect(global.rows.map((r: { user: { username: string }; solved: number }) => [r.user.username, r.solved])).toEqual([["bob", 300], ["alice", 120]]);
    expect(global.eligible).toBe(true);
    expect((await c.get("/api/leaderboard?scope=global").expect(200)).body.eligible).toBe(false);

    const r = (await a.post("/api/friends/requests").send({ username: "carol" })).body;
    await c.post(`/api/friends/requests/${r.requestId}/accept`);
    const friendsWeek = (await a.get("/api/leaderboard?scope=friends&period=week").expect(200)).body;
    expect(friendsWeek.rows.map((x: { user: { username: string }; solved: number; rank: number }) => [x.user.username, x.solved, x.rank])).toEqual([["carol", 1, 1], ["alice", 0, 2]]);
    expect(friendsWeek.rows.find((x: { isMe: boolean }) => x.isMe).user.username).toBe("alice");

    // Hiding your profile removes you from the global board.
    await b.patch("/api/me").send({ profilePublic: false });
    expect((await a.get("/api/leaderboard?scope=global&period=all")).body.rows).toHaveLength(1);
  });
});

describe("public profile without login", () => {
  it("is visible to logged-out visitors when public, and hidden when private", async () => {
    const { default: request } = await import("supertest");
    const { app } = await import("./helpers.js");
    const b = await signedInAgent("bob");
    await b.post("/api/problems").send({ title: "Two Sum", difficulty: "EASY" }).expect(201);
    const p = (await request(app).get("/api/users/bob").expect(200)).body;
    expect(p.relation.status).toBe("none");
    expect(p.summary.totalSolved).toBe(1);
    await b.patch("/api/me").send({ profilePublic: false }).expect(200);
    await request(app).get("/api/users/bob").expect(403);
    await request(app).get("/api/friends").expect(401);
    await request(app).get("/api/users/search?q=bob").expect(401);
  });
});

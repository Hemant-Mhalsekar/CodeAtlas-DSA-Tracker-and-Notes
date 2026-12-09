import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { app, day, installFakeLeetCode, profile, resetDb, signedInAgent, type FakeLeetCode } from "./helpers.js";

let lc: FakeLeetCode;

beforeEach(async () => {
  await resetDb();
  lc = installFakeLeetCode();
  lc.questions["two-sum"] = { frontendId: "1", title: "Two Sum", slug: "two-sum", difficulty: "EASY", tags: ["Array", "Hash Table"] };
  lc.questions["lru-cache"] = { frontendId: "146", title: "LRU Cache", slug: "lru-cache", difficulty: "MEDIUM", tags: ["Design", "Hash Table", "Linked List"] };
});

describe("auth", () => {
  it("signs up, reads the session, logs out", async () => {
    const agent = await signedInAgent();
    const me = await agent.get("/api/auth/me").expect(200);
    expect(me.body.user).toMatchObject({ username: "hemant", email: "hemant@example.com", hasPassword: true });
    expect(me.body.user.passwordHash).toBeUndefined();
    await agent.post("/api/auth/logout").expect(204);
    await agent.get("/api/auth/me").expect(401);
  });

  it("rejects duplicates and bad input with clear messages", async () => {
    await signedInAgent();
    const dup = await request(app).post("/api/auth/signup").send({ email: "HEMANT@example.com", password: "password123", username: "other" });
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe("email_taken");
    const bad = await request(app).post("/api/auth/signup").send({ email: "nope", password: "short", username: "a" });
    expect(bad.status).toBe(400);
    expect(Object.keys(bad.body.fields)).toEqual(expect.arrayContaining(["email", "password", "username"]));
  });

  it("logs in with the right password only", async () => {
    await signedInAgent();
    await request(app).post("/api/auth/login").send({ email: "hemant@example.com", password: "wrong-pass" }).expect(401);
    const ok = await request(app).post("/api/auth/login").send({ email: "Hemant@Example.com", password: "password123" }).expect(200);
    expect(ok.headers["set-cookie"]?.[0]).toMatch(/ca_session=.*HttpOnly/);
  });

  it("protects private routes", async () => {
    await request(app).get("/api/problems").expect(401);
    await request(app).get("/api/stats/dashboard").expect(401);
  });
});

describe("leetcode linking", () => {
  it("links, syncs recent solves, and verifies via the profile summary", async () => {
    lc.profiles.hemant = profile("Hemant_M", { calendar: { [day("2026-12-03")]: 2, [day("2026-12-04")]: 1 } });
    lc.recent.hemant_m = [
      { title: "Two Sum", slug: "two-sum", timestamp: day("2026-12-04") + 3600 },
      { title: "Two Sum", slug: "two-sum", timestamp: day("2026-12-03") + 3600 },
      { title: "LRU Cache", slug: "lru-cache", timestamp: day("2026-12-03") + 7200 },
    ];
    const agent = await signedInAgent();

    const link = await agent.post("/api/leetcode/link").send({ username: "https://leetcode.com/u/hemant_m/" }).expect(200);
    expect(link.body.user).toMatchObject({ leetcodeUsername: "Hemant_M", leetcodeVerified: false });
    expect(link.body.token).toMatch(/^codeatlas-[0-9a-f]{8}$/);
    expect(link.body.sync.added).toBe(2);

    const list = await agent.get("/api/problems").expect(200);
    expect(list.body.total).toBe(2);
    const twoSum = list.body.items.find((i: { problem: { slug: string } }) => i.problem.slug === "two-sum");
    expect(new Date(twoSum.solvedAt).toISOString()).toBe("2026-12-03T01:00:00.000Z"); // earliest accept kept

    await agent.post("/api/leetcode/verify").expect(400);
    lc.profiles.hemant.aboutMe = `DSA grinder ${link.body.token}`;
    const verified = await agent.post("/api/leetcode/verify").expect(200);
    expect(verified.body.user.leetcodeVerified).toBe(true);
  });

  it("stops a second account from claiming a verified username", async () => {
    lc.profiles.a = profile("taken_user");
    const first = await signedInAgent("first");
    const { body } = await first.post("/api/leetcode/link").send({ username: "taken_user" });
    lc.profiles.a.aboutMe = body.token;
    await first.post("/api/leetcode/verify").expect(200);

    const second = await signedInAgent("second");
    const res = await second.post("/api/leetcode/link").send({ username: "taken_user" });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("leetcode_taken");
  });

  it("reports unknown usernames", async () => {
    const agent = await signedInAgent();
    const res = await agent.post("/api/leetcode/link").send({ username: "ghost" });
    expect(res.status).toBe(404);
  });

  it("does not resync within a minute", async () => {
    lc.profiles.x = profile("someone");
    const agent = await signedInAgent();
    await agent.post("/api/leetcode/link").send({ username: "someone" }).expect(200);
    const res = await agent.post("/api/leetcode/sync");
    expect(res.status).toBe(429);
  });
});

describe("problems", () => {
  it("logs LeetCode and manual problems, filters, updates and deletes", async () => {
    const agent = await signedInAgent();
    await agent.post("/api/problems").send({ leetcode: "https://leetcode.com/problems/lru-cache/description/" }).expect(201);
    const manual = await agent.post("/api/problems").send({
      title: "Aggressive Cows", difficulty: "HARD", tags: ["Binary Search"], source: "OTHER", status: "HARD_CONCEPT",
    }).expect(201);
    expect(manual.body.problem).toMatchObject({ source: "OTHER", slug: "other-aggressive-cows" });

    const dup = await agent.post("/api/problems").send({ leetcode: "lru-cache" });
    expect(dup.status).toBe(409);

    expect((await agent.get("/api/problems?difficulty=HARD").expect(200)).body.total).toBe(1);
    expect((await agent.get("/api/problems?tag=Design").expect(200)).body.items[0].problem.title).toBe("LRU Cache");
    expect((await agent.get("/api/problems?q=cows").expect(200)).body.total).toBe(1);
    expect((await agent.get("/api/problems").expect(200)).body.tags).toEqual(["Binary Search", "Design", "Hash Table", "Linked List"]);

    const patched = await agent.patch(`/api/problems/${manual.body.id}`).send({ favorite: true, notes: "Binary search on the answer." }).expect(200);
    expect(patched.body).toMatchObject({ favorite: true, notes: "Binary search on the answer." });
    expect((await agent.get("/api/problems?q=answer").expect(200)).body.total).toBe(1);

    await agent.delete(`/api/problems/${manual.body.id}`).expect(204);
    await agent.get(`/api/problems/${manual.body.id}`).expect(404);
  });

  it("keeps each user's list private", async () => {
    const a = await signedInAgent("alice");
    const created = await a.post("/api/problems").send({ leetcode: "two-sum" }).expect(201);
    const b = await signedInAgent("bob");
    await b.get(`/api/problems/${created.body.id}`).expect(404);
    await b.patch(`/api/problems/${created.body.id}`).send({ favorite: true }).expect(404);
    expect((await b.get("/api/problems").expect(200)).body.total).toBe(0);
  });
});

describe("dashboard", () => {
  it("combines LeetCode totals with problems logged elsewhere", async () => {
    const today = new Date().toISOString().slice(0, 10);
    lc.profiles.d = profile("dash_user", { solved: { total: 100, easy: 40, medium: 50, hard: 10 }, calendar: { [day(today)]: 3 } });
    const agent = await signedInAgent();
    await agent.post("/api/leetcode/link").send({ username: "dash_user" }).expect(200);
    await agent.post("/api/problems").send({ title: "Book problem", difficulty: "MEDIUM" }).expect(201);

    const { body } = await agent.get("/api/stats/dashboard").expect(200);
    expect(body.totals).toEqual({ total: 101, easy: 40, medium: 51, hard: 10 });
    expect(body.streaks.current).toBe(1);
    expect(body.heatmap.at(-1)).toEqual({ date: today, count: 4 });
    expect(body.week).toHaveLength(7);
    expect(body.thisWeek).toBe(1);
    expect(body.recent[0].title).toBe("Book problem");
  });

  it("works with no LeetCode account linked", async () => {
    const agent = await signedInAgent();
    await agent.post("/api/problems").send({ title: "Two Sum", difficulty: "EASY" }).expect(201);
    const { body } = await agent.get("/api/stats/dashboard").expect(200);
    expect(body.totals.total).toBe(1);
    expect(body.leetcode).toBeNull();
  });
});

describe("internal sync endpoint", () => {
  it("needs the shared secret", async () => {
    await request(app).post("/api/internal/sync-all").expect(401);
    await request(app).post("/api/internal/sync-all").set("Authorization", "Bearer wrong-secret").expect(401);
    const ok = await request(app).post("/api/internal/sync-all").set("Authorization", "Bearer test-cron-secret").expect(202);
    expect(ok.body.started).toBe(true);
  });
});

describe("logging by problem number", () => {
  it("finds problems already in the catalog by their number", async () => {
    const first = await signedInAgent("hemant");
    const lru = (await first.post("/api/problems").send({ leetcode: "lru-cache" }).expect(201)).body;
    expect(lru.problem.frontendId).toBeTruthy();

    const other = await signedInAgent("asha");
    const byNumber = await other.post("/api/problems").send({ leetcode: `#${lru.problem.frontendId}`, status: "NEED_REVISION" }).expect(201);
    expect(byNumber.body.problem.slug).toBe("lru-cache");
    // Not logged by anyone yet, but in the company-list catalog (#21 Merge Two Sorted Lists).
    const fromCatalog = await other.post("/api/problems").send({ leetcode: "21" }).expect(201);
    expect(fromCatalog.body.problem).toMatchObject({ slug: "merge-two-sorted-lists", title: "Merge Two Sorted Lists" });
    const missing = await other.post("/api/problems").send({ leetcode: "99999" }).expect(400);
    expect(missing.body.code).toBe("unknown_problem_number");
  });
});

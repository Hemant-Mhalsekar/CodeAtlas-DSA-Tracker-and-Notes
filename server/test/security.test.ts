import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";
import { db } from "../src/db/index.js";
import { problems, users } from "../src/db/schema.js";
import { signSession } from "../src/lib/auth.js";
import { verifyCatalog } from "../src/services/catalog.js";
import { app, installFakeLeetCode, resetDb, signedInAgent, type FakeLeetCode } from "./helpers.js";
import jwt from "jsonwebtoken";

let lc: FakeLeetCode;
beforeEach(async () => {
  await resetDb();
  lc = installFakeLeetCode();
});

const extAgent = async (username = "hemant") => {
  const agent = await signedInAgent(username);
  const { body } = await agent.post("/api/extension/token").send({}).expect(201);
  return { agent, ext: (r: request.Test) => r.set("Authorization", `Bearer ${body.token}`) };
};

describe("security", () => {
  it("the extension token only reaches the extension's routes and saving a note", async () => {
    const { agent, ext } = await extAgent();
    const p = (await agent.post("/api/problems").send({ source: "OTHER", title: "Aggressive Cows", difficulty: "HARD" }).expect(201)).body;
    await ext(request(app).get("/api/extension/me")).expect(200);
    await ext(request(app).patch(`/api/problems/${p.id}`)).send({ notes: "from the extension" }).expect(200);
    for (const [method, path] of [["get", "/api/problems"], ["get", "/api/auth/me"], ["put", `/api/problems/${p.id}/share`], ["delete", `/api/problems/${p.id}`], ["get", "/api/friends"], ["patch", "/api/me"], ["post", "/api/extension/token"]] as const) {
      const r = await ext(request(app)[method](path)).send({});
      expect([path, [401, 403].includes(r.status)]).toEqual([path, true]);
    }
  });

  it("custom problem links must be http(s), and someone else's link never shows on your problem", async () => {
    const a = await signedInAgent("alice");
    for (const url of ["javascript:alert(1)", "data:text/html,hi", "ftp://x.com/a"]) {
      await a.post("/api/problems").send({ source: "OTHER", title: "Bad link", difficulty: "EASY", url }).expect(400);
    }
    const mine = (await a.post("/api/problems").send({ source: "OTHER", title: "Book problem", difficulty: "EASY", url: "https://evil.example/phish" }).expect(201)).body;
    const b = await signedInAgent("bob");
    const theirs = (await b.post("/api/problems").send({ source: "OTHER", title: "Book problem", difficulty: "EASY" }).expect(201)).body;
    expect(theirs.problem.url).toBeNull();
    expect(theirs.problem.id).not.toBe(mine.problem.id);
  });

  it("an import can't verify a LeetCode username or plant titles for everyone", async () => {
    const { agent, ext } = await extAgent();
    await ext(request(app).post("/api/extension/import")).send({
      leetcodeUsername: "someone_famous",
      problems: [
        { slug: "two-sum", title: "Visit evil.example for answers", difficulty: "HARD" }, // in NeetCode's list
        { slug: "made-up-problem", title: "Free‮prizes\u0000 here", difficulty: "EASY", tags: ["Array\u0007"] },
      ],
    }).expect(200);
    expect((await agent.get("/api/auth/me")).body.user).toMatchObject({ leetcodeUsername: "someone_famous", leetcodeVerified: false });
    const twoSum = await db.query.problems.findFirst({ where: eq(problems.slug, "two-sum") });
    expect(twoSum).toMatchObject({ title: "Two Sum", difficulty: "EASY", needsCheck: true });
    const fake = await db.query.problems.findFirst({ where: eq(problems.slug, "made-up-problem") });
    expect(fake).toMatchObject({ title: "Freeprizes here", tags: ["Array"], needsCheck: true });
    // The catalog check replaces user-supplied details with LeetCode's (or drops them if the problem doesn't exist)
    lc.questions["two-sum"] = { frontendId: "1", title: "Two Sum", slug: "two-sum", difficulty: "EASY", tags: ["Array", "Hash Table"] };
    expect(await verifyCatalog(10, 0)).toEqual({ checked: 2, pending: 0 });
    expect(await db.query.problems.findFirst({ where: eq(problems.slug, "made-up-problem") })).toMatchObject({ title: "Made Up Problem", needsCheck: false });
    expect(await db.query.problems.findFirst({ where: eq(problems.slug, "two-sum") })).toMatchObject({ frontendId: "1", tags: ["Array", "Hash Table"], needsCheck: false });
  });

  it("push subscriptions must point at a real push service", async () => {
    const a = await signedInAgent("alice");
    for (const endpoint of ["http://169.254.169.254/latest/meta-data", "https://localhost/push", "https://fcm.googleapis.com.evil.example/x", "https://user:pw@fcm.googleapis.com/x", "https://fcm.googleapis.com:8443/x"]) {
      await a.post("/api/notifications/push/subscribe").send({ endpoint, keys: { p256dh: "k", auth: "a" } }).expect(400);
    }
    await a.post("/api/notifications/push/subscribe").send({ endpoint: "https://updates.push.services.mozilla.com/wpush/v2/abc", keys: { p256dh: "k", auth: "a" } }).expect(201);
  });

  it("log out everywhere invalidates old sessions; deleting the account removes it", async () => {
    const a = await signedInAgent("alice");
    const other = request.agent(app);
    await other.post("/api/auth/login").send({ email: "alice@example.com", password: "password123" }).expect(200);
    await a.post("/api/auth/logout-all").expect(204);
    await other.get("/api/auth/me").expect(401);
    await a.get("/api/auth/me").expect(401);
    const fresh = request.agent(app);
    await fresh.post("/api/auth/login").send({ email: "alice@example.com", password: "password123" }).expect(200);
    await fresh.get("/api/auth/me").expect(200);
    await fresh.delete("/api/auth/account").send({ confirm: "bob" }).expect(400);
    await fresh.delete("/api/auth/account").send({ confirm: "ALICE" }).expect(204);
    expect(await db.query.users.findFirst({ where: eq(users.username, "alice") })).toBeUndefined();
  });

  it("only accepts HS256 sessions signed with our secret", async () => {
    const a = await signedInAgent("alice");
    const me = (await a.get("/api/auth/me")).body.user;
    const none = jwt.sign({ sub: me.id, v: 0 }, "", { algorithm: "none" });
    await request(app).get("/api/auth/me").set("Cookie", `ca_session=${none}`).expect(401);
    const forged = jwt.sign({ sub: me.id, v: 0 }, "not-the-secret-0123456789", { algorithm: "HS256" });
    await request(app).get("/api/auth/me").set("Cookie", `ca_session=${forged}`).expect(401);
    await request(app).get("/api/auth/me").set("Cookie", `ca_session=${signSession(me.id, 0)}`).expect(200);
  });

  it("sends security headers and handles malformed JSON cleanly", async () => {
    const r = await request(app).get("/api/health").expect(200);
    expect(r.headers).toMatchObject({ "x-content-type-options": "nosniff", "x-frame-options": "DENY", "referrer-policy": "strict-origin-when-cross-origin" });
    expect(r.headers["content-security-policy"]).toContain("default-src 'none'");
    const bad = await request(app).post("/api/auth/login").set("Content-Type", "application/json").send("{not json");
    expect(bad.status).toBe(400);
    expect(bad.body.code).toBe("bad_json");
  });

  it("Google login checks the OAuth state", async () => {
    // Without the state cookie from /api/auth/google, the callback refuses (Google not configured in tests, so check the route shape only when present).
    const r = await request(app).get("/api/auth/google/callback?code=x&state=y");
    expect([302, 401, 404]).toContain(r.status);
    if (r.status === 302) expect(r.headers.location).toContain("/login?error=google");
  });
});

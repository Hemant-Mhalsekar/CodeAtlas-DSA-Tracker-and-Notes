import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";
import { db } from "../src/db/index.js";
import { users } from "../src/db/schema.js";
import { app, installFakeLeetCode, profile, resetDb, signedInAgent } from "./helpers.js";

beforeEach(async () => {
  await resetDb();
  installFakeLeetCode();
});

async function connected(username = "hemant") {
  const agent = await signedInAgent(username);
  const { body } = await agent.post("/api/extension/token").send({ label: "Chrome on Mac" }).expect(201);
  const ext = (req: request.Test) => req.set("Authorization", `Bearer ${body.token}`);
  return { agent, token: body.token as string, ext };
}

const P = (slug: string, title: string, difficulty: "EASY" | "MEDIUM" | "HARD", solvedAt?: string | number | null, tags: string[] = []) =>
  ({ slug, title, difficulty, solvedAt, tags });

describe("extension tokens", () => {
  it("issues a token that works as a bearer credential, and can be revoked", async () => {
    const { agent, token, ext } = await connected();
    expect(token).toMatch(/^cae_[A-Za-z0-9_-]{43}$/);
    const me = await ext(request(app).get("/api/extension/me")).expect(200);
    expect(me.body.user.username).toBe("hemant");

    const list = await agent.get("/api/extension/tokens").expect(200);
    expect(list.body.tokens).toHaveLength(1);
    expect(list.body.tokens[0].lastUsedAt).not.toBeNull();

    await agent.delete(`/api/extension/tokens/${list.body.tokens[0].id}`).expect(204);
    const gone = await ext(request(app).get("/api/extension/me")).expect(401);
    expect(gone.body.error).toMatch(/Reconnect/);
  });

  it("does not let the extension mint or list tokens", async () => {
    const { ext } = await connected();
    await ext(request(app).post("/api/extension/token")).expect(401);
    await ext(request(app).get("/api/extension/tokens")).expect(401);
  });

  it("keeps at most five active connections", async () => {
    const { agent } = await connected();
    for (let i = 0; i < 6; i++) await agent.post("/api/extension/token").send({}).expect(201);
    expect((await agent.get("/api/extension/tokens")).body.tokens).toHaveLength(5);
  });

  it("can disconnect itself", async () => {
    const { ext } = await connected();
    await ext(request(app).post("/api/extension/disconnect")).expect(204);
    await ext(request(app).get("/api/extension/me")).expect(401);
  });

  it("rejects garbage tokens", async () => {
    await request(app).get("/api/extension/me").set("Authorization", "Bearer cae_nope").expect(401);
  });
});

describe("history import", () => {
  it("links the LeetCode account (unverified) and imports problems idempotently", async () => {
    const { agent, ext } = await connected();
    const first = await ext(request(app).post("/api/extension/import")).send({
      leetcodeUsername: "Hemant_M",
      problems: [
        P("two-sum", "Two Sum", "EASY", 1700000000, ["Array", "Hash Table"]),
        P("lru-cache", "LRU Cache", "MEDIUM", null),
        P("trapping-rain-water", "Trapping Rain Water", "HARD"),
      ],
    }).expect(200);
    expect(first.body).toEqual({ received: 3, added: 3, updated: 0 });

    const me = await agent.get("/api/auth/me").expect(200);
    // The username comes from the browser, so it's linked but only the website's profile-code check verifies it.
    expect(me.body.user).toMatchObject({ leetcodeUsername: "Hemant_M", leetcodeVerified: false });

    // Second run: a date for LRU Cache shows up, an earlier date for Two Sum wins, tags get filled.
    const second = await ext(request(app).post("/api/extension/import")).send({
      leetcodeUsername: "hemant_m",
      problems: [
        P("two-sum", "Two Sum", "EASY", "2023-01-02T00:00:00Z"),
        P("lru-cache", "LRU Cache", "MEDIUM", "2024-03-04T05:06:07Z", ["Design"]),
      ],
    }).expect(200);
    expect(second.body).toEqual({ received: 2, added: 0, updated: 2 });

    const list = (await agent.get("/api/problems?sort=title").expect(200)).body.items;
    const bySlug = Object.fromEntries(list.map((i: { problem: { slug: string } }) => [i.problem.slug, i]));
    expect(bySlug["two-sum"].solvedAt).toBe("2023-01-02T00:00:00.000Z");
    expect(bySlug["lru-cache"].solvedAt).toBe("2024-03-04T05:06:07.000Z");
    expect(bySlug["lru-cache"].problem.tags).toEqual(["Design"]);
    expect(bySlug["trapping-rain-water"].solvedAt).toBeNull();

    // Unknown dates sort last and stay out of "recent activity".
    const recent = (await agent.get("/api/problems").expect(200)).body.items;
    expect(recent.at(-1).problem.slug).toBe("trapping-rain-water");
    const dash = (await agent.get("/api/stats/dashboard").expect(200)).body;
    expect(dash.recent.map((r: { title: string }) => r.title)).not.toContain("Trapping Rain Water");
  });

  it("refuses a different LeetCode account unless asked to relink", async () => {
    const { ext } = await connected();
    await ext(request(app).post("/api/extension/import")).send({ leetcodeUsername: "first_acct", problems: [] }).expect(200);
    const res = await ext(request(app).post("/api/extension/import")).send({ leetcodeUsername: "other_acct", problems: [] });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("leetcode_mismatch");
    await ext(request(app).post("/api/extension/import")).send({ leetcodeUsername: "other_acct", relink: true, problems: [] }).expect(200);
  });

  it("refuses an account another user already verified", async () => {
    const a = await connected("alice");
    await a.ext(request(app).post("/api/extension/import")).send({ leetcodeUsername: "shared", problems: [] }).expect(200);
    // Alice proves ownership on the website (profile-code check)
    await db.update(users).set({ leetcodeVerified: true }).where(eq(users.username, "alice"));
    const b = await connected("bob");
    const res = await b.ext(request(app).post("/api/extension/import")).send({ leetcodeUsername: "SHARED", problems: [] });
    expect(res.status).toBe(409);
    expect(res.body.code).toBe("leetcode_taken");
  });

  it("validates input", async () => {
    const { ext } = await connected();
    const res = await ext(request(app).post("/api/extension/import")).send({
      leetcodeUsername: "x", problems: [{ slug: "Bad Slug!", title: "", difficulty: "WEIRD" }],
    });
    expect(res.status).toBe(400);
  });

  it("is compatible with the public sync filling in dates later", async () => {
    const lc = installFakeLeetCode();
    lc.profiles.x = profile("syncer");
    lc.questions["lru-cache"] = { frontendId: "146", title: "LRU Cache", slug: "lru-cache", difficulty: "MEDIUM", tags: ["Design"] };
    lc.recent.syncer = [{ title: "LRU Cache", slug: "lru-cache", timestamp: 1730000000 }];
    const { agent, ext } = await connected();
    await ext(request(app).post("/api/extension/import")).send({ leetcodeUsername: "syncer", problems: [P("lru-cache", "LRU Cache", "MEDIUM", null)] }).expect(200);
    const sync = await agent.post("/api/leetcode/sync").expect(200);
    expect(sync.body.added).toBe(0);
    const item = (await agent.get("/api/problems").expect(200)).body.items[0];
    expect(item.solvedAt).toBe(new Date(1730000000 * 1000).toISOString());
  });
});

describe("live capture", () => {
  it("logs an Accepted submission and lets the overlay save a quick note", async () => {
    const { agent, ext } = await connected();
    const cap = await ext(request(app).post("/api/extension/submission")).send({
      leetcodeUsername: "hemant_m", slug: "two-sum", title: "Two Sum", frontendId: "1", difficulty: "EASY", tags: ["Array"],
    }).expect(201);
    expect(cap.body).toMatchObject({ isNew: true, status: "SOLVED", notes: null });

    await ext(request(app).patch(`/api/problems/${cap.body.id}`)).send({ notes: "HashMap of complements", status: "NEED_REVISION" }).expect(200);

    const again = await ext(request(app).post("/api/extension/submission")).send({
      leetcodeUsername: "hemant_m", slug: "two-sum", title: "Two Sum", difficulty: "EASY",
    }).expect(200);
    expect(again.body).toMatchObject({ id: cap.body.id, isNew: false, status: "NEED_REVISION", notes: "HashMap of complements" });

    const dash = (await agent.get("/api/stats/dashboard").expect(200)).body;
    expect(dash.recent[0].title).toBe("Two Sum");
  });
});

describe("extension views", () => {
  it("summarises today for the popup", async () => {
    const { agent, ext } = await connected();
    const now = Date.now();
    await ext(request(app).post("/api/extension/submission")).send({ leetcodeUsername: "hemant", ...P("two-sum", "Two Sum", "EASY", now - 60_000) }).expect(201);
    const today = new Date().toISOString().slice(0, 10);
    await agent.post("/api/plan").send({ date: today, kind: "PROBLEM", problemSlug: "two-sum" }).expect(201);
    await agent.post("/api/plan").send({ date: today, kind: "CUSTOM", title: "Read about tries" }).expect(201);

    const { body } = await ext(request(app).get(`/api/extension/summary?today=${today}&offset=0`)).expect(200);
    expect(body.today).toBe(today);
    expect(body.solvedToday).toBe(1);
    expect(body.currentStreak).toBeGreaterThanOrEqual(1);
    expect(body.revisionsDue).toBe(0);
    expect(body.planTotal).toBe(2);
    expect(body.planDone).toBe(1); // two-sum was solved minutes ago, which counts as done
    expect(body.plan.map((p: { title: string }) => p.title)).toContain("Read about tries");

    // A far-off "today" is ignored rather than trusted.
    const odd = await ext(request(app).get("/api/extension/summary?today=2001-01-01")).expect(200);
    expect(odd.body.today).toBe(today);
  });

  it("returns the user's own entry for a problem page, and nobody else's", async () => {
    const { ext } = await connected();
    const saved = await ext(request(app).post("/api/extension/submission")).send({ leetcodeUsername: "hemant", ...P("two-sum", "Two Sum", "EASY", Date.now()) }).expect(201);
    expect(saved.body.patterns).toEqual([]);
    await ext(request(app).patch(`/api/problems/${saved.body.id}`)).send({ notes: "hash map", status: "NEED_REVISION", patterns: ["Arrays & Hashing"] }).expect(200);

    const mine = await ext(request(app).get("/api/extension/problem/two-sum")).expect(200);
    expect(mine.body.entry).toMatchObject({ id: saved.body.id, notes: "hash map", status: "NEED_REVISION", patterns: ["Arrays & Hashing"] });
    expect(mine.body.entry.nextReviewAt).not.toBeNull();

    const other = await connected("alice");
    const theirs = await other.ext(request(app).get("/api/extension/problem/two-sum")).expect(200);
    expect(theirs.body.entry).toBeNull();
    await ext(request(app).get("/api/extension/problem/Not%20A%20Slug")).expect(400);
  });
});

describe("saving accepted code", () => {
  it("fills an empty code field, and never overwrites code the user keeps", async () => {
    const { ext } = await connected();
    const send = (code?: string) => ext(request(app).post("/api/extension/submission"))
      .send({ leetcodeUsername: "hemant", ...P("two-sum", "Two Sum", "EASY", Date.now()), ...(code ? { code, codeLanguage: "Python" } : {}) });

    const none = await send().expect(201);
    expect(none.body.codeSaved).toBeNull();

    const first = await send("def twoSum(): pass").expect(200);
    expect(first.body.codeSaved).toBe("saved");
    const again = await send("def twoSum(): pass\n").expect(200);
    expect(again.body.codeSaved).toBe("same");
    const other = await send("class Solution: ...").expect(200);
    expect(other.body.codeSaved).toBe("kept");

    const p = await ext(request(app).patch(`/api/problems/${first.body.id}`)).send({}).expect(200);
    expect(p.body.note).toMatchObject({ code: "def twoSum(): pass", codeLanguage: "Python" });

    // Replacing is an explicit edit through the note.
    const replaced = await ext(request(app).patch(`/api/problems/${first.body.id}`)).send({ note: { code: "class Solution: ...", codeLanguage: "Python" } }).expect(200);
    expect(replaced.body.note.code).toBe("class Solution: ...");
  });

  it("rejects oversized code", async () => {
    const { ext } = await connected();
    await ext(request(app).post("/api/extension/submission"))
      .send({ leetcodeUsername: "hemant", ...P("two-sum", "Two Sum", "EASY", Date.now()), code: "x".repeat(50_001) }).expect(400);
  });
});

describe("bulk code import", () => {
  it("lists problems without code and fills only those", async () => {
    const { ext } = await connected();
    await ext(request(app).post("/api/extension/import")).send({ leetcodeUsername: "hemant", problems: [P("two-sum", "Two Sum", "EASY", Date.now()), P("lru-cache", "LRU Cache", "MEDIUM", Date.now())] }).expect(200);
    const id = (await ext(request(app).get("/api/extension/problem/two-sum")).expect(200)).body.entry.id;
    await ext(request(app).patch(`/api/problems/${id}`)).send({ note: { code: "my own code" } }).expect(200);

    const targets = await ext(request(app).get("/api/extension/code-targets")).expect(200);
    expect(targets.body.slugs).toEqual(["lru-cache"]);

    const r = await ext(request(app).post("/api/extension/code-import")).send({ items: [
      { slug: "two-sum", code: "imported", codeLanguage: "Python" },
      { slug: "lru-cache", code: "class LRUCache: ...", codeLanguage: "Python" },
      { slug: "not-in-list", code: "x" },
    ] }).expect(200);
    expect(r.body).toEqual({ saved: 1, skipped: 2 });
    const two = await ext(request(app).patch(`/api/problems/${id}`)).send({}).expect(200);
    expect(two.body.note.code).toBe("my own code");
    expect((await ext(request(app).get("/api/extension/code-targets")).expect(200)).body.slugs).toEqual([]);
  });
});

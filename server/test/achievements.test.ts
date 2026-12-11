import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";
import { db } from "../src/db/index.js";
import { users } from "../src/db/schema.js";
import { ACHIEVEMENTS, evaluate, type AchievementStats } from "../src/services/achievements.js";
import { app, installFakeLeetCode, resetDb, signedInAgent } from "./helpers.js";

beforeEach(async () => {
  await resetDb();
  installFakeLeetCode();
});

const zero: AchievementStats = {
  solved: 0, hard: 0, longestStreak: 0, notes: 0, reviews: 0, topicsCompleted: 0, topicsTotal: 18, topicsStarted: 0,
  mocks: 0, bestMock: 0, focusMinutes: 0, friends: 0, challenges: 0, sharedNotes: 0, contests: 0, weeklyWins: 0,
};

describe("achievement rules", () => {
  it("earns by thresholds and caps progress at the target", () => {
    const r = evaluate({ ...zero, solved: 60, longestStreak: 8, bestMock: 91 });
    const by = new Map(r.map((a) => [a.id, a]));
    expect(by.get("solved-50")!.earned).toBe(true);
    expect(by.get("solved-100")).toMatchObject({ earned: false, current: 60, target: 100 });
    expect(by.get("streak-7")!.earned).toBe(true);
    expect(by.get("mock-90")).toMatchObject({ earned: true, current: 90 });
    expect(by.get("topic-all")).toMatchObject({ earned: false, target: 18 });
  });

  it("never earns 'finish every topic' when there are no topics", () => {
    expect(evaluate({ ...zero, topicsTotal: 0 }).find((a) => a.id === "topic-all")!.earned).toBe(false);
  });

  it("has unique ids", () => {
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
  });
});

describe("achievements API", () => {
  it("records new achievements once, unseen until the app shows them", async () => {
    const agent = await signedInAgent("hemant");
    const first = await agent.get("/api/achievements").expect(200);
    expect(first.body.earned).toBe(0);

    await agent.post("/api/problems").send({ title: "Two Sum", difficulty: "EASY", source: "OTHER", notes: "hash map" }).expect(201);
    const after = await agent.get("/api/achievements").expect(200);
    const got = after.body.achievements.filter((a: { earned: boolean }) => a.earned).map((a: { id: string }) => a.id);
    expect(got).toEqual(expect.arrayContaining(["solved-1", "notes-1"]));
    expect(after.body.achievements.find((a: { id: string }) => a.id === "solved-1")).toMatchObject({ seen: false, earnedAt: expect.any(String) });

    await agent.post("/api/achievements/seen").expect(204);
    const seen = await agent.get("/api/achievements").expect(200);
    expect(seen.body.achievements.filter((a: { earned: boolean; seen: boolean }) => a.earned && !a.seen)).toHaveLength(0);

    // Shown on the public profile.
    const profile = await request(app).get("/api/users/hemant").expect(200);
    expect(profile.body.achievements.map((a: { id: string }) => a.id)).toContain("solved-1");
  });

  it("needs a login", async () => {
    await request(app).get("/api/achievements").expect(401);
  });
});

describe("stats card", () => {
  it("serves an SVG for public profiles that other sites can embed", async () => {
    const agent = await signedInAgent("hemant");
    await agent.post("/api/problems").send({ title: "Two Sum", difficulty: "EASY", source: "OTHER" }).expect(201);
    const res = await request(app).get("/api/card/hemant.svg?theme=dark").expect(200);
    expect(res.headers["content-type"]).toMatch(/image\/svg\+xml/);
    expect(res.headers["cross-origin-resource-policy"]).toBe("cross-origin");
    expect(res.headers["cache-control"]).toMatch(/max-age=3600/);
    const svg = res.body.toString();
    expect(svg).toMatch(/^<svg/);
    expect(svg).toContain(">1<");
  });

  it("escapes names and hides private or unknown profiles", async () => {
    await signedInAgent("hemant");
    await db.update(users).set({ displayName: `<script>alert(1)</script>&` }).where(eq(users.username, "hemant"));
    const svg = (await request(app).get("/api/card/hemant.svg").expect(200)).body.toString();
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("&lt;script&gt;");

    await db.update(users).set({ profilePublic: false }).where(eq(users.username, "hemant"));
    expect((await request(app).get("/api/card/hemant.svg").expect(404)).body.toString()).toContain("private");
    await request(app).get("/api/card/nobody.svg").expect(404);
    await request(app).get("/api/card/..%2Fetc.svg").expect(404);
  });
});

import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { COMPANIES, companiesForProblem, companyId } from "../src/services/companies.js";
import { app, installFakeLeetCode, resetDb, signedInAgent } from "./helpers.js";

beforeEach(async () => {
  await resetDb();
  installFakeLeetCode();
});

const today = new Date().toISOString().slice(0, 10);

describe("company data", () => {
  it("loads lists with unique ids, sorted by frequency", () => {
    expect(COMPANIES.length).toBeGreaterThan(30);
    expect(new Set(COMPANIES.map((c) => c.id)).size).toBe(COMPANIES.length);
    const google = COMPANIES.find((c) => c.id === "google")!;
    expect(google.problems.length).toBeGreaterThan(100);
    expect(google.problems[0].frequency).toBeGreaterThanOrEqual(google.problems[1].frequency);
    expect(google.problems.every((p) => ["EASY", "MEDIUM", "HARD"].includes(p.difficulty))).toBe(true);
    expect(companyId("Meta (Facebook)")).toBe("meta");
    expect(companiesForProblem("two-sum").map((c) => c.name)).toContain("Amazon");
  });
});

describe("companies API", () => {
  it("shows progress per company and plans the most frequent unsolved problems", async () => {
    const agent = await signedInAgent("hemant");
    const google = COMPANIES.find((c) => c.id === "google")!;
    const top = google.problems[0];
    await agent.post("/api/problems").send({ title: top.title, difficulty: top.difficulty, source: "LEETCODE", slug: top.slug }).catch(() => undefined);

    const list = await agent.get("/api/companies").expect(200);
    expect(list.body.source.license).toMatch(/MIT/);
    expect(list.body.companies.find((c: { id: string }) => c.id === "google")).toMatchObject({ total: google.problems.length });

    const detail = await agent.get(`/api/companies/google?today=${today}`).expect(200);
    expect(detail.body.problems[0]).toMatchObject({ slug: top.slug, url: `https://leetcode.com/problems/${top.slug}/` });

    const plan = await agent.post("/api/companies/google/plan").send({ start: today, days: 3, perDay: 2 }).expect(201);
    expect(plan.body.added).toBe(6);
    const items = (await agent.get(`/api/plan?from=${today}&to=${today}`).expect(200)).body.items;
    expect(items).toHaveLength(2);
    expect(items[0].note).toBe("Google prep");

    // Planning again skips what's already planned.
    const again = await agent.post("/api/companies/google/plan").send({ start: today, days: 1, perDay: 2 }).expect(201);
    const slugs = new Set((await agent.get(`/api/plan?from=${today}&to=${today}`).expect(200)).body.items.map((i: { problemSlug: string }) => i.problemSlug));
    expect(slugs.size).toBe(2 + again.body.added);

    const after = await agent.get(`/api/companies/google?today=${today}`).expect(200);
    expect(after.body.problems.filter((p: { plannedFor: string | null }) => p.plannedFor).length).toBeGreaterThanOrEqual(6);

    await agent.get("/api/companies/nope").expect(404);
    await agent.post("/api/companies/google/plan").send({ start: today, days: 99, perDay: 2 }).expect(400);
    await request(app).get("/api/companies").expect(401);
  });
});

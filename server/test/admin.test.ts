import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { db } from "../src/db/index.js";
import { aiShared, aiUsage, users } from "../src/db/schema.js";
import { eq } from "drizzle-orm";
import { app, installFakeLeetCode, resetDb, signedInAgent } from "./helpers.js";

beforeEach(async () => {
  await resetDb();
  installFakeLeetCode();
});

describe("admin page", () => {
  it("is invisible to everyone but admins", async () => {
    const someone = await signedInAgent("hemant");
    expect((await someone.get("/api/auth/me").expect(200)).body.user.isAdmin).toBeUndefined();
    await someone.get("/api/admin/overview").expect(404);
    await request(app).get("/api/admin/overview").expect(401);

    const boss = await signedInAgent("boss");
    expect((await boss.get("/api/auth/me").expect(200)).body.user.isAdmin).toBe(true);
    await boss.get("/api/admin/overview").expect(200);
  });

  it("shows usage, AI, health and users", async () => {
    const boss = await signedInAgent("boss");
    const hemant = await signedInAgent("hemant");
    const p = (await hemant.post("/api/problems").send({ title: "Two Sum", difficulty: "EASY", source: "OTHER" }).expect(201)).body;

    const o = (await boss.get("/api/admin/overview").expect(200)).body;
    expect(o.users).toMatchObject({ total: 2, newThisWeek: 2, activeToday: 2 });
    expect(o.problems).toMatchObject({ total: 1, today: 1 });
    expect(o.signups).toHaveLength(14);
    expect(o.signups.at(-1).count).toBe(2);

    const [h] = await db.select().from(users).where(eq(users.username, "hemant"));
    await db.insert(aiUsage).values({ userId: h.id, day: new Date().toISOString().slice(0, 10), count: 7 });
    await db.insert(aiShared).values({ kind: "hint", key: `${p.problem.id}:1`, content: "Think about a map.", model: "m", uses: 4 });
    const ai = (await boss.get("/api/admin/ai").expect(200)).body;
    expect(ai.today).toEqual({ requests: 7, people: 1 });
    expect(ai.shared).toMatchObject({ answers: 1, requestsSaved: 4 });
    expect(ai.shared.top[0]).toMatchObject({ problem: "Two Sum", level: 1, uses: 4 });
    expect(ai.topUsersToday[0]).toMatchObject({ username: "hemant", count: 7 });
    expect(ai.traffic).toMatchObject({ rateLimit: 40 });

    await boss.delete("/api/admin/ai/shared").send({ kind: "hint", key: `${p.problem.id}:1` }).expect(204);
    await boss.delete("/api/admin/ai/shared").send({ kind: "hint", key: `${p.problem.id}:1` }).expect(404);

    const health = (await boss.get("/api/admin/health").expect(200)).body;
    expect(health.database.bytes).toBeGreaterThan(0);
    expect(health.database.tables.length).toBeGreaterThan(0);
    expect(health.jobs.map((j: { job: string }) => j.job)).toEqual(["sync", "notifications"]);

    const list = (await boss.get("/api/admin/users?q=hem").expect(200)).body;
    expect(list.total).toBe(1);
    expect(list.items[0]).toMatchObject({ username: "hemant", problems: 1 });
    const detail = (await boss.get(`/api/admin/users/${h.id}`).expect(200)).body;
    expect(detail.counts.problems).toBe(1);
    expect(detail.ai.usedToday).toBe(7);
    expect(JSON.stringify(detail)).not.toContain("passwordHash");
  });

  it("resets AI, signs out and deletes accounts", async () => {
    const boss = await signedInAgent("boss");
    const hemant = await signedInAgent("hemant");
    const [h] = await db.select().from(users).where(eq(users.username, "hemant"));
    await db.insert(aiUsage).values({ userId: h.id, day: new Date().toISOString().slice(0, 10), count: 20 });

    await boss.post(`/api/admin/users/${h.id}/reset-ai`).expect(204);
    expect((await hemant.get("/api/ai/status").expect(200)).body.used).toBe(0);

    await boss.post(`/api/admin/users/${h.id}/sign-out`).expect(204);
    await hemant.get("/api/auth/me").expect(401);

    const [b] = await db.select().from(users).where(eq(users.username, "boss"));
    await boss.delete(`/api/admin/users/${b.id}`).send({ confirm: "boss" }).expect(400);
    await boss.delete(`/api/admin/users/${h.id}`).send({ confirm: "nope" }).expect(400);
    await boss.delete(`/api/admin/users/${h.id}`).send({ confirm: "hemant" }).expect(204);
    expect(await db.select().from(users).where(eq(users.username, "hemant"))).toHaveLength(0);
  });

  it("records background job runs", async () => {
    const boss = await signedInAgent("boss");
    await request(app).post("/api/internal/send-notifications").set("Authorization", "Bearer test-cron-secret").expect(200);
    const health = (await boss.get("/api/admin/health").expect(200)).body;
    const n = health.jobs.find((j: { job: string }) => j.job === "notifications");
    expect(n.last).toMatchObject({ ok: true });
    expect(n.last.summary).toContain("digests");
  });
});

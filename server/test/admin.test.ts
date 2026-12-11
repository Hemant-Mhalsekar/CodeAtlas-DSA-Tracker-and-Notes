import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { db } from "../src/db/index.js";
import { aiShared, aiUsage, users } from "../src/db/schema.js";
import { eq } from "drizzle-orm";
import { app, installFakeLeetCode, resetDb, signedInAgent } from "./helpers.js";
import { codeAt, stepAt } from "../src/lib/totp.js";

const ORIGIN = "http://localhost:5173";
type Agent = Awaited<ReturnType<typeof signedInAgent>>;

/** Sets up two-step verification for an agent (returns the secret and backup codes). */
async function setUp2fa(agent: Agent) {
  const start = (await agent.post("/api/admin/setup/start").set("Origin", ORIGIN).expect(200)).body;
  const done = (await agent.post("/api/admin/setup/confirm").set("Origin", ORIGIN).send({ code: codeAt(start.secret, stepAt()) }).expect(200)).body;
  return { secret: start.secret as string, backupCodes: done.backupCodes as string[] };
}

/** A signed-in admin who has entered their code. */
async function unlockedAdmin(username = "boss") {
  const agent = await signedInAgent(username);
  const sec = await setUp2fa(agent);
  return Object.assign(agent, sec);
}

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
    // An admin still needs the authenticator code.
    expect((await boss.get("/api/admin/overview").expect(401)).body.code).toBe("admin_locked");
    expect((await boss.get("/api/admin/session").expect(200)).body).toMatchObject({ totpEnabled: false, unlocked: false, byUsernameOnly: true });
    await setUp2fa(boss);
    await boss.get("/api/admin/overview").expect(200);
  });

  it("shows usage, AI, health and users", async () => {
    const boss = await unlockedAdmin();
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

    await boss.delete("/api/admin/ai/shared").set("Origin", ORIGIN).send({ kind: "hint", key: `${p.problem.id}:1` }).expect(204);
    await boss.delete("/api/admin/ai/shared").set("Origin", ORIGIN).send({ kind: "hint", key: `${p.problem.id}:1` }).expect(404);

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
    const boss = await unlockedAdmin();
    const hemant = await signedInAgent("hemant");
    const [h] = await db.select().from(users).where(eq(users.username, "hemant"));
    await db.insert(aiUsage).values({ userId: h.id, day: new Date().toISOString().slice(0, 10), count: 20 });

    await boss.post(`/api/admin/users/${h.id}/reset-ai`).set("Origin", ORIGIN).expect(204);
    expect((await hemant.get("/api/ai/status").expect(200)).body.used).toBe(0);

    await boss.post(`/api/admin/users/${h.id}/sign-out`).set("Origin", ORIGIN).expect(204);
    await hemant.get("/api/auth/me").expect(401);

    const [b] = await db.select().from(users).where(eq(users.username, "boss"));
    await boss.delete(`/api/admin/users/${b.id}`).set("Origin", ORIGIN).send({ confirm: "boss" }).expect(400);
    await boss.delete(`/api/admin/users/${h.id}`).set("Origin", ORIGIN).send({ confirm: "nope" }).expect(400);
    await boss.delete(`/api/admin/users/${h.id}`).set("Origin", ORIGIN).send({ confirm: "hemant" }).expect(204);
    expect(await db.select().from(users).where(eq(users.username, "hemant"))).toHaveLength(0);
  });

  it("records background job runs", async () => {
    const boss = await unlockedAdmin();
    await request(app).post("/api/internal/send-notifications").set("Authorization", "Bearer test-cron-secret").expect(200);
    const health = (await boss.get("/api/admin/health").expect(200)).body;
    const n = health.jobs.find((j: { job: string }) => j.job === "notifications");
    expect(n.last).toMatchObject({ ok: true });
    expect(n.last.summary).toContain("digests");
  });

  it("matches the standard authenticator-app codes", () => {
    // RFC 6238 test secret "12345678901234567890" (base32 below) at T=59s → 94287082 → 287082.
    expect(codeAt("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", stepAt(59_000))).toBe("287082");
    expect(codeAt("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", stepAt(1111111109_000))).toBe("081804");
  });

  it("unlocks with a code once, locks out after five wrong codes, and takes backup codes once", async () => {
    const boss = await unlockedAdmin();
    await boss.post("/api/admin/lock").set("Origin", ORIGIN).expect(204);
    // A fresh agent: the same account without the unlock cookie.
    const again = request.agent(app);
    await again.post("/api/auth/login").send({ email: "boss@example.com", password: "password123" }).expect(200);
    await again.get("/api/admin/overview").expect(401);

    // The code used during setup can't be reused.
    const used = codeAt(boss.secret, stepAt());
    expect((await again.post("/api/admin/unlock").set("Origin", ORIGIN).send({ code: used }).expect(400)).body.code).toBe("bad_code");

    // A backup code works once.
    const backup = boss.backupCodes[0];
    expect((await again.post("/api/admin/unlock").set("Origin", ORIGIN).send({ code: backup.toUpperCase() }).expect(200)).body.backupCodesLeft).toBe(9);
    await again.get("/api/admin/overview").expect(200);
    await again.post("/api/admin/lock").set("Origin", ORIGIN).expect(204);
    await again.post("/api/admin/unlock").set("Origin", ORIGIN).send({ code: backup }).expect(400);

    // Wrong codes: the fifth locks admin for 15 minutes, even for a right code.
    for (let i = 0; i < 3; i++) await again.post("/api/admin/unlock").set("Origin", ORIGIN).send({ code: "000000" }).expect(400);
    expect((await again.post("/api/admin/unlock").set("Origin", ORIGIN).send({ code: "000001" }).expect(429)).body.code).toBe("admin_lockout");
    await again.post("/api/admin/unlock").set("Origin", ORIGIN).send({ code: boss.backupCodes[1] }).expect(429);

    const log = (await boss.get("/api/admin/audit").expect(401));
    expect(log.body.code).toBe("admin_locked");
  });

  it("refuses changes from other sites, ends with sign-out everywhere, and logs actions", async () => {
    const boss = await unlockedAdmin();
    const hemant = await signedInAgent("hemant");
    const [h] = await db.select().from(users).where(eq(users.username, "hemant"));
    expect((await boss.post(`/api/admin/users/${h.id}/reset-ai`).set("Origin", "https://evil.example").expect(403)).body.code).toBe("bad_origin");
    await boss.post(`/api/admin/users/${h.id}/reset-ai`).expect(403);
    await boss.post(`/api/admin/users/${h.id}/reset-ai`).set("Origin", ORIGIN).expect(204);
    await boss.get(`/api/admin/users/${h.id}`).expect(200);

    const log = (await boss.get("/api/admin/audit").expect(200)).body;
    expect(log.items.map((i: { action: string }) => i.action)).toEqual(["view_user", "reset_ai_allowance", "totp_setup"]);
    expect(log.items[1]).toMatchObject({ adminUsername: "boss", targetLabel: "hemant" });
    expect(hemant).toBeTruthy();

    // Admin is matched by account ID too, and then isn't flagged as username-only.
    const [b] = await db.select().from(users).where(eq(users.username, "boss"));
    const { env } = await import("../src/env.js");
    env.ADMIN_USER_IDS.push(b.id);
    try {
      expect((await boss.get("/api/admin/session").expect(200)).body).toMatchObject({ unlocked: true, byUsernameOnly: false, userId: b.id });
    } finally {
      env.ADMIN_USER_IDS.length = 0;
    }

    // "Log out everywhere" also ends the admin unlock.
    await boss.post("/api/auth/logout-all").expect(204);
    await boss.post("/api/auth/login").send({ email: "boss@example.com", password: "password123" }).expect(200);
    await boss.get("/api/admin/overview").expect(401);
  });
});

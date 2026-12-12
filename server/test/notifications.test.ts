import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";
import { db } from "../src/db/index.js";
import { problems, userProblems, users } from "../src/db/schema.js";
import { localParts, zonedMidnight } from "../src/lib/tz.js";
import { sendDueNotifications } from "../src/services/digest.js";
import { MailError, setNotifiers, unsubscribeUrl, type Email, type PushMessage, type PushTarget } from "../src/services/notify.js";
import { app, installFakeLeetCode, resetDb, signedInAgent } from "./helpers.js";

let mail: Email[];
let pushes: { to: string; m: PushMessage }[];
let gone: Set<string>;
beforeEach(async () => {
  await resetDb();
  installFakeLeetCode();
  mail = [];
  pushes = [];
  gone = new Set();
  setNotifiers({ send: async (e) => void mail.push(e) }, { send: async (t: PushTarget, m) => (gone.has(t.endpoint) ? "gone" : (pushes.push({ to: t.endpoint, m }), "ok")) });
});
afterEach(() => setNotifiers(null, null));

const uid = async (u: string) => (await db.query.users.findFirst({ where: eq(users.username, u) }))!.id;
async function dueRevision(username: string) {
  const [p] = await db.insert(problems).values({ slug: `p-${username}`, title: "Two Sum", difficulty: "EASY", tags: [] }).returning();
  await db.insert(userProblems).values({ userId: await uid(username), problemId: p.id, solvedAt: new Date("2026-11-20T10:00:00Z"), nextReviewAt: new Date("2026-12-01T10:00:00Z") });
}

describe("timezone helpers", () => {
  it("finds local parts and local midnight", () => {
    const at = new Date("2026-12-07T20:30:00Z"); // Tue 02:00 in Kolkata
    expect(localParts(at, "Asia/Kolkata")).toEqual({ day: "2026-12-08", hour: 2, weekday: 2 });
    expect(localParts(at, "America/Los_Angeles")).toEqual({ day: "2026-12-07", hour: 12, weekday: 1 });
    expect(zonedMidnight("2026-12-08", "Asia/Kolkata").toISOString()).toBe("2026-12-07T18:30:00.000Z");
    expect(zonedMidnight("2026-03-08", "America/New_York").toISOString()).toBe("2026-03-08T05:00:00.000Z"); // DST starts that day
  });
});

describe("notification settings and push devices", () => {
  it("saves settings, subscribes a device, and sends a test", async () => {
    const a = await signedInAgent("alice");
    const cfg = (await a.get("/api/notifications").expect(200)).body;
    expect(cfg.settings).toMatchObject({ reminderEmail: false, reminderPush: false, weeklyEmail: false, reminderHour: 19, timezone: "UTC" });
    expect(cfg.emailAvailable).toBe(true);

    await a.put("/api/notifications").send({ timezone: "Mars/Olympus" }).expect(400);
    const saved = (await a.put("/api/notifications").send({ reminderEmail: true, weeklyEmail: true, reminderHour: 8, timezone: "Asia/Kolkata" }).expect(200)).body.settings;
    expect(saved).toMatchObject({ reminderEmail: true, weeklyEmail: true, reminderHour: 8, timezone: "Asia/Kolkata" });

    await a.post("/api/notifications/test").send({ channel: "push" }).expect(400); // no device yet
    await a.post("/api/notifications/push/subscribe").send({ endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: "k", auth: "a" } }).expect(201);
    expect((await a.get("/api/notifications")).body).toMatchObject({ settings: { reminderPush: true }, pushDevices: ["https://fcm.googleapis.com/fcm/send/abc"] });
    await a.post("/api/notifications/test").send({ channel: "push" }).expect(200);
    expect(pushes[0].m.title).toBe("Notifications are working");
    await a.post("/api/notifications/test").send({ channel: "email" }).expect(200);
    expect(mail[0]).toMatchObject({ to: "alice@example.com", subject: "Notifications are working" });

    await a.post("/api/notifications/push/unsubscribe").send({ endpoint: "https://fcm.googleapis.com/fcm/send/abc" }).expect(200);
    expect((await a.get("/api/notifications")).body.settings.reminderPush).toBe(false);
  });

  it("shows the email service's reason when it refuses a test email", async () => {
    const a = await signedInAgent("alice");
    setNotifiers({ send: async () => { throw new MailError("You can only send testing emails to your own email address.", 403); } }, null);
    const r = await a.post("/api/notifications/test").send({ channel: "email" }).expect(502);
    expect(r.body).toMatchObject({ code: "email_failed", error: "The email service refused it: You can only send testing emails to your own email address." });
  });

  it("unsubscribe links work without logging in and can't be forged", async () => {
    const a = await signedInAgent("alice");
    await a.put("/api/notifications").send({ reminderEmail: true, weeklyEmail: true }).expect(200);
    const url = new URL(unsubscribeUrl(await uid("alice")));
    await request(app).get(`/api/notifications/unsubscribe?u=${url.searchParams.get("u")}&t=nope`).expect(400);
    const ok = await request(app).get(`/api/notifications/unsubscribe${url.search}`).expect(200);
    expect(ok.text).toContain("unsubscribed");
    expect((await a.get("/api/notifications")).body.settings).toMatchObject({ reminderEmail: false, weeklyEmail: false });
  });
});

describe("scheduled sending", () => {
  it("sends one digest per local day at the user's hour, and the weekly email on Monday", async () => {
    const a = await signedInAgent("alice");
    await a.put("/api/notifications").send({ reminderEmail: true, weeklyEmail: true, reminderHour: 9, timezone: "Asia/Kolkata" }).expect(200);
    await a.post("/api/notifications/push/subscribe").send({ endpoint: "https://fcm.googleapis.com/fcm/send/a1", keys: { p256dh: "k", auth: "a" } }).expect(201);
    await a.post("/api/notifications/push/subscribe").send({ endpoint: "https://fcm.googleapis.com/fcm/send/dead", keys: { p256dh: "k", auth: "a" } }).expect(201);
    gone.add("https://fcm.googleapis.com/fcm/send/dead");
    await dueRevision("alice");
    const b = await signedInAgent("bob"); // nothing enabled
    void b;

    // Monday 08:30 in Kolkata: before the hour, nothing
    expect(await sendDueNotifications(new Date("2026-12-07T03:00:00Z"))).toMatchObject({ checked: 1, digests: 0, weekly: 0 });
    expect(mail).toHaveLength(0);

    // Monday 09:30: digest (email + push) and weekly report
    const r = await sendDueNotifications(new Date("2026-12-07T04:00:00Z"));
    expect(r).toMatchObject({ digests: 1, weekly: 1, errors: 0 });
    expect(mail.map((m) => m.subject)).toEqual(["1 problem due for revision", "Your CodeAtlas week: 0 solved"]);
    expect(mail[0].html).toContain("/revision/session");
    expect(mail[0].headers?.["List-Unsubscribe"]).toContain("/api/notifications/unsubscribe");
    expect(pushes.map((p) => p.to)).toEqual(["https://fcm.googleapis.com/fcm/send/a1"]);
    expect((await a.get("/api/notifications")).body.pushDevices).toEqual(["https://fcm.googleapis.com/fcm/send/a1"]); // dead one removed

    // Later the same day: nothing more
    await sendDueNotifications(new Date("2026-12-07T10:00:00Z"));
    expect(mail).toHaveLength(2);
    // Next day 09:05: another digest, but no weekly email (not Monday)
    await sendDueNotifications(new Date("2026-12-08T03:35:00Z"));
    expect(mail.map((m) => m.subject).slice(2)).toEqual(["1 problem due for revision"]);
  });

  it("a failing email service doesn't repeat push reminders, stops emailing for the run, and skips demo accounts", async () => {
    let attempts = 0;
    setNotifiers(
      { send: async () => { attempts++; throw new MailError("Key not found", 401); } },
      { send: async (t: PushTarget, m) => (pushes.push({ to: t.endpoint, m }), "ok") },
    );
    for (const name of ["alice", "bob"]) {
      const a = await signedInAgent(name);
      await a.put("/api/notifications").send({ reminderEmail: true, reminderHour: 9, timezone: "UTC" }).expect(200);
      await a.post("/api/notifications/push/subscribe").send({ endpoint: `https://fcm.googleapis.com/fcm/send/${name}`, keys: { p256dh: "k", auth: "a" } }).expect(201);
      await dueRevision(name);
    }
    // A demo account with email somehow on is never emailed.
    await db.update(users).set({ isDemo: true }).where(eq(users.username, "bob"));

    const r = await sendDueNotifications(new Date("2026-12-07T09:30:00Z"));
    expect(r).toMatchObject({ checked: 1, digests: 1, emailStopped: "Key not found" });
    expect(attempts).toBe(1);
    expect(pushes.map((p) => p.to)).toEqual(["https://fcm.googleapis.com/fcm/send/alice"]);

    // An hour later: no second push just because the email failed.
    await sendDueNotifications(new Date("2026-12-07T10:30:00Z"));
    expect(pushes).toHaveLength(1);
  });

  it("skips the digest when there's nothing to remind about", async () => {
    const a = await signedInAgent("alice");
    await a.put("/api/notifications").send({ reminderEmail: true, reminderHour: 0 }).expect(200);
    expect(await sendDueNotifications(new Date("2026-12-08T10:00:00Z"))).toMatchObject({ digests: 0 });
    expect(mail).toHaveLength(0);
  });

  it("the cron endpoint needs the secret", async () => {
    await request(app).post("/api/internal/send-notifications").expect(401);
  });
});

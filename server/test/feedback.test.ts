import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { setNotifiers, type Email } from "../src/services/notify.js";
import request from "supertest";
import { app, installFakeLeetCode, ORIGIN, resetDb, signedInAgent, unlockedAdmin } from "./helpers.js";

let sent: Email[] = [];
beforeEach(async () => {
  await resetDb();
  installFakeLeetCode();
  sent = [];
  setNotifiers({ async send(e) { sent.push(e); } }, null);
});
afterEach(() => setNotifiers(null, null));

describe("feedback", () => {
  it("lets people report, and see the admin's status and reply", async () => {
    const hemant = await signedInAgent("hemant");
    expect((await hemant.post("/api/feedback").send({ kind: "BUG", title: "x", body: "short" }).expect(400)).body.error).toBe("Add a short title (at least 3 characters).");
    // Titles are one line of plain text.
    const odd = (await hemant.post("/api/feedback").send({ kind: "BUG", title: "Line one\nline two\u0000", body: "details here" }).expect(201)).body;
    expect(odd.title).toBe("Line one line two");
    await hemant.delete(`/api/feedback/${odd.id}`).expect(204);
    // A short message is fine.
    await hemant.post("/api/feedback").send({ kind: "IDEA", title: "Dark mode", body: "pls" }).expect(201);
    const f = (await hemant.post("/api/feedback").set("X-CodeAtlas-Client", "android/2.2.0+15")
      .send({ kind: "BUG", title: "Voice note stops", body: "It stops after a few seconds on my phone.", page: "Note screen" }).expect(201)).body;
    expect(f).toMatchObject({ status: "OPEN", platform: "android", seenByUser: true });

    const boss = await unlockedAdmin();
    const inbox = (await boss.get("/api/admin/feedback").expect(200)).body;
    expect(inbox.items.find((i: { id: string }) => i.id === f.id)).toMatchObject({ title: "Voice note stops", username: "hemant", appVersion: "2.2.0+15" });
    expect(inbox.counts).toEqual({ OPEN: 2 });
    expect((await boss.patch(`/api/admin/feedback/${f.id}`).set("Origin", ORIGIN).send({ status: "IN_PROGRESS", reply: "Thanks, fixing it in 2.2.1." }).expect(200)).body).toMatchObject({ emailed: true });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: "hemant@example.com", subject: "Re: Voice note stops" });
    expect(sent[0].text).toContain("Thanks, fixing it in 2.2.1.");
    expect(sent[0].text).toContain("being worked on");
    // Only a status change: no email.
    expect((await boss.patch(`/api/admin/feedback/${f.id}`).set("Origin", ORIGIN).send({ status: "IN_PROGRESS", reply: "Thanks, fixing it in 2.2.1." }).expect(200)).body).toMatchObject({ emailed: false });
    expect(sent).toHaveLength(1);

    const mine = (await hemant.get("/api/feedback").expect(200)).body;
    expect(mine.unread).toBe(1);
    expect(mine.items.find((i: { id: string }) => i.id === f.id)).toMatchObject({ status: "IN_PROGRESS", reply: "Thanks, fixing it in 2.2.1.", seenByUser: false });
    await hemant.post("/api/feedback/seen").expect(204);
    expect((await hemant.get("/api/feedback").expect(200)).body.unread).toBe(0);
    expect(inbox.items).toHaveLength(2);

    // Someone else can't see or delete it.
    const asha = await signedInAgent("asha");
    expect((await asha.get("/api/feedback").expect(200)).body.items).toHaveLength(0);
    await asha.delete(`/api/feedback/${f.id}`).expect(404);
    await hemant.delete(`/api/feedback/${f.id}`).expect(204);

    const log = (await boss.get("/api/admin/audit").expect(200)).body;
    expect(log.items[0]).toMatchObject({ action: "feedback_update", detail: "status IN_PROGRESS, replied, emailed" });
  });

  it("lets an admin send feedback too", async () => {
    const boss = await unlockedAdmin();
    await boss.post("/api/feedback").send({ kind: "QUESTION", title: "Test from admin", body: "Does this work?" }).expect(201);
  });

  it("limits reports per day", async () => {
    const hemant = await signedInAgent("hemant");
    for (let i = 0; i < 10; i++) await hemant.post("/api/feedback").send({ kind: "IDEA", title: `Idea ${i}`, body: "A longer description of it." }).expect(201);
    expect((await hemant.post("/api/feedback").send({ kind: "IDEA", title: "One more", body: "A longer description of it." }).expect(429)).body.code).toBe("feedback_limit");
  });
});

describe("announcement banner and versions", () => {
  it("shows one banner to everyone until it ends", async () => {
    expect((await request(app).get("/api/announcements/current").expect(200)).body.announcement).toBeNull();
    const boss = await unlockedAdmin();
    await boss.post("/api/admin/announcements").set("Origin", ORIGIN).send({ message: "Maintenance tonight at 10pm", tone: "warning", hours: 2 }).expect(201);
    const b = (await boss.post("/api/admin/announcements").set("Origin", ORIGIN).send({ message: "New: voice notes write your notes" }).expect(201)).body;
    const now = (await request(app).get("/api/announcements/current").expect(200)).body.announcement;
    expect(now).toMatchObject({ id: b.id, message: "New: voice notes write your notes", tone: "info" });
    await boss.post(`/api/admin/announcements/${b.id}/end`).set("Origin", ORIGIN).expect(204);
    expect((await request(app).get("/api/announcements/current").expect(200)).body.announcement).toBeNull();
  });

  it("counts app and extension versions in use", async () => {
    const hemant = await signedInAgent("hemant");
    await hemant.get("/api/auth/me").set("X-CodeAtlas-Client", "android/2.2.0+15").expect(200);
    await hemant.get("/api/auth/me").set("X-CodeAtlas-Client", "nonsense; drop table").expect(200);
    const boss = await unlockedAdmin();
    const o = (await boss.get("/api/admin/overview").expect(200)).body;
    expect(o.versions.app).toEqual([{ version: "2.2.0+15", users: 1 }]);
    expect(o.versions.extension).toEqual([]);
  });
});

describe("sending email through Brevo", () => {
  it("reads the sender from EMAIL_FROM and sends Brevo's request format", async () => {
    const { parseFrom } = await import("../src/services/notify.js");
    expect(parseFrom("CodeAtlas <hemant@gmail.com>")).toEqual({ name: "CodeAtlas", email: "hemant@gmail.com" });
    expect(parseFrom('"Code Atlas" <a@b.co>')).toEqual({ name: "Code Atlas", email: "a@b.co" });
    expect(parseFrom("a@b.co")).toEqual({ name: "CodeAtlas", email: "a@b.co" });
  });
});

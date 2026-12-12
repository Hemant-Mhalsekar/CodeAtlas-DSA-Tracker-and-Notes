import { Router } from "express";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/index.js";
import { pushSubscriptions, users } from "../db/schema.js";
import { env } from "../env.js";
import { badRequest, HttpError } from "../lib/http.js";
import { denyDemo } from "../lib/demo.js";
import { isTimeZone, localParts, zonedMidnight } from "../lib/tz.js";
import { currentUser, requireAuth } from "../middleware/requireAuth.js";
import { digestEmail, digestPush, pushToUser } from "../services/digest.js";
import { getMailer, getPusher, MailError, verifyUnsubscribe } from "../services/notify.js";
import { buildReminders } from "../services/reminders.js";

export const notificationsRouter = Router();

// Push services used by Chrome/Edge/Android (FCM), Firefox (Mozilla), Safari/iOS (Apple) and Windows (WNS).
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^([a-z0-9-]+\.)*push\.apple\.com$/, /^([a-z0-9-]+\.)*notify\.windows\.com$/];
export function isPushServiceUrl(value: string) {
  try {
    const u = new URL(value);
    return u.protocol === "https:" && !u.port && !u.username && !u.password && PUSH_HOSTS.some((h) => h.test(u.hostname));
  } catch {
    return false;
  }
}

const settingsOf = (u: typeof users.$inferSelect) => ({
  reminderEmail: u.reminderEmail, reminderPush: u.reminderPush, weeklyEmail: u.weeklyEmail, reminderHour: u.reminderHour, timezone: u.timezone, email: u.email,
});

/** One-click unsubscribe from the email footer; works without logging in. */
notificationsRouter.get("/unsubscribe", async (req, res) => {
  const { u, t } = z.object({ u: z.string().min(1), t: z.string().min(1) }).parse(req.query);
  const ok = verifyUnsubscribe(u, t);
  if (ok) await db.update(users).set({ reminderEmail: false, weeklyEmail: false }).where(eq(users.id, u));
  res.status(ok ? 200 : 400).type("html").send(`<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>CodeAtlas emails</title></head>
<body style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;background:#f6f6f9;display:grid;place-items:center;min-height:100vh;margin:0">
<div style="background:#fff;border:1px solid #e7e7ee;border-radius:16px;padding:32px;max-width:420px;text-align:center">
<h1 style="font-size:20px;margin:0 0 8px">${ok ? "You're unsubscribed" : "This link isn't valid"}</h1>
<p style="color:#5c5c6b;font-size:14px">${ok ? "CodeAtlas won't email you reminders or weekly reports any more." : "Open CodeAtlas settings to change your email preferences."}</p>
<a href="${env.CLIENT_URL}/settings#notifications" style="color:#5b3fd6;font-size:14px">Notification settings</a></div></body></html>`);
});
// Mail clients' one-click unsubscribe (RFC 8058) uses POST.
notificationsRouter.post("/unsubscribe", async (req, res) => {
  const { u, t } = z.object({ u: z.string().min(1), t: z.string().min(1) }).parse(req.query);
  if (!verifyUnsubscribe(u, t)) throw badRequest("Invalid link.", "bad_token");
  await db.update(users).set({ reminderEmail: false, weeklyEmail: false }).where(eq(users.id, u));
  res.json({ ok: true });
});

notificationsRouter.use(requireAuth);

notificationsRouter.get("/", async (req, res) => {
  const user = currentUser(req);
  const devices = await db.select({ endpoint: pushSubscriptions.endpoint }).from(pushSubscriptions).where(eq(pushSubscriptions.userId, user.id));
  res.json({
    settings: settingsOf(user),
    emailAvailable: Boolean(getMailer()),
    pushPublicKey: getPusher() ? env.VAPID_PUBLIC_KEY : null,
    pushDevices: devices.map((d) => d.endpoint),
  });
});

notificationsRouter.put("/", async (req, res) => {
  const user = currentUser(req);
  const input = z.object({
    reminderEmail: z.boolean().optional(),
    reminderPush: z.boolean().optional(),
    weeklyEmail: z.boolean().optional(),
    reminderHour: z.number().int().min(0).max(23).optional(),
    timezone: z.string().refine(isTimeZone, "Unknown timezone").optional(),
  }).parse(req.body);
  if (input.reminderEmail || input.weeklyEmail) denyDemo(user, "Email");
  const [row] = await db.update(users).set(input).where(eq(users.id, user.id)).returning();
  res.json({ settings: settingsOf(row) });
});

notificationsRouter.post("/push/subscribe", async (req, res) => {
  const user = currentUser(req);
  const sub = z.object({
    // Only real browser push services: the server sends requests to this address, so arbitrary URLs could reach internal hosts.
    endpoint: z.string().max(2000).refine(isPushServiceUrl, "That isn't a browser push service address."),
    keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
  }).parse(req.body);
  await db.insert(pushSubscriptions).values({ userId: user.id, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth, userAgent: req.get("user-agent")?.slice(0, 200) ?? null })
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: { userId: user.id, p256dh: sub.keys.p256dh, auth: sub.keys.auth } });
  await db.update(users).set({ reminderPush: true }).where(eq(users.id, user.id));
  res.status(201).json({ ok: true });
});

notificationsRouter.post("/push/unsubscribe", async (req, res) => {
  const user = currentUser(req);
  const { endpoint } = z.object({ endpoint: z.string().min(1) }).parse(req.body);
  await db.delete(pushSubscriptions).where(and(eq(pushSubscriptions.userId, user.id), eq(pushSubscriptions.endpoint, endpoint)));
  const left = await db.select({ id: pushSubscriptions.id }).from(pushSubscriptions).where(eq(pushSubscriptions.userId, user.id));
  if (!left.length) await db.update(users).set({ reminderPush: false }).where(eq(users.id, user.id));
  res.json({ ok: true, devices: left.length });
});

/** Sends today's digest right now (or a sample when there's nothing due), to check it arrives. */
notificationsRouter.post("/test", async (req, res) => {
  const user = currentUser(req);
  const { channel } = z.object({ channel: z.enum(["email", "push"]) }).parse(req.body);
  const now = new Date();
  const { day, hour } = localParts(now, user.timezone);
  let list = await buildReminders(user, day, hour, zonedMidnight(day, user.timezone), now);
  if (!list.length) list = [{ id: "test", kind: "test", title: "Notifications are working", body: "Nothing due today. This is what a reminder looks like.", href: "/dashboard", tone: "success" }];
  if (channel === "email") {
    denyDemo(user, "Email");
    const mailer = getMailer();
    if (!mailer) throw badRequest("Email isn't set up on this server yet.", "email_unavailable");
    try {
      await mailer.send(digestEmail(user, list));
    } catch (err) {
      // Show the email service's reason (wrong key, unverified sender, blocked IP…) instead of a bare 500.
      if (err instanceof MailError) throw new HttpError(502, `The email service refused it: ${err.message}`, "email_failed");
      throw err;
    }
    return res.json({ ok: true, sent: 1 });
  }
  if (!getPusher()) throw badRequest("Push isn't set up on this server yet.", "push_unavailable");
  const sent = await pushToUser(user.id, digestPush(list));
  if (!sent) throw badRequest("No device is subscribed. Turn on push in this browser first.", "no_devices");
  res.json({ ok: true, sent });
});

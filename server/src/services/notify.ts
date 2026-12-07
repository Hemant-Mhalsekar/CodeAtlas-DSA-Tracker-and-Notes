/**
 * Outgoing notifications: email (Resend's HTTP API) and browser push (Web Push).
 * Both are swappable so tests can capture what would be sent.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import * as webpush from "web-push";
import { env, emailEnabled, pushEnabled } from "../env.js";

/** Resend rejected the email; `message` is Resend's own explanation. */
export class MailError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export interface Email { to: string; subject: string; html: string; text: string; headers?: Record<string, string> }
export interface Mailer { send(e: Email): Promise<void> }
export interface PushTarget { endpoint: string; p256dh: string; auth: string }
export interface PushMessage { title: string; body: string; url: string; tag?: string }
/** Resolves "gone" when the subscription no longer exists and should be deleted. */
export interface Pusher { send(t: PushTarget, m: PushMessage): Promise<"ok" | "gone"> }

const resendMailer: Mailer = {
  async send(e) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: env.EMAIL_FROM, to: [e.to], subject: e.subject, html: e.html, text: e.text, headers: e.headers }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { message?: string; name?: string } | null;
      throw new MailError(body?.message ?? `Resend responded with ${res.status}.`, res.status);
    }
  },
};

if (pushEnabled) webpush.setVapidDetails(env.VAPID_SUBJECT, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
const webPusher: Pusher = {
  async send(t, m) {
    try {
      await webpush.sendNotification({ endpoint: t.endpoint, keys: { p256dh: t.p256dh, auth: t.auth } }, JSON.stringify(m), { TTL: 12 * 3600 });
      return "ok";
    } catch (err) {
      const code = (err as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) return "gone";
      throw err;
    }
  },
};

let mailer: Mailer | null = emailEnabled ? resendMailer : null;
let pusher: Pusher | null = pushEnabled ? webPusher : null;
export const getMailer = () => mailer;
export const getPusher = () => pusher;
/** Tests swap these in. */
export const setNotifiers = (m: Mailer | null, p: Pusher | null) => {
  mailer = m;
  pusher = p;
};

// ---- Unsubscribe links (no login needed) ----

const sign = (userId: string) => createHmac("sha256", env.JWT_SECRET).update(`unsubscribe:${userId}`).digest("base64url").slice(0, 32);
export const unsubscribeUrl = (userId: string) => `${env.SERVER_URL}/api/notifications/unsubscribe?u=${encodeURIComponent(userId)}&t=${sign(userId)}`;
export function verifyUnsubscribe(userId: string, token: string) {
  const a = Buffer.from(sign(userId));
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

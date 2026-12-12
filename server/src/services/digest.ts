/**
 * The scheduled sender: every hour, for each user whose local time has reached their reminder hour,
 * send today's reminders once (email and/or push), and on Mondays last week's report by email.
 */
import { and, eq, or } from "drizzle-orm";
import { db } from "../db/index.js";
import { pushSubscriptions, users, type User } from "../db/schema.js";
import { env } from "../env.js";
import { localParts, zonedMidnight } from "../lib/tz.js";
import { friendIds } from "../routes/social.js";
import { getMailer, getPusher, MailError, unsubscribeUrl, type PushMessage } from "./notify.js";
import { addDay } from "./planning.js";
import { buildReminders, type Reminder } from "./reminders.js";
import { getWeeklyReport } from "./report.js";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const app = (path: string) => `${env.CLIENT_URL}${path}`;
const firstName = (u: User) => (u.displayName ?? u.username).split(" ")[0];

function layout(u: User, title: string, inner: string, footerNote: string) {
  return `<!doctype html><html><body style="margin:0;background:#f6f6f9;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#17171d">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border:1px solid #e7e7ee;border-radius:16px">
<tr><td style="padding:24px 28px 8px"><p style="margin:0;font-weight:700;font-size:16px;color:#5b3fd6">CodeAtlas</p>
<h1 style="margin:12px 0 4px;font-size:20px">${esc(title)}</h1><p style="margin:0;color:#5c5c6b;font-size:14px">Hi ${esc(firstName(u))},</p></td></tr>
<tr><td style="padding:8px 28px 24px">${inner}</td></tr>
<tr><td style="padding:16px 28px;border-top:1px solid #e7e7ee;color:#8b8b99;font-size:12px">${footerNote} <a href="${app("/settings#notifications")}" style="color:#5b3fd6">Change settings</a> · <a href="${unsubscribeUrl(u.id)}" style="color:#8b8b99">Unsubscribe from emails</a></td></tr>
</table></td></tr></table></body></html>`;
}

export function digestEmail(u: User, list: Reminder[]) {
  const subject = list.length === 1 ? list[0].title : `${list[0].title} + ${list.length - 1} more`;
  const rows = list.map((r) => `<tr><td style="padding:10px 0;border-bottom:1px solid #f0f0f4"><a href="${app(r.href)}" style="color:#17171d;text-decoration:none"><b style="font-size:14px">${esc(r.title)}</b><br><span style="color:#5c5c6b;font-size:13px">${esc(r.body)}</span></a></td></tr>`).join("");
  const html = layout(u, "Today on CodeAtlas", `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>
<p style="margin:20px 0 0"><a href="${app("/dashboard")}" style="display:inline-block;background:#5b3fd6;color:#fff;padding:10px 18px;border-radius:10px;text-decoration:none;font-weight:600;font-size:14px">Open CodeAtlas</a></p>`,
  `You get this daily at ${u.reminderHour}:00 (${esc(u.timezone)}) when there's something to do.`);
  const text = `Today on CodeAtlas\n\n${list.map((r) => `- ${r.title}: ${r.body} (${app(r.href)})`).join("\n")}\n\nSettings: ${app("/settings#notifications")}\nUnsubscribe: ${unsubscribeUrl(u.id)}`;
  return { to: u.email, subject, html, text, headers: { "List-Unsubscribe": `<${unsubscribeUrl(u.id)}>` } };
}

export function digestPush(list: Reminder[]): PushMessage {
  return list.length === 1
    ? { title: list[0].title, body: list[0].body, url: list[0].href, tag: "codeatlas-digest" }
    : { title: list[0].title, body: `${list.slice(1, 3).map((r) => r.title).join(" · ")}${list.length > 3 ? ` · +${list.length - 3} more` : ""}`, url: "/dashboard", tag: "codeatlas-digest" };
}

export function weeklyEmail(u: User, r: Awaited<ReturnType<typeof getWeeklyReport>>) {
  const fmt = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const range = `${fmt(r.week.start)} – ${fmt(r.week.end)}`;
  const stat = (label: string, value: string) => `<td style="padding:10px;background:#f6f6f9;border-radius:10px;text-align:center"><b style="font-size:20px">${esc(value)}</b><br><span style="color:#5c5c6b;font-size:12px">${label}</span></td>`;
  const html = layout(u, "Your week in review", `<p style="margin:0 0 14px;color:#5c5c6b;font-size:13px">${esc(range)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="6"><tr>${stat("solved", String(r.solved.total))}${stat("active days", `${r.solved.activeDays}/7`)}${stat("revised", String(r.revision.total))}${stat("focus", r.focus.minutes < 60 ? `${r.focus.minutes}m` : `${Math.floor(r.focus.minutes / 60)}h ${r.focus.minutes % 60}m`)}</tr></table>
${r.highlights.length ? `<ul style="padding-left:18px;margin:16px 0 0;font-size:14px;line-height:1.6">${r.highlights.map((h) => `<li>${esc(h)}</li>`).join("")}</ul>` : `<p style="font-size:14px">A quiet week. A couple of problems a day adds up fast.</p>`}
<p style="margin:20px 0 0"><a href="${app(`/report?week=${r.week.start}`)}" style="display:inline-block;background:#5b3fd6;color:#fff;padding:10px 18px;border-radius:10px;text-decoration:none;font-weight:600;font-size:14px">See the full report</a></p>`,
  "You get this every Monday.");
  const text = `Your week in review (${range})\n\nSolved ${r.solved.total}, active ${r.solved.activeDays}/7 days, revised ${r.revision.total}.\n${r.highlights.map((h) => `- ${h}`).join("\n")}\n\nFull report: ${app(`/report?week=${r.week.start}`)}\nUnsubscribe: ${unsubscribeUrl(u.id)}`;
  return { to: u.email, subject: `Your CodeAtlas week: ${r.solved.total} solved`, html, text, headers: { "List-Unsubscribe": `<${unsubscribeUrl(u.id)}>` } };
}

/** Sends push to all of a user's devices; deletes subscriptions the browser has dropped. Returns how many got it. */
export async function pushToUser(userId: string, m: PushMessage) {
  const pusher = getPusher();
  if (!pusher) return 0;
  const subs = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
  let sent = 0;
  for (const s of subs) {
    try {
      if ((await pusher.send(s, m)) === "gone") await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, s.id));
      else sent++;
    } catch (err) {
      console.warn("[push] failed", err instanceof Error ? err.message : err);
    }
  }
  return sent;
}

export async function sendDueNotifications(now = new Date()) {
  const mailer = getMailer();
  // Demo sandboxes never get email (their addresses aren't real; sending would waste the daily quota).
  const candidates = await db.select().from(users).where(and(
    eq(users.isDemo, false),
    or(eq(users.reminderEmail, true), eq(users.reminderPush, true), eq(users.weeklyEmail, true)),
  ));
  const result = { checked: candidates.length, digests: 0, weekly: 0, errors: 0, emailStopped: null as string | null };
  // If the email service refuses us outright (bad key, unverified sender, daily limit), stop
  // emailing for this run instead of failing the same way for everyone; push still goes out.
  let emailOk = Boolean(mailer);
  const sendEmail = async (email: Parameters<NonNullable<typeof mailer>["send"]>[0]) => {
    if (!emailOk || !mailer) return false;
    try {
      await mailer.send(email);
      return true;
    } catch (err) {
      result.errors++;
      if (err instanceof MailError && [400, 401, 402, 403, 429].includes(err.status)) {
        emailOk = false;
        result.emailStopped = err.message;
      }
      console.error("[notify] email failed", err instanceof Error ? err.message : err);
      return false;
    }
  };
  for (const u of candidates) {
    try {
      const { day, hour, weekday } = localParts(now, u.timezone);
      if (hour < u.reminderHour) continue;

      if ((u.reminderEmail || u.reminderPush) && u.lastDigestDate !== day) {
        const list = await buildReminders(u, day, hour, zonedMidnight(day, u.timezone), now);
        if (list.length) {
          // Push and email are independent: one failing doesn't stop (or repeat) the other.
          if (u.reminderPush) await pushToUser(u.id, digestPush(list)).catch((err) => {
            result.errors++;
            console.error("[notify] push failed", err instanceof Error ? err.message : err);
          });
          if (u.reminderEmail) await sendEmail(digestEmail(u, list));
          result.digests++;
        }
        // Once a day, even if a channel failed: a failure must not mean a reminder every hour.
        await db.update(users).set({ lastDigestDate: day }).where(eq(users.id, u.id));
      }

      if (u.weeklyEmail && emailOk && weekday === 1 && u.lastWeeklyDate !== day) {
        const start = addDay(day, -7);
        const report = await getWeeklyReport(u.id, start, zonedMidnight(start, u.timezone), day, await friendIds(u.id));
        if (await sendEmail(weeklyEmail(u, report))) {
          await db.update(users).set({ lastWeeklyDate: day }).where(eq(users.id, u.id));
          result.weekly++;
        }
      }
    } catch (err) {
      result.errors++;
      console.error(`[notify] user ${u.id} failed`, err instanceof Error ? err.message : err);
    }
  }
  return result;
}

const STATUS_WORDS: Record<string, string> = { OPEN: "received", PLANNED: "planned", IN_PROGRESS: "being worked on", DONE: "done", WONT_DO: "not planned" };

/** Tells someone the admin replied to their bug report, idea or question. */
export function feedbackReplyEmail(u: User, f: { title: string; reply: string; status: string }) {
  const status = STATUS_WORDS[f.status] ?? f.status.toLowerCase();
  const html = layout(u, "We replied to your feedback", `<p style="margin:0 0 12px;font-size:14px;color:#5c5c6b">About <b style="color:#17171d">${esc(f.title)}</b> (now ${esc(status)}):</p>
<div style="background:#f6f6f9;border-radius:12px;padding:14px 16px;font-size:14px;line-height:1.5;white-space:pre-wrap">${esc(f.reply)}</div>
<p style="margin:20px 0 0"><a href="${app("/feedback")}" style="display:inline-block;background:#5b3fd6;color:#fff;padding:10px 18px;border-radius:10px;text-decoration:none;font-weight:600;font-size:14px">See it on CodeAtlas</a></p>`,
  "You get this because you sent feedback.");
  const text = `We replied to your feedback about "${f.title}" (now ${status}):\n\n${f.reply}\n\nSee it on CodeAtlas: ${app("/feedback")}`;
  return { to: u.email, subject: `Re: ${f.title}`, html, text, headers: { "List-Unsubscribe": `<${unsubscribeUrl(u.id)}>` } };
}

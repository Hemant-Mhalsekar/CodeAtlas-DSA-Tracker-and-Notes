import { Router } from "express";
import { timingSafeEqual } from "node:crypto";
import { env } from "../env.js";
import { HttpError } from "../lib/http.js";
import { syncAllUsers } from "../jobs/cron.js";
import { sendDueNotifications } from "../services/digest.js";
import { cleanupDemoUsers } from "../services/demo.js";
import { recordJob } from "../services/jobs.js";

export const internalRouter = Router();

let running = false;

function authorized(header: string | undefined): boolean {
  if (!env.CRON_SECRET || !header?.startsWith("Bearer ")) return false;
  const given = Buffer.from(header.slice(7));
  const expected = Buffer.from(env.CRON_SECRET);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * Called by a scheduled GitHub Action. On Render's free plan the server sleeps when idle, so the
 * in-process cron can't be relied on; this request wakes it up and starts a sync in the background.
 */
internalRouter.post("/sync-all", (req, res) => {
  if (!authorized(req.headers.authorization)) throw new HttpError(401, "Not allowed.", "unauthorized");
  if (running) return void res.status(202).json({ started: false, reason: "already running" });
  running = true;
  syncAllUsers()
    .catch((e) => console.error("[sync] failed", e))
    .finally(() => {
      running = false;
    });
  res.status(202).json({ started: true });
});

/** Called hourly by a scheduled GitHub Action: sends daily digests and Monday weekly reports that are due. */
internalRouter.post("/send-notifications", async (req, res) => {
  if (!authorized(req.headers.authorization)) throw new HttpError(401, "Not allowed.", "unauthorized");
  const result = await recordJob("notifications", async () => {
    const removedDemos = await cleanupDemoUsers();
    return { ...(await sendDueNotifications()), removedDemos };
  }, (r) => `${r.digests} digests, ${r.weekly} weekly emails, ${r.errors} errors; ${r.removedDemos} old demos removed${r.emailStopped ? `; email stopped: ${r.emailStopped}` : ""}`);
  res.json(result);
});

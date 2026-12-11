import { and, eq, lt, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import { jobRuns } from "../db/schema.js";

export const JOBS = { sync: "LeetCode sync", notifications: "Reminders & weekly emails", prewarm: "AI answers for NeetCode 150" } as const;
export type JobName = keyof typeof JOBS;

/**
 * Runs a background job and records when it ran, whether it worked and a one-line summary, for
 * the admin page. `fn` returns the summary. Keeps the last 50 runs of each job.
 */
export async function recordJob<T>(job: JobName, fn: () => Promise<T>, summarize: (result: T) => string): Promise<T> {
  const [run] = await db.insert(jobRuns).values({ job }).returning({ id: jobRuns.id }).catch(() => [null]);
  try {
    const result = await fn();
    if (run) await db.update(jobRuns).set({ finishedAt: new Date(), ok: true, summary: summarize(result).slice(0, 300) }).where(eq(jobRuns.id, run.id)).catch(() => undefined);
    return result;
  } catch (e) {
    if (run) await db.update(jobRuns).set({ finishedAt: new Date(), ok: false, summary: (e instanceof Error ? e.message : String(e)).slice(0, 300) }).where(eq(jobRuns.id, run.id)).catch(() => undefined);
    throw e;
  } finally {
    await trim(job).catch(() => undefined);
  }
}

async function trim(job: JobName) {
  const [cut] = await db.select({ at: jobRuns.startedAt }).from(jobRuns).where(eq(jobRuns.job, job))
    .orderBy(sql`${jobRuns.startedAt} desc`).offset(50).limit(1);
  if (cut) await db.delete(jobRuns).where(and(eq(jobRuns.job, job), lt(jobRuns.startedAt, cut.at)));
}

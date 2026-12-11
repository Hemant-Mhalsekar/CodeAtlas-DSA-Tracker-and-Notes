/**
 * Pre-generates the shared AI answers ("why this pattern" and the three hint levels) for the
 * NeetCode 150, so most people get an instant, free answer. Started from the admin page; runs in
 * the background at no more than half the AI rate, skips answers that already exist, and can be
 * stopped and started again.
 */
import { and, eq, inArray } from "drizzle-orm";
import { db } from "../db/index.js";
import { aiShared, problems } from "../db/schema.js";
import { bareProblem, generateShared, hintPrompt, patternPrompt } from "./ai.js";
import { recordJob } from "./jobs.js";
import { NEETCODE } from "./learn.js";
import { ensureLeetCodeProblem } from "./problems.js";

const LIST = NEETCODE.filter((p) => p.nc150);
/** The answers made for each problem: [kind, key suffix, max tokens]. */
const ANSWERS = [["pattern", "", 500], ["hint", ":1", 300], ["hint", ":2", 300], ["hint", ":3", 600]] as const;

export interface PrewarmState {
  running: boolean;
  stopping: boolean;
  startedAt: string | null;
  finishedAt: string | null;
  problemsDone: number;
  problemsTotal: number;
  generated: number;
  failed: number;
  current: string | null;
  lastError: string | null;
}

const state: PrewarmState = { running: false, stopping: false, startedAt: null, finishedAt: null, problemsDone: 0, problemsTotal: LIST.length, generated: 0, failed: 0, current: null, lastError: null };

export const prewarmState = (): PrewarmState => ({ ...state });

/** How many NeetCode 150 problems already have all four shared answers. */
export async function prewarmCoverage() {
  const rows = await db.select({ id: problems.id }).from(problems).where(inArray(problems.slug, LIST.map((p) => p.slug)));
  if (!rows.length) return { complete: 0, total: LIST.length };
  const shared = await db.select({ kind: aiShared.kind, key: aiShared.key }).from(aiShared)
    .where(inArray(aiShared.kind, ["pattern", "hint"]));
  const have = new Set(shared.map((s) => `${s.kind}|${s.key}`));
  const complete = rows.filter((r) => ANSWERS.every(([kind, suffix]) => have.has(`${kind}|${r.id}${suffix}`))).length;
  return { complete, total: LIST.length };
}

export function startPrewarm(): boolean {
  if (state.running) return false;
  Object.assign(state, { running: true, stopping: false, startedAt: new Date().toISOString(), finishedAt: null, problemsDone: 0, generated: 0, failed: 0, current: null, lastError: null });
  void recordJob("prewarm", run, (r) => `${r.generated} answers made, ${r.failed} failed, ${r.problemsDone}/${r.problemsTotal} problems${r.stopped ? " (stopped)" : ""}`)
    .catch((e) => {
      state.lastError = e instanceof Error ? e.message : String(e);
    })
    .finally(() => {
      Object.assign(state, { running: false, stopping: false, current: null, finishedAt: new Date().toISOString() });
    });
  return true;
}

export function stopPrewarm() {
  if (state.running) state.stopping = true;
}

async function run() {
  for (const nc of LIST) {
    if (state.stopping) break;
    state.current = nc.title;
    try {
      const problem = await ensureLeetCodeProblem(nc.slug, { title: nc.title, difficulty: nc.difficulty });
      if (!problem) throw new Error(`couldn't find ${nc.slug}`);
      const p = bareProblem(problem);
      for (const [kind, suffix, maxTokens] of ANSWERS) {
        if (state.stopping) break;
        const key = `${problem.id}${suffix}`;
        const exists = await db.query.aiShared.findFirst({ where: and(eq(aiShared.kind, kind), eq(aiShared.key, key)) });
        if (exists) continue;
        try {
          const prompt = kind === "pattern" ? patternPrompt(p) : hintPrompt(p, Number(suffix.slice(1)) as 1 | 2 | 3);
          await generateShared(kind, key, prompt, maxTokens);
          state.generated++;
        } catch (e) {
          state.failed++;
          state.lastError = e instanceof Error ? e.message : String(e);
          // The AI is down or the key is wrong: no point carrying on through 600 answers.
          if (state.failed >= 10 && state.generated === 0) throw new Error(`Stopped after 10 failures: ${state.lastError}`);
        }
      }
    } catch (e) {
      if (e instanceof Error && e.message.startsWith("Stopped after")) throw e;
      state.failed++;
      state.lastError = e instanceof Error ? e.message : String(e);
    }
    state.problemsDone++;
  }
  return { ...state, stopped: state.stopping };
}

/** Tests: wait for a run to finish. */
export async function prewarmIdle() {
  while (state.running) await new Promise((r) => setTimeout(r, 10));
}

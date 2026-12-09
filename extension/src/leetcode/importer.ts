import { send, sleep, type ImportState, type SolvedProblem } from "../shared";
import { findFirstAcceptedDates, getSignedInUser, getSolvedProblems, getSubmissionCode, languageName, latestAcceptedFor, LeetCodeApiError } from "./api";

const CHUNK = 500;

function report(state: ImportState) {
  void send({ type: "LC_IMPORT_PROGRESS", state });
}

/** Full-history import. Runs in the leetcode.com tab; uploads go through the background worker. */
export async function runImport(relink = false): Promise<void> {
  let leetcodeUsername = "";
  try {
    report({ phase: "starting", message: "Checking your LeetCode login…", progress: 0.02 });
    leetcodeUsername = await getSignedInUser();

    report({ phase: "listing", message: "Reading your solved problems…", progress: 0.05, leetcodeUsername });
    const { problems, method } = await getSolvedProblems((message, f) =>
      report({ phase: "listing", message, progress: 0.05 + f * 0.3, leetcodeUsername }),
    );

    // Fill in exact first-accepted dates where we can. Optional: failures here don't stop the import.
    const needsDate = new Set(problems.map((p) => p.slug));
    if (needsDate.size) {
      try {
        const dates = await findFirstAcceptedDates(needsDate, (message, f) =>
          report({ phase: "dating", message, progress: 0.35 + f * 0.45, leetcodeUsername, found: problems.length, method }),
        );
        for (const p of problems) {
          const d = dates.get(p.slug);
          if (d && (!p.solvedAt || d < p.solvedAt)) p.solvedAt = d;
        }
      } catch (e) {
        if (e instanceof LeetCodeApiError && e.code === "rate_limited") throw e;
        // Keep whatever dates the solved-list method gave us.
      }
    }

    let added = 0;
    let updated = 0;
    for (let i = 0; i < problems.length || i === 0; i += CHUNK) {
      const chunk: SolvedProblem[] = problems.slice(i, i + CHUNK);
      report({ phase: "uploading", message: `Saving to CodeAtlas… (${Math.min(i + CHUNK, problems.length)}/${problems.length})`, progress: 0.8 + 0.2 * (i / Math.max(1, problems.length)), leetcodeUsername, found: problems.length, method });
      const reply = await send<{ added: number; updated: number }>({ type: "LC_IMPORT_CHUNK", leetcodeUsername, problems: chunk, relink });
      if (!reply.ok) throw Object.assign(new Error(reply.error), { code: reply.code });
      added += reply.data.added;
      updated += reply.data.updated;
      if (!problems.length) break;
    }

    report({
      phase: "done",
      message: `Imported ${problems.length} solved problems (${added} new).`,
      progress: 1,
      found: problems.length,
      added,
      updated,
      leetcodeUsername,
      method,
      finishedAt: Date.now(),
    });
  } catch (e) {
    const err = e as Error & { code?: string };
    report({ phase: "error", message: err.message, progress: 0, error: err.message, errorCode: err.code, leetcodeUsername, finishedAt: Date.now() });
  }
}

/**
 * Saves the code of your latest Accepted submission into every problem note that has no code yet.
 * Never overwrites code already in a note.
 */
export async function runCodeImport(): Promise<void> {
  const kind = "code" as const;
  try {
    report({ kind, phase: "starting", message: "Checking your LeetCode login…", progress: 0.02 });
    await getSignedInUser();
    const targets = await send<{ slugs: string[] }>({ type: "LC_CODE_TARGETS" });
    if (!targets.ok) throw Object.assign(new Error(targets.error), { code: targets.code });
    const wanted = new Set(targets.data.slugs);
    if (!wanted.size) {
      report({ kind, phase: "done", message: "Every problem in your list already has code saved.", progress: 1, finishedAt: Date.now() });
      return;
    }

    const found = await latestAcceptedFor(wanted, (message, f) => report({ kind, phase: "listing", message, progress: 0.05 + f * 0.45 }));

    // The submissions list usually includes code; fetch it one by one where it doesn't.
    const items: { slug: string; code: string; codeLanguage: string | null }[] = [];
    let i = 0;
    for (const [slug, sub] of found) {
      i++;
      let code = sub.code;
      let lang = sub.lang ?? null;
      if (!code?.trim() && sub.id) {
        report({ kind, phase: "dating", message: `Reading your code… ${i} of ${found.size}`, progress: 0.5 + 0.35 * (i / found.size) });
        const d = await getSubmissionCode(sub.id).catch((e) => {
          if (e instanceof LeetCodeApiError && e.code === "rate_limited") throw e;
          return null;
        });
        code = d?.code;
        lang = d?.lang ?? lang;
        await sleep(600);
      }
      if (code?.trim()) items.push({ slug, code: code.slice(0, 50_000), codeLanguage: languageName(lang) });
    }

    // Upload in chunks that stay well under the server's 1 MB request limit.
    let saved = 0;
    let batch: typeof items = [];
    let size = 0;
    const flush = async () => {
      if (!batch.length) return;
      report({ kind, phase: "uploading", message: `Saving to CodeAtlas… ${saved + batch.length} of ${items.length}`, progress: 0.85 + 0.15 * ((saved + batch.length) / items.length) });
      const r = await send<{ saved: number }>({ type: "LC_CODE_CHUNK", items: batch });
      if (!r.ok) throw Object.assign(new Error(r.error), { code: r.code });
      saved += r.data.saved;
      batch = [];
      size = 0;
    };
    for (const it of items) {
      const n = it.code.length * 1.2 + 200;
      if (batch.length >= 50 || size + n > 600_000) await flush();
      batch.push(it);
      size += n;
    }
    await flush();

    const missing = wanted.size - found.size;
    report({
      kind, phase: "done", progress: 1, finishedAt: Date.now(), added: saved,
      message: `Saved code for ${saved} problem${saved === 1 ? "" : "s"}.${missing ? ` ${missing} had no Accepted submission we could find.` : ""}`,
    });
  } catch (e) {
    const err = e as Error & { code?: string };
    report({ kind, phase: "error", message: err.message, progress: 0, error: err.message, errorCode: err.code, finishedAt: Date.now() });
  }
}

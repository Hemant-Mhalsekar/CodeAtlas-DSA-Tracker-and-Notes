import { send, type ImportState, type SolvedProblem } from "../shared";
import { findFirstAcceptedDates, getSignedInUser, getSolvedProblems, LeetCodeApiError } from "./api";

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

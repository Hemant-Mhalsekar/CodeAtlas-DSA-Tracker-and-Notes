/**
 * Watches leetcode.com for an "Accepted" result and logs it to CodeAtlas.
 * The result text on the page triggers a check; the solve is only recorded after LeetCode's own
 * API confirms a fresh accepted submission for this problem (so re-opening an old submission
 * page doesn't count as a new solve).
 */
import { send, type ProblemStatus } from "../shared";
import { getLatestAccepted, getQuestion, getSignedInUser } from "./api";
import { captureFailed, captureSaved, captureStarted, problemSlugFromPath, syncPage } from "./page";

export { problemSlugFromPath };

const RECENT_MS = 15 * 60 * 1000;
const RESULT_SELECTORS = ['[data-e2e-locator="submission-result"]', '[data-cy="submission-result"]'];

const handled = new Set<string>();
let username: string | null = null;
let checking = false;

export function isAcceptedText(text: string | null | undefined): boolean {
  return /^\s*Accepted\b/.test(text ?? "");
}

function findAcceptedResult(): Element | null {
  for (const sel of RESULT_SELECTORS) {
    for (const el of document.querySelectorAll(sel)) if (isAcceptedText(el.textContent)) return el;
  }
  return null;
}

async function check() {
  if (checking) return;
  const slug = problemSlugFromPath(location.pathname);
  if (!slug || !findAcceptedResult()) return;
  const submissionId = location.pathname.match(/\/submissions\/(\d+)/)?.[1];
  const key = submissionId ?? `${slug}:${Math.floor(Date.now() / 60000)}`;
  if (handled.has(key)) return;
  handled.add(key);

  checking = true;
  try {
    username ??= await getSignedInUser();
    // LeetCode can take a moment to list a brand-new submission; check twice.
    let latest = await getLatestAccepted(slug);
    if (!latest || Date.now() - latest.timestamp > RECENT_MS) {
      await new Promise((r) => setTimeout(r, 2500));
      latest = await getLatestAccepted(slug);
    }
    if (!latest || Date.now() - latest.timestamp > RECENT_MS) return; // an old submission, not a new solve

    const q = await getQuestion(slug);
    if (!q) return;
    captureStarted(q);
    const reply = await send<{ id: string; isNew: boolean; notes: string | null; status: ProblemStatus; patterns: string[] }>({
      type: "LC_CAPTURE",
      leetcodeUsername: username,
      problem: { ...q, solvedAt: latest.timestamp },
    });
    if (!reply.ok) {
      captureFailed(reply.code === "not_connected" ? "Solve not saved: the CodeAtlas extension isn't connected." : reply.error, reply.code === "not_connected");
      return;
    }
    captureSaved(reply.data, latest.timestamp);
  } catch {
    handled.delete(key); // allow a retry on the next change
  } finally {
    checking = false;
  }
}

export function startCapture() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      syncPage();
      void check();
    }, 400);
  };
  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  schedule();
}

// Ties the CodeAtlas launcher and note card to the LeetCode problem being viewed. LeetCode is a
// single-page app, so `syncPage` runs on every DOM change and acts only when the problem changes.
import { DEFAULT_SETTINGS, problemSlugFromPath, send, type CodeSaved, type ProblemEntry, type Settings } from "../shared";
import { getQuestion, type QuestionDetails } from "./api";
import { Overlay, type EditorOptions } from "./overlay";

export { problemSlugFromPath };

let overlay: Overlay | null = null;
let slug: string | null = null;
let question: QuestionDetails | null = null;
/** undefined = not known (loading or not connected), null = not logged in CodeAtlas. */
let entry: ProblemEntry | null | undefined;
let connected = true;
let settings: Settings = DEFAULT_SETTINGS;


function ui(): Overlay {
  if (!overlay) {
    overlay = new Overlay();
    overlay.onClose = () => refreshLauncher();
  }
  return overlay;
}

function refreshLauncher() {
  if (!slug || !settings.showButton || !connected) {
    overlay?.hideLauncher();
    return;
  }
  ui().showLauncher(entry, () => void openPanel());
}

async function loadEntry(s: string) {
  const r = await send<ProblemEntry | null>({ type: "LC_GET_PROBLEM", slug: s });
  if (slug !== s) return;
  if (r.ok) {
    connected = true;
    entry = r.data;
  } else {
    connected = r.code !== "not_connected";
    entry = undefined;
  }
}

async function loadQuestion(s: string) {
  if (question?.slug === s) return question;
  const q = await getQuestion(s).catch(() => null);
  if (slug === s) question = q;
  return q;
}

const titleOf = (q: QuestionDetails | null, s: string) => (q ? (q.frontendId ? `${q.frontendId}. ${q.title}` : q.title) : s.replace(/-/g, " "));

export function syncPage() {
  const s = problemSlugFromPath(location.pathname);
  if (s === slug) return;
  slug = s;
  entry = undefined;
  question = null;
  if (overlay?.isCardOpen) overlay.closeCard();
  refreshLauncher();
  if (s) void loadEntry(s).then(refreshLauncher);
}

export async function openPanel() {
  const s = slug;
  if (!s) return;
  const o = ui();
  o.setTitle(titleOf(question, s));
  o.showLoading("CodeAtlas", "Loading your note…");
  const [q] = await Promise.all([loadQuestion(s), loadEntry(s)]);
  if (slug !== s) return;
  o.setTitle(titleOf(q, s));
  if (!connected) o.showError("The CodeAtlas extension isn't connected.", true);
  else if (entry) openEditor(entry, "Your CodeAtlas note");
  else if (entry === null) o.showNotLogged();
  else o.showError("Couldn't load your note. Check your connection and try again.");
}

function openEditor(e: ProblemEntry, kicker: string, code?: EditorOptions["code"]) {
  const s = slug;
  ui().showEditor({
    kicker,
    entry: e,
    code,
    tags: question?.tags ?? [],
    async onSave(update) {
      const r = await send({ type: "LC_SAVE_NOTE", id: e.id, update });
      if (!r.ok) throw new Error(r.error);
      const { code: replaced, ...rest } = update;
      entry = { ...e, ...rest, ...(replaced ? { code: replaced.code, codeLanguage: replaced.language } : {}) };
      if (s) void loadEntry(s).then(refreshLauncher);
    },
  });
}

/** Called by the Accepted watcher: show the card while saving. */
export function captureStarted(q: QuestionDetails) {
  question = q;
  const o = ui();
  o.setTitle(titleOf(q, q.slug));
  o.showLoading();
  return o;
}

/** The solve was saved: open the editor on it. */
export function captureSaved(
  saved: { id: string; isNew: boolean; notes: string | null; status: ProblemEntry["status"]; patterns?: string[]; codeSaved?: CodeSaved },
  solvedAt: number,
  code?: { code: string; language: string | null } | null,
) {
  const base: ProblemEntry = entry ?? {
    id: saved.id, solvedAt: null, status: saved.status, notes: saved.notes, approach: null, patterns: [], favorite: false,
    nextReviewAt: null, lastReviewedAt: null, reviewCount: 0,
  };
  entry = { ...base, id: saved.id, status: saved.status, notes: saved.notes, patterns: saved.patterns ?? base.patterns, solvedAt: new Date(solvedAt).toISOString() };
  connected = true;
  openEditor(entry, saved.isNew ? "✓ Saved to CodeAtlas" : "✓ Solved again · updated", code && saved.codeSaved ? { status: saved.codeSaved, code } : undefined);
}

export function captureFailed(message: string, notConnected: boolean) {
  if (notConnected) connected = false;
  ui().showError(message, notConnected);
}

export async function startPage() {
  const stored = await chrome.storage.local.get("settings").catch(() => ({}) as { settings?: Settings });
  settings = { ...DEFAULT_SETTINGS, ...((stored as { settings?: Settings }).settings ?? {}) };
  chrome.storage.onChanged.addListener((changes) => {
    if (changes.settings) {
      settings = { ...DEFAULT_SETTINGS, ...((changes.settings.newValue as Settings | undefined) ?? {}) };
      refreshLauncher();
    }
    if (changes.token) {
      connected = Boolean(changes.token.newValue);
      if (connected && slug) void loadEntry(slug).then(refreshLauncher);
      else refreshLauncher();
    }
  });
  syncPage();
}

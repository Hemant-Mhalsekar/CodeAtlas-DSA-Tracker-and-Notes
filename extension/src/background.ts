// Service worker: holds the CodeAtlas connection, talks to the CodeAtlas API, and coordinates
// history imports running in a leetcode.com tab.
import { ALLOWED_SITES, SITE_URL, VERSION, compareVersions, latestExtensionRelease, type CodeAtlasUser, type ImportState, type Message, type ProblemEntry, type Reply, type StoredState, type Summary, type UpdateInfo } from "./shared";

const store = {
  async get(): Promise<StoredState> {
    return (await chrome.storage.local.get(["token", "apiBase", "user", "importState", "update", "justUpdated"])) as StoredState;
  },
  set: (v: Partial<StoredState>) => chrome.storage.local.set(v),
  clearConnection: () => chrome.storage.local.remove(["token", "apiBase", "user"]),
};

class ApiError extends Error {
  constructor(message: string, public code?: string, public status?: number) {
    super(message);
  }
}

async function api<T>(path: string, init: RequestInit = {}, override?: { token: string; apiBase: string }): Promise<T> {
  const s = override ?? (await store.get());
  if (!s.token) throw new ApiError("Connect the extension to your CodeAtlas account first.", "not_connected");
  let res: Response;
  try {
    res = await fetch(`${s.apiBase ?? SITE_URL}/api${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${s.token}`, "X-CodeAtlas-Client": `extension/${__VERSION__}`, ...(init.headers ?? {}) },
    });
  } catch {
    throw new ApiError("Couldn't reach CodeAtlas. Check your connection (the server may be waking up — try again in a minute).", "network");
  }
  if (res.status === 204) return undefined as T;
  const body = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
  if (res.status === 401 && !override) {
    await store.clearConnection();
    throw new ApiError(body.error ?? "The extension was disconnected. Connect it again from CodeAtlas settings.", "not_connected", 401);
  }
  if (!res.ok) throw new ApiError(body.error ?? `CodeAtlas returned ${res.status}`, body.code, res.status);
  return body as T;
}

const ok = <T>(data: T): Reply<T> => ({ ok: true, data });
const fail = (e: unknown): Reply<never> =>
  e instanceof ApiError ? { ok: false, error: e.message, code: e.code, status: e.status } : { ok: false, error: (e as Error)?.message ?? "Something went wrong." };

// ---- Import orchestration ----

let importTabId: number | null = null;
let openedImportTab = false;
const readyWaiters = new Map<number, () => void>();

function waitForContentScript(tabId: number, timeoutMs = 30_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      readyWaiters.delete(tabId);
      reject(new Error("LeetCode took too long to load. Open leetcode.com, then try again."));
    }, timeoutMs);
    readyWaiters.set(tabId, () => {
      clearTimeout(timer);
      readyWaiters.delete(tabId);
      resolve();
    });
  });
}

async function setImportState(state: ImportState) {
  await store.set({ importState: state });
  if ((state.phase === "done" || state.phase === "error") && importTabId !== null) {
    if (openedImportTab) await chrome.tabs.remove(importTabId).catch(() => undefined);
    importTabId = null;
    openedImportTab = false;
    if (state.phase === "done") await refreshUser().catch(() => undefined);
  }
}

async function startImport(relink?: boolean, mode: "history" | "code" = "history") {
  const s = await store.get();
  if (!s.token) throw new ApiError("Connect the extension to your CodeAtlas account first.", "not_connected");
  const running = s.importState && !["idle", "done", "error"].includes(s.importState.phase);
  if (running && importTabId !== null) return; // already running

  await setImportState({ kind: mode, phase: "starting", message: "Opening LeetCode…", progress: 0.01 });
  const existing = await chrome.tabs.query({ url: "https://leetcode.com/*" });
  let tab = existing.find((t) => t.status === "complete") ?? existing[0];
  openedImportTab = !tab;
  if (!tab) {
    tab = await chrome.tabs.create({ url: "https://leetcode.com/problemset/", active: false });
    await waitForContentScript(tab.id!);
  }
  importTabId = tab.id!;
  try {
    await chrome.tabs.sendMessage(importTabId, { type: "LC_RUN_IMPORT", relink, mode } satisfies Message);
  } catch {
    // The tab was open before the extension was installed/updated, so our script isn't in it yet.
    await chrome.tabs.reload(importTabId);
    await waitForContentScript(importTabId);
    await chrome.tabs.sendMessage(importTabId, { type: "LC_RUN_IMPORT", relink, mode } satisfies Message);
  }
}

async function refreshUser(): Promise<CodeAtlasUser | undefined> {
  const { user } = await api<{ user: CodeAtlasUser }>("/extension/me");
  await store.set({ user });
  return user;
}

// ---- Updates ----
// Web Store installs update themselves. Installs from the GitHub zip ("development" install type)
// check GitHub's releases a few times a day and show a badge + a note in the popup when a newer
// version is out.

const RELEASES_URL = "https://api.github.com/repos/Hemant-Mhalsekar/CodeAtlas-DSA-Tracker-and-Notes/releases?per_page=20";
const CHECK_EVERY_MS = 6 * 3600_000;

async function selfUpdates(): Promise<boolean> {
  const self = await chrome.management.getSelf().catch(() => null);
  return self?.installType === "normal"; // from the Chrome Web Store
}

async function checkForUpdate(force = false): Promise<(UpdateInfo & { available: boolean; autoUpdates: boolean }) | null> {
  const autoUpdates = await selfUpdates();
  const s = await store.get();
  let info = s.update;
  if (!autoUpdates && (force || !info || Date.now() - info.checkedAt > CHECK_EVERY_MS)) {
    try {
      const res = await fetch(RELEASES_URL, { headers: { Accept: "application/vnd.github+json" } });
      if (res.ok) {
        const best = latestExtensionRelease(await res.json());
        info = { latest: best?.version ?? null, downloadUrl: best?.downloadUrl ?? null, notesUrl: best?.notesUrl ?? null, checkedAt: Date.now() };
        await store.set({ update: info });
      }
    } catch {
      // Offline or GitHub unreachable; try again next time.
    }
  }
  await updateBadge();
  if (!info) return null;
  return { ...info, available: !autoUpdates && !!info.latest && compareVersions(info.latest, VERSION) > 0, autoUpdates };
}

async function updateBadge() {
  const s = await store.get();
  const available = !!s.update?.latest && compareVersions(s.update.latest, VERSION) > 0 && !(await selfUpdates());
  if (available) {
    await chrome.action.setBadgeText({ text: "UP" });
    await chrome.action.setBadgeBackgroundColor({ color: "#d9480f" });
    await chrome.action.setTitle({ title: `CodeAtlas: version ${s.update!.latest} is available` });
  } else if (s.justUpdated) {
    await chrome.action.setBadgeText({ text: "NEW" });
    await chrome.action.setBadgeBackgroundColor({ color: "#008a3b" });
    await chrome.action.setTitle({ title: `CodeAtlas: updated to ${VERSION}` });
  } else {
    await chrome.action.setBadgeText({ text: "" });
    await chrome.action.setTitle({ title: "CodeAtlas" });
  }
}

// ---- Message handling ----

function senderSite(sender: chrome.runtime.MessageSender): string | null {
  const origin = sender.origin ?? (sender.url ? new URL(sender.url).origin : null);
  return origin && ALLOWED_SITES.includes(origin) ? origin : null;
}

/** The popup (or another page of this extension). Content scripts report the web page's URL instead. */
const fromPopup = (sender: chrome.runtime.MessageSender) =>
  sender.id === chrome.runtime.id && (sender.url ?? "").startsWith(`chrome-extension://${chrome.runtime.id}/`);
/** Our content script on leetcode.com. */
const fromLeetCode = (sender: chrome.runtime.MessageSender) =>
  sender.id === chrome.runtime.id && sender.tab !== undefined && (sender.origin ?? (sender.url ? new URL(sender.url).origin : "")) === "https://leetcode.com";

async function handle(msg: Message, sender: chrome.runtime.MessageSender): Promise<Reply> {
  // Each message may only come from the part of the extension that sends it.
  if (msg.type.startsWith("POPUP_") && !fromPopup(sender)) return { ok: false, error: "Not allowed." };
  if (msg.type.startsWith("LC_") && !fromLeetCode(sender)) return { ok: false, error: "Not allowed." };
  switch (msg.type) {
    case "BRIDGE_PING": {
      if (!senderSite(sender)) return { ok: false, error: "Not allowed." };
      const s = await store.get();
      return ok({ version: VERSION, connected: Boolean(s.token), username: s.user?.username ?? null });
    }
    case "BRIDGE_CONNECT": {
      const site = senderSite(sender);
      if (!site) return { ok: false, error: "Not allowed." };
      const { user } = await api<{ user: CodeAtlasUser }>("/extension/me", {}, { token: msg.token, apiBase: site });
      await store.set({ token: msg.token, apiBase: site, user });
      return ok({ username: user.username });
    }
    case "POPUP_GET_STATE": {
      const s = await store.get();
      if (s.token) await refreshUser().catch(() => undefined);
      const fresh = await store.get();
      return ok({
        connected: Boolean(fresh.token), user: fresh.user ?? null, importState: fresh.importState ?? null, siteUrl: fresh.apiBase ?? SITE_URL, version: VERSION,
        update: await checkForUpdate(), justUpdated: fresh.justUpdated ?? null, extensionId: chrome.runtime.id,
        // The Web Store package loaded by hand: it gets a new ID per folder, so updates won't replace it.
        wrongPackage: __STORE_BUILD__ && !(await selfUpdates()),
      });
    }
    case "POPUP_GET_SUMMARY":
      return ok(await api<Summary>(`/extension/summary?today=${encodeURIComponent(msg.today)}&offset=${encodeURIComponent(String(msg.offset))}`));
    case "POPUP_GET_PROBLEM":
    case "LC_GET_PROBLEM":
      return ok((await api<{ entry: ProblemEntry | null }>(`/extension/problem/${encodeURIComponent(msg.slug)}`)).entry);
    case "POPUP_ADD_DAILY":
      return ok(await api(`/extension/daily/plan`, { method: "POST", body: JSON.stringify({ today: msg.today }) }));
    case "POPUP_CHECK_UPDATE":
      return ok(await checkForUpdate(true));
    case "POPUP_SEEN_UPDATE":
      await chrome.storage.local.remove("justUpdated");
      await updateBadge();
      return ok(null);
    case "POPUP_RELOAD":
      // After the user unzips a new version over the installed folder, this loads it.
      setTimeout(() => chrome.runtime.reload(), 100);
      return ok(null);
    case "POPUP_START_IMPORT":
      await startImport(msg.relink, msg.mode);
      return ok(null);
    case "POPUP_DISCONNECT":
      await api("/extension/disconnect", { method: "POST" }).catch(() => undefined);
      await store.clearConnection();
      await store.set({ importState: undefined });
      return ok(null);
    case "LC_READY":
      if (sender.tab?.id !== undefined) readyWaiters.get(sender.tab.id)?.();
      return ok(null);
    case "LC_IMPORT_PROGRESS":
      await setImportState(msg.state);
      return ok(null);
    case "LC_IMPORT_CHUNK":
      return ok(await api("/extension/import", { method: "POST", body: JSON.stringify({ leetcodeUsername: msg.leetcodeUsername, problems: msg.problems, relink: msg.relink }) }));
    case "LC_CAPTURE":
      return ok(await api("/extension/submission", {
        method: "POST",
        body: JSON.stringify({ leetcodeUsername: msg.leetcodeUsername, ...msg.problem, ...(msg.code ? { code: msg.code.code.slice(0, 50_000), codeLanguage: msg.code.language } : {}) }),
      }));
    case "LC_CODE_TARGETS":
      return ok(await api("/extension/code-targets"));
    case "LC_CODE_CHUNK":
      return ok(await api("/extension/code-import", { method: "POST", body: JSON.stringify({ items: msg.items }) }));
    case "LC_SAVE_NOTE":
      return ok(await api(`/problems/${encodeURIComponent(msg.id)}`, {
        method: "PATCH",
        body: JSON.stringify({
          notes: msg.update.notes || null, status: msg.update.status, patterns: msg.update.patterns.slice(0, 20),
          ...(msg.update.code ? { note: { code: msg.update.code.code.slice(0, 50_000), codeLanguage: msg.update.code.language ?? "" } } : {}),
        }),
      }));
    default:
      return { ok: false, error: "Unknown message." };
  }
}

chrome.runtime.onMessage.addListener((msg: Message, sender, sendResponse) => {
  handle(msg, sender).then(sendResponse, (e) => sendResponse(fail(e)));
  return true; // reply asynchronously
});

chrome.runtime.onInstalled.addListener(async (details) => {
  // First install: open CodeAtlas settings so the user can connect straight away.
  if (details.reason === "install") void chrome.tabs.create({ url: `${SITE_URL}/settings?extension=installed` });
  // Updated: say so in the popup (and the badge) until the user has seen it.
  if (details.reason === "update" && details.previousVersion && compareVersions(VERSION, details.previousVersion) > 0) {
    await store.set({ justUpdated: { from: details.previousVersion, to: VERSION } });
  }
  void checkForUpdate();
});
chrome.runtime.onStartup.addListener(() => void checkForUpdate());

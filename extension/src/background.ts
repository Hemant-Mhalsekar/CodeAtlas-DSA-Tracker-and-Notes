// Service worker: holds the CodeAtlas connection, talks to the CodeAtlas API, and coordinates
// history imports running in a leetcode.com tab.
import { ALLOWED_SITES, SITE_URL, VERSION, type CodeAtlasUser, type ImportState, type Message, type Reply, type StoredState } from "./shared";

const store = {
  async get(): Promise<StoredState> {
    return (await chrome.storage.local.get(["token", "apiBase", "user", "importState"])) as StoredState;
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
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${s.token}`, ...(init.headers ?? {}) },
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

async function startImport(relink?: boolean) {
  const s = await store.get();
  if (!s.token) throw new ApiError("Connect the extension to your CodeAtlas account first.", "not_connected");
  const running = s.importState && !["idle", "done", "error"].includes(s.importState.phase);
  if (running && importTabId !== null) return; // already running

  await setImportState({ phase: "starting", message: "Opening LeetCode…", progress: 0.01 });
  const existing = await chrome.tabs.query({ url: "https://leetcode.com/*" });
  let tab = existing.find((t) => t.status === "complete") ?? existing[0];
  openedImportTab = !tab;
  if (!tab) {
    tab = await chrome.tabs.create({ url: "https://leetcode.com/problemset/", active: false });
    await waitForContentScript(tab.id!);
  }
  importTabId = tab.id!;
  try {
    await chrome.tabs.sendMessage(importTabId, { type: "LC_RUN_IMPORT", relink } satisfies Message);
  } catch {
    // The tab was open before the extension was installed/updated, so our script isn't in it yet.
    await chrome.tabs.reload(importTabId);
    await waitForContentScript(importTabId);
    await chrome.tabs.sendMessage(importTabId, { type: "LC_RUN_IMPORT", relink } satisfies Message);
  }
}

async function refreshUser(): Promise<CodeAtlasUser | undefined> {
  const { user } = await api<{ user: CodeAtlasUser }>("/extension/me");
  await store.set({ user });
  return user;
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
      return ok({ connected: Boolean(fresh.token), user: fresh.user ?? null, importState: fresh.importState ?? null, siteUrl: fresh.apiBase ?? SITE_URL, version: VERSION });
    }
    case "POPUP_START_IMPORT":
      await startImport(msg.relink);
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
      return ok(await api("/extension/submission", { method: "POST", body: JSON.stringify({ leetcodeUsername: msg.leetcodeUsername, ...msg.problem }) }));
    case "LC_SAVE_NOTE":
      return ok(await api(`/problems/${encodeURIComponent(msg.id)}`, { method: "PATCH", body: JSON.stringify({ notes: msg.notes || null, status: msg.status }) }));
    default:
      return { ok: false, error: "Unknown message." };
  }
}

chrome.runtime.onMessage.addListener((msg: Message, sender, sendResponse) => {
  handle(msg, sender).then(sendResponse, (e) => sendResponse(fail(e)));
  return true; // reply asynchronously
});

// First install: open CodeAtlas settings so the user can connect straight away.
chrome.runtime.onInstalled.addListener((details) => {
  if (details.reason === "install") void chrome.tabs.create({ url: `${SITE_URL}/settings?extension=installed` });
});

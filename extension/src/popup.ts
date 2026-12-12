import {
  DEFAULT_SETTINGS, STATUS_LABEL, WHATS_NEW, esc, localToday, problemSlugFromPath, send, shortDate,
  type CodeAtlasUser, type ImportState, type JustUpdated, type ProblemEntry, type Settings, type Summary, type UpdateInfo,
} from "./shared";

interface State {
  connected: boolean;
  user: CodeAtlasUser | null;
  importState: ImportState | null;
  siteUrl: string;
  version: string;
  update: (UpdateInfo & { available: boolean; autoUpdates: boolean }) | null;
  justUpdated: JustUpdated | null;
  extensionId: string;
  wrongPackage?: boolean;
}

interface CurrentProblem {
  tabId: number;
  slug: string;
  title: string;
  entry: ProblemEntry | null | undefined;
}

const root = document.getElementById("app")!;
let state: State | null = null;
let summary: Summary | null = null;
let summaryError = "";
let current: CurrentProblem | null = null;
let settings: Settings = DEFAULT_SETTINGS;
let showUpdateHelp = false;
/** The popup's main view is just today; import, switches and the account live behind the gear. */
let view: "home" | "settings" = "home";
const gear = document.getElementById("settings-toggle") as HTMLButtonElement;

const ago = (t?: number) => {
  if (!t) return "";
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};
/** A short plain-text version of a Markdown note. */
const snippet = (md: string, max = 160) => {
  const t = md.replace(/```[\s\S]*?(```|$)/g, " ").replace(/^\s*[-*]\s+/gm, "• ").replace(/[*`]/g, "").replace(/\n{2,}/g, "\n").trim();
  return t.length > max ? t.slice(0, max).trimEnd() + "…" : t;
};
const site = (path: string) => `${state?.siteUrl ?? ""}${path}`;
const ext = (href: string, label: string, cls = "") => `<a class="${cls}" href="${esc(href)}" target="_blank" rel="noreferrer">${label}</a>`;

function updateSection(s: State): string {
  if (s.wrongPackage) {
    return `<div class="box notice">
      <p class="strong">This is the Web Store package</p>
      <p class="muted small">Installed by hand, it gets a new ID each time, so new versions won't replace it and you'll have to reconnect. Install <b>codeatlas-extension.zip</b> from GitHub instead.</p>
      ${ext("https://github.com/Hemant-Mhalsekar/CodeAtlas-DSA-Tracker-and-Notes/releases/latest/download/codeatlas-extension.zip", "Download the right package", "primary")}
    </div>`;
  }
  if (s.update?.available) {
    const u = s.update;
    return `<div class="box notice">
      <p class="strong">Update available: v${esc(u.latest!)}</p>
      <p class="muted small">You have v${esc(s.version)}.${u.notesUrl ? ` ${ext(u.notesUrl, "What's new")}` : ""}</p>
      <div class="btns">
        ${u.downloadUrl ? ext(u.downloadUrl, "Download update", "primary") : ext(u.notesUrl ?? "https://github.com/Hemant-Mhalsekar/CodeAtlas-DSA-Tracker-and-Notes/releases", "Get the update", "primary")}
        <button class="ghost" id="update-help">${showUpdateHelp ? "Hide steps" : "How to install"}</button>
      </div>
      ${showUpdateHelp ? `<ol class="steps small">
        <li>Unzip the download.</li>
        <li>Copy its files into the folder you installed CodeAtlas from, replacing the old ones.</li>
        <li>Press <b>Reload CodeAtlas</b> below. You stay connected.</li>
      </ol>
      <p class="muted small">Installed from a different folder? Use <b>Load unpacked</b> on the new folder in <button class="link" id="open-ext">chrome://extensions</button>: it replaces this version, since every release has the same ID.</p>
      <button class="ghost wide" id="reload">Reload CodeAtlas</button>` : ""}
    </div>`;
  }
  if (s.justUpdated) {
    return `<div class="box good-box">
      <p class="strong">Updated to v${esc(s.justUpdated.to)} ✓</p>
      ${WHATS_NEW[s.justUpdated.to] ? `<ul class="steps small">${WHATS_NEW[s.justUpdated.to].map((w) => `<li>${esc(w)}</li>`).join("")}</ul>` : ""}
      <p class="small">${ext(`https://github.com/Hemant-Mhalsekar/CodeAtlas-DSA-Tracker-and-Notes/releases/tag/extension-v${encodeURIComponent(s.justUpdated.to)}`, "Release notes")}</p>
      <button class="link" id="seen">Got it</button>
    </div>`;
  }
  return "";
}

function dailyRow(s: Summary): string {
  const d = s.daily;
  // Solved, or already in today's plan (it shows there): no separate row.
  if (!d || d.solvedToday || d.planned) return "";
  return `<div class="daily">
    <span class="kicker">Daily</span>
    ${ext(d.url, esc(d.title), "daily-title")}
    <button class="link small" id="add-daily">+ Plan</button>
  </div>`;
}

function todaySection(): string {
  if (summaryError) return `<div class="box"><p class="bad small">${esc(summaryError)}</p></div>`;
  if (!summary) return `<div class="box"><div class="stats"><div class="stat skel"></div><div class="stat skel"></div><div class="stat skel"></div></div></div>`;
  const s = summary;
  // What's left to do today, at most three.
  const open = s.plan.filter((p) => !p.done).slice(0, 3);
  const plan = s.planTotal === 0
    ? `<p class="muted small">Nothing planned today. ${ext(site("/planner"), "Plan your day")}</p>`
    : open.length === 0
      ? `<p class="good small">✓ Today's plan is done</p>`
      : `<ul class="plan">${open.map((p) => `<li>
          <span class="check"></span>
          ${p.url ? ext(p.url, esc(p.title)) : `<span>${esc(p.title)}</span>`}
          ${p.difficulty ? `<span class="diff ${p.difficulty.toLowerCase()}">${p.difficulty[0] + p.difficulty.slice(1).toLowerCase()}</span>` : ""}
        </li>`).join("")}</ul>`;
  return `<div class="box">
    <div class="stats">
      <div class="stat"><b>${s.solvedToday}</b><span>solved today</span></div>
      <div class="stat"><b>${s.currentStreak}</b><span>day streak</span></div>
      ${ext(site("/revision"), `<b>${s.revisionsDue}</b><span>${s.revisionsDue === 1 ? "revision due" : "revisions due"}</span>`, `stat${s.revisionsDue ? " warn" : ""}`)}
    </div>
    ${dailyRow(s)}
    <div class="row-head"><p class="strong">Today</p>${s.planTotal ? ext(site("/planner"), `${s.planDone}/${s.planTotal} done`, "muted small") : ""}</div>
    ${plan}
  </div>`;
}

function problemSection(): string {
  if (!current) return "";
  const e = current.entry;
  let body: string;
  if (e === undefined) body = `<p class="muted small">Loading…</p>`;
  else if (e === null) body = `<p class="muted small">Not in CodeAtlas yet. It's saved when you get Accepted.</p>`;
  else {
    const due = e.nextReviewAt && new Date(e.nextReviewAt) <= new Date();
    body = `<p class="small"><span class="tag">${esc(STATUS_LABEL[e.status])}</span>${due ? ` <span class="bad">· revision due</span>` : e.nextReviewAt ? ` <span class="muted">· revise ${esc(shortDate(e.nextReviewAt))}</span>` : ""}</p>
      ${e.notes ? `<p class="note">${esc(snippet(e.notes, 120))}</p>` : ""}`;
  }
  return `<div class="box">
    <div class="problem-head"><p class="strong">${esc(current.title)}</p>${e ? ext(site(`/problems/${encodeURIComponent(e.id)}`), "Open ↗", "small") : ""}</div>
    ${body}
    <button class="primary" id="open-panel">${e ? (e.notes ? "Edit note" : "Add a note") : "Open note box"}</button>
  </div>`;
}

function importSection(s: State, full: boolean): string {
  const st = s.importState;
  const running = st && !["idle", "done", "error"].includes(st.phase);
  const isCode = st?.kind === "code";
  if (running) {
    return `<div class="box">
      <p class="strong">${isCode ? "Importing your accepted code…" : "Importing your history…"}</p>
      <div class="bar"><span style="width:${Math.round(st.progress * 100)}%"></span></div>
      <p class="muted">${esc(st.message)}</p>
      <p class="muted small">You can close this popup; the import keeps going.</p>
    </div>`;
  }
  const result = (forCode: boolean) => {
    if (!st || Boolean(isCode) !== forCode) return "";
    if (st.phase === "done") return `<p class="good small">✓ ${esc(st.message)} <span class="muted">${ago(st.finishedAt)}</span></p>`;
    if (st.phase === "error") {
      const mismatch = st.errorCode === "leetcode_mismatch";
      return `<p class="bad small">${esc(st.message)}</p>${mismatch ? `<button class="link" id="relink">Switch CodeAtlas to this LeetCode account</button>` : ""}`;
    }
    return "";
  };
  const historyDone = st?.phase === "done" && !isCode;
  if (!full) {
    return `<div class="box">
      <p class="strong">Import your LeetCode history</p>
      <p class="muted small">Adds every problem you've solved, with dates. Log in to leetcode.com in this browser first.</p>
      ${result(false)}
      <button class="primary" id="import">Import history</button>
    </div>`;
  }
  return `<div class="box">
    <p class="strong">Import from LeetCode</p>
    <p class="muted small">New Accepted solves are saved automatically. Import adds your older ones, with dates.</p>
    ${result(false)}
    <button class="${historyDone ? "ghost wide" : "primary"}" id="import">${historyDone ? "Import history again" : "Import history"}</button>
    <p class="muted small" style="margin-top:10px">Copy your latest Accepted code into notes that have none (never replaces code you saved).</p>
    ${result(true)}
    <button class="ghost wide" id="import-code">Import my accepted code</button>
  </div>`;
}

function render() {
  if (!state) {
    root.innerHTML = `<p class="muted center">Loading…</p>`;
    return;
  }
  const s = state;
  if (!s.connected || !s.user) {
    gear.hidden = true;
    view = "home";
    root.innerHTML = `${updateSection(s)}
      <div class="box">
        <p class="strong">Connect to CodeAtlas</p>
        <p class="muted">Log in to CodeAtlas and press <b>Connect extension</b> in Settings.</p>
        ${ext(site("/settings"), "Open CodeAtlas settings", "primary")}
      </div>
      <div class="footer"><span class="muted small">v${esc(s.version)}</span></div>`;
    return;
  }
  const u = s.user;
  gear.hidden = false;
  gear.setAttribute("aria-pressed", String(view === "settings"));
  if (view === "settings") {
    root.innerHTML = `
      <button class="back" id="back">← Back</button>
      <div class="box who">
        <div class="avatar">${esc((u.displayName || u.username).slice(0, 1).toUpperCase())}</div>
        <div class="who-text">
          <p class="strong">${esc(u.displayName || u.username)}</p>
          <p class="muted small">@${esc(u.username)}${u.leetcodeUsername ? ` · LeetCode: ${esc(u.leetcodeUsername)}${u.leetcodeVerified ? "" : ` (${ext(site("/connect"), "verify")})`}` : ""}</p>
        </div>
      </div>
      ${importSection(s, true)}
      <div class="box settings">
        <label class="setting"><input type="checkbox" id="show-button" ${settings.showButton ? "checked" : ""}/> Show the CodeAtlas button on LeetCode problems</label>
        <label class="setting"><input type="checkbox" id="save-code" ${settings.saveCode ? "checked" : ""}/> Save my accepted code to the note</label>
      </div>
      <div class="footer">
        <span class="muted small">v${esc(s.version)}</span>
        <button class="link quiet" id="disconnect">Disconnect</button>
      </div>`;
    return;
  }
  // Until the first import (or while one runs), offer it on the main view too.
  const st = s.importState;
  const showImport = !st || st.kind !== "code" && st.phase !== "done";
  root.innerHTML = `
    ${updateSection(s)}
    ${problemSection()}
    ${todaySection()}
    ${showImport ? importSection(s, false) : ""}
    <div class="footer">${ext(site("/dashboard"), "Open CodeAtlas ↗")}</div>`;
}

async function loadSummary() {
  const { today, offset } = localToday();
  const r = await send<Summary>({ type: "POPUP_GET_SUMMARY", today, offset });
  if (r.ok) {
    summary = r.data;
    summaryError = "";
  } else summaryError = r.error;
  render();
}

async function loadCurrentProblem() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true }).catch(() => []);
  // We can only see the URL of leetcode.com tabs (our host permission), which is all we need.
  const url = tab?.url ? new URL(tab.url) : null;
  const slug = url?.origin === "https://leetcode.com" ? problemSlugFromPath(url.pathname) : null;
  if (!tab?.id || !slug) return;
  const title = (tab.title ?? "").replace(/\s*-\s*LeetCode\s*$/i, "") || slug.replace(/-/g, " ");
  current = { tabId: tab.id, slug, title, entry: undefined };
  render();
  const r = await send<ProblemEntry | null>({ type: "POPUP_GET_PROBLEM", slug });
  if (current?.slug === slug) current.entry = r.ok ? r.data : null;
  render();
}

async function load() {
  const [r, stored] = await Promise.all([send<State>({ type: "POPUP_GET_STATE" }), chrome.storage.local.get("settings")]);
  settings = { ...DEFAULT_SETTINGS, ...((stored as { settings?: Settings }).settings ?? {}) };
  if (r.ok) state = r.data;
  render();
  if (state?.connected) void Promise.all([loadSummary(), loadCurrentProblem()]);
}

root.addEventListener("click", async (e) => {
  const id = (e.target as HTMLElement).closest("button")?.id;
  if (id === "import" || id === "relink" || id === "import-code") {
    const mode = id === "import-code" ? "code" : "history";
    const r = await send({ type: "POPUP_START_IMPORT", relink: id === "relink", mode });
    if (!r.ok && state) {
      state.importState = { kind: mode, phase: "error", message: r.error, progress: 0, errorCode: r.code };
      render();
    }
  } else if (id === "disconnect") {
    await send({ type: "POPUP_DISCONNECT" });
    summary = null;
    current = null;
    await load();
  } else if (id === "open-panel" && current) {
    await chrome.tabs.sendMessage(current.tabId, { type: "PANEL_OPEN" }).catch(() => chrome.tabs.reload(current!.tabId));
    window.close();
  } else if (id === "add-daily") {
    const r = await send<Summary["daily"]>({ type: "POPUP_ADD_DAILY", today: localToday().today });
    if (r.ok && summary) {
      summary.daily = r.data;
      await loadSummary();
    }
  } else if (id === "back") {
    view = "home";
    render();
  } else if (id === "update-help") {
    showUpdateHelp = !showUpdateHelp;
    render();
  } else if (id === "open-ext") {
    void chrome.tabs.create({ url: `chrome://extensions/?id=${state?.extensionId ?? ""}` });
  } else if (id === "reload") {
    await send({ type: "POPUP_RELOAD" });
    window.close();
  } else if (id === "seen") {
    await send({ type: "POPUP_SEEN_UPDATE" });
    if (state) state.justUpdated = null;
    render();
  }
});

gear.addEventListener("click", () => {
  view = view === "home" ? "settings" : "home";
  render();
});

root.addEventListener("change", async (e) => {
  const t = e.target as HTMLInputElement;
  if (t.id === "show-button" || t.id === "save-code") {
    settings = { ...settings, [t.id === "show-button" ? "showButton" : "saveCode"]: t.checked };
    await chrome.storage.local.set({ settings });
  }
});

chrome.storage.onChanged.addListener((changes) => {
  if (!state) return;
  if (changes.importState) state.importState = (changes.importState.newValue as ImportState | undefined) ?? null;
  if (changes.user) state.user = (changes.user.newValue as CodeAtlasUser | undefined) ?? null;
  if (changes.token) state.connected = Boolean(changes.token.newValue);
  if (changes.importState || changes.user || changes.token) render();
});

root.classList.add("intro");
render();
void load().finally(() => setTimeout(() => root.classList.remove("intro"), 400));

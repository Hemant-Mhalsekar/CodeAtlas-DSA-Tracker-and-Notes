import { send, type CodeAtlasUser, type ImportState } from "./shared";

interface State {
  connected: boolean;
  user: CodeAtlasUser | null;
  importState: ImportState | null;
  siteUrl: string;
  version: string;
}

const root = document.getElementById("app")!;
let state: State | null = null;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const ago = (t?: number) => {
  if (!t) return "";
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
};

function importSection(s: State): string {
  const st = s.importState;
  const running = st && !["idle", "done", "error"].includes(st.phase);
  if (running) {
    return `<div class="box">
      <p class="strong">Importing your history…</p>
      <div class="bar"><span style="width:${Math.round(st.progress * 100)}%"></span></div>
      <p class="muted">${esc(st.message)}</p>
      <p class="muted small">You can close this popup; the import keeps going.</p>
    </div>`;
  }
  let result = "";
  if (st?.phase === "done") {
    result = `<p class="good">✓ ${esc(st.message)} <span class="muted">${ago(st.finishedAt)}</span></p>`;
  } else if (st?.phase === "error") {
    const mismatch = st.errorCode === "leetcode_mismatch";
    result = `<p class="bad">${esc(st.message)}</p>${mismatch ? `<button class="link" id="relink">Switch CodeAtlas to this LeetCode account</button>` : ""}`;
  }
  return `<div class="box">
    <p class="strong">Import your LeetCode history</p>
    <p class="muted">Adds every problem you've solved, with dates. Make sure you're logged in to leetcode.com in this browser.</p>
    ${result}
    <button class="primary" id="import">${st?.phase === "done" ? "Import again" : "Import history"}</button>
  </div>`;
}

function render() {
  if (!state) {
    root.innerHTML = `<p class="muted center">Loading…</p>`;
    return;
  }
  const s = state;
  if (!s.connected || !s.user) {
    root.innerHTML = `
      <div class="box">
        <p class="strong">Connect to CodeAtlas</p>
        <p class="muted">Log in to CodeAtlas and press <b>Connect extension</b> in Settings.</p>
        <a class="primary" href="${esc(s.siteUrl)}/settings" target="_blank" rel="noreferrer">Open CodeAtlas settings</a>
      </div>`;
    return;
  }
  const u = s.user;
  root.innerHTML = `
    <div class="who">
      <div class="avatar">${esc((u.displayName || u.username).slice(0, 1).toUpperCase())}</div>
      <div class="who-text">
        <p class="strong">${esc(u.displayName || u.username)}</p>
        <p class="muted small">@${esc(u.username)}${u.leetcodeUsername ? ` · LeetCode: ${esc(u.leetcodeUsername)}` : ""}</p>
      </div>
    </div>
    ${importSection(s)}
    <div class="box muted small">New “Accepted” solves on LeetCode are saved automatically, with a box for a quick note.</div>
    <div class="footer">
      <a href="${esc(s.siteUrl)}/dashboard" target="_blank" rel="noreferrer">Open CodeAtlas</a>
      <button class="link" id="disconnect">Disconnect</button>
    </div>`;
}

async function load() {
  const r = await send<State>({ type: "POPUP_GET_STATE" });
  if (r.ok) state = r.data;
  render();
}

root.addEventListener("click", async (e) => {
  const id = (e.target as HTMLElement).closest("button")?.id;
  if (id === "import" || id === "relink") {
    const r = await send({ type: "POPUP_START_IMPORT", relink: id === "relink" });
    if (!r.ok && state) {
      state.importState = { phase: "error", message: r.error, progress: 0, errorCode: r.code };
      render();
    }
  } else if (id === "disconnect") {
    await send({ type: "POPUP_DISCONNECT" });
    await load();
  }
});

chrome.storage.onChanged.addListener((changes) => {
  if (!state) return;
  if (changes.importState) state.importState = (changes.importState.newValue as ImportState | undefined) ?? null;
  if (changes.user) state.user = (changes.user.newValue as CodeAtlasUser | undefined) ?? null;
  if (changes.token) state.connected = Boolean(changes.token.newValue);
  render();
});

render();
void load();

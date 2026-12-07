// The small card shown on leetcode.com after an Accepted submission. Rendered in a shadow root so
// LeetCode's styles can't affect it (and ours can't affect LeetCode).
import { SITE_URL, type ProblemStatus } from "../shared";

const STATUS: { value: ProblemStatus; label: string }[] = [
  { value: "SOLVED", label: "Solved" },
  { value: "NEED_REVISION", label: "Needs revision" },
  { value: "HARD_CONCEPT", label: "Hard concept" },
];

const CSS = `
:host { all: initial; }
.card { position: fixed; right: 20px; bottom: 20px; z-index: 2147483647; width: 340px; box-sizing: border-box;
  font: 13px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #17171d;
  background: #fff; border: 1px solid #ececf1; border-radius: 16px; box-shadow: 0 12px 32px rgba(23,23,29,.18);
  overflow: hidden; animation: in .18s ease-out; }
@keyframes in { from { transform: translateY(8px); opacity: 0 } to { transform: none; opacity: 1 } }
.head { display: flex; align-items: center; gap: 10px; padding: 12px 14px; background: #f1edff; }
.logo { width: 26px; height: 26px; border-radius: 8px; background: #7655e9; display: grid; place-items: center; flex: none; }
.head-text { flex: 1; min-width: 0; }
.kicker { font-size: 11px; font-weight: 600; color: #6440d6; text-transform: uppercase; letter-spacing: .04em; }
.title { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.x { border: 0; background: transparent; cursor: pointer; color: #5d5e67; font-size: 18px; line-height: 1; padding: 4px; border-radius: 6px; }
.x:hover { background: rgba(0,0,0,.06); }
.body { padding: 12px 14px 14px; }
.seg { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-bottom: 10px; }
.seg button { border: 1px solid #ececf1; background: #fff; border-radius: 10px; height: 30px; font: inherit; font-size: 12px; color: #5d5e67; cursor: pointer; }
.seg button[aria-pressed="true"] { border-color: #6440d6; background: #f1edff; color: #340098; font-weight: 600; }
textarea { width: 100%; box-sizing: border-box; min-height: 84px; resize: vertical; border: 1px solid #ececf1; border-radius: 10px;
  padding: 8px 10px; font: inherit; color: inherit; outline: none; }
textarea:focus { border-color: #6440d6; box-shadow: 0 0 0 3px rgba(100,64,214,.15); }
.row { display: flex; align-items: center; justify-content: space-between; margin-top: 10px; gap: 8px; }
.hint { color: #85858f; font-size: 11.5px; }
.primary { border: 0; background: #6440d6; color: #fff; font: inherit; font-weight: 600; height: 32px; padding: 0 14px; border-radius: 10px; cursor: pointer; }
.primary:hover { background: #5533c4; }
.primary:disabled { opacity: .6; cursor: default; }
.msg { padding: 12px 14px; color: #5d5e67; }
.msg a { color: #6440d6; font-weight: 600; }
.err { color: #ba1a1a; }
`;

const LOGO = `<svg viewBox="0 0 32 32" width="18" height="18" aria-hidden="true"><path d="M9 16a7 7 0 1 1 7 7" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/><circle cx="16" cy="16" r="2.5" fill="#fff"/></svg>`;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export interface OverlayHandlers {
  onSave(notes: string, status: ProblemStatus): Promise<void>;
}

export class Overlay {
  private host: HTMLElement;
  private root: ShadowRoot;
  private onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") this.close();
  };

  constructor(private problemTitle: string) {
    document.getElementById("codeatlas-overlay")?.remove();
    this.host = document.createElement("div");
    this.host.id = "codeatlas-overlay";
    // Closed, so LeetCode's page scripts can't reach into the note box.
    this.root = this.host.attachShadow({ mode: "closed" });
    document.documentElement.appendChild(this.host);
    document.addEventListener("keydown", this.onKey, true);
    this.render(`<div class="msg">Saving to CodeAtlas…</div>`, "Accepted");
  }

  private render(body: string, kicker: string) {
    this.root.innerHTML = `<style>${CSS}</style>
      <div class="card" role="dialog" aria-label="CodeAtlas">
        <div class="head">
          <div class="logo">${LOGO}</div>
          <div class="head-text"><div class="kicker">${esc(kicker)}</div><div class="title">${esc(this.problemTitle)}</div></div>
          <button class="x" aria-label="Close">×</button>
        </div>
        ${body}
      </div>`;
    this.root.querySelector(".x")!.addEventListener("click", () => this.close());
  }

  showSaved(opts: { isNew: boolean; notes: string | null; status: ProblemStatus }, handlers: OverlayHandlers) {
    let status = opts.status;
    this.render(
      `<div class="body">
        <div class="seg" role="radiogroup" aria-label="Status">
          ${STATUS.map((s) => `<button data-status="${s.value}" role="radio" aria-pressed="${s.value === status}">${s.label}</button>`).join("")}
        </div>
        <textarea placeholder="Quick note: the approach, the trick, or what tripped you up…">${esc(opts.notes ?? "")}</textarea>
        <div class="row"><span class="hint">⌘/Ctrl + Enter to save</span><button class="primary">Save note</button></div>
      </div>`,
      opts.isNew ? "✓ Saved to CodeAtlas" : "✓ Updated in CodeAtlas",
    );
    const buttons = [...this.root.querySelectorAll<HTMLButtonElement>(".seg button")];
    for (const b of buttons) {
      b.addEventListener("click", () => {
        status = b.dataset.status as ProblemStatus;
        for (const o of buttons) o.setAttribute("aria-pressed", String(o === b));
      });
    }
    const textarea = this.root.querySelector("textarea")!;
    const save = this.root.querySelector<HTMLButtonElement>(".primary")!;
    // Keep LeetCode's editor shortcuts from firing while typing here.
    textarea.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save.click();
    });
    save.addEventListener("click", async () => {
      save.disabled = true;
      save.textContent = "Saving…";
      try {
        await handlers.onSave(textarea.value.trim(), status);
        this.render(`<div class="msg">Note saved. <a href="${SITE_URL}/problems" target="_blank" rel="noreferrer">Open CodeAtlas</a></div>`, "✓ Saved");
        setTimeout(() => this.close(), 2500);
      } catch (e) {
        save.disabled = false;
        save.textContent = "Save note";
        this.root.querySelector(".hint")!.innerHTML = `<span class="err">${esc((e as Error).message)}</span>`;
      }
    });
    setTimeout(() => textarea.focus(), 50);
  }

  showError(message: string, notConnected = false) {
    this.render(
      `<div class="msg ${notConnected ? "" : "err"}">${esc(message)}${notConnected ? ` <a href="${SITE_URL}/settings" target="_blank" rel="noreferrer">Connect it in CodeAtlas</a>` : ""}</div>`,
      notConnected ? "CodeAtlas" : "Couldn't save",
    );
  }

  close() {
    document.removeEventListener("keydown", this.onKey, true);
    this.host.remove();
  }
}

// CodeAtlas on leetcode.com: a small launcher button on problem pages and the note card it opens
// (the same card pops up by itself after an Accepted submission). Rendered in a closed shadow root
// so LeetCode's styles and scripts can't reach in, and our styles can't leak out.
import { renderMarkdown } from "../markdown";
import { HIGHLIGHT_CSS, highlight } from "../highlight";
import { SITE_URL, STATUS_LABEL, esc, shortDate, type CodeSaved, type NoteUpdate, type ProblemEntry, type ProblemStatus } from "../shared";

const STATUSES: ProblemStatus[] = ["SOLVED", "NEED_REVISION", "HARD_CONCEPT"];

/** Common patterns offered as one-click chips, alongside the problem's own LeetCode tags. */
export const COMMON_PATTERNS = [
  "Arrays & Hashing", "Two Pointers", "Sliding Window", "Stack", "Binary Search", "Linked List", "Trees", "Tries",
  "Heap / Priority Queue", "Backtracking", "Graphs", "Dynamic Programming", "Greedy", "Intervals", "Math & Geometry", "Bit Manipulation",
];

/** Patterns to suggest for a problem: what the user already picked, then its LeetCode tags, then common ones. */
export function suggestPatterns(current: string[], tags: string[], limit = 10): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const p of [...current, ...tags, ...COMMON_PATTERNS]) {
    const k = p.trim().toLowerCase();
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(p.trim());
    if (out.length >= Math.max(limit, current.length)) break;
  }
  return out;
}

const CSS = `
:host { all: initial; }
* { box-sizing: border-box; }
.wrap { font: 13px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #17171d; }
.pill { position: fixed; left: 16px; bottom: 16px; z-index: 2147483646; display: inline-flex; align-items: center; gap: 7px;
  height: 32px; padding: 0 12px 0 5px; border: 1px solid #e2dcff; border-radius: 99px; background: #fff; color: #17171d;
  font: 600 12px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; cursor: pointer;
  box-shadow: 0 4px 14px rgba(23,23,29,.14); transition: transform .15s, box-shadow .15s; animation: in .2s ease-out; }
.pill:hover { transform: translateY(-1px); box-shadow: 0 8px 20px rgba(23,23,29,.18); }
.pill .plogo { width: 22px; height: 22px; }
.pill .sub { color: #5d5e67; font-weight: 500; }
.pill .dot { width: 7px; height: 7px; border-radius: 99px; background: #008a3b; }
.pill .dot.rev { background: #d9480f; }
.card { position: fixed; right: 20px; bottom: 20px; z-index: 2147483647; width: 380px; max-height: calc(100vh - 40px); display: flex; flex-direction: column;
  background: #fff; border: 1px solid #ececf1; border-radius: 16px; box-shadow: 0 12px 32px rgba(23,23,29,.18); overflow: hidden; animation: in .18s ease-out; }
@keyframes in { from { transform: translateY(8px); opacity: 0 } to { transform: none; opacity: 1 } }
@media (prefers-reduced-motion: reduce) { .pill, .card { animation: none; transition: none; } }
.head { display: flex; align-items: center; gap: 10px; padding: 12px 14px; background: #f1edff; flex: none; }
.logo { width: 26px; height: 26px; border-radius: 8px; background: #7655e9; display: grid; place-items: center; flex: none; }
.head-text { flex: 1; min-width: 0; }
.kicker { font-size: 11px; font-weight: 600; color: #6440d6; text-transform: uppercase; letter-spacing: .04em; }
.title { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.x { border: 0; background: transparent; cursor: pointer; color: #5d5e67; font-size: 18px; line-height: 1; padding: 4px; border-radius: 6px; }
.x:hover { background: rgba(0,0,0,.06); }
.body { padding: 12px 14px 14px; overflow: auto; scrollbar-width: thin; }
.meta { display: flex; flex-wrap: wrap; gap: 4px 10px; color: #5d5e67; font-size: 11.5px; margin-bottom: 10px; }
.meta b { color: #17171d; font-weight: 600; }
.label { font-size: 11px; font-weight: 600; color: #5d5e67; text-transform: uppercase; letter-spacing: .04em; margin: 0 0 6px; }
.seg { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-bottom: 12px; }
.seg button { border: 1px solid #ececf1; background: #fff; border-radius: 10px; height: 30px; font: inherit; font-size: 12px; color: #5d5e67; cursor: pointer; }
.seg button[aria-pressed="true"] { border-color: #6440d6; background: #f1edff; color: #340098; font-weight: 600; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; }
.chip { border: 1px solid #ececf1; background: #fff; border-radius: 99px; height: 26px; padding: 0 10px; font: inherit; font-size: 12px; color: #5d5e67; cursor: pointer; }
.chip[aria-pressed="true"] { border-color: #6440d6; background: #6440d6; color: #fff; }
.chip.add { border-style: dashed; }
.chip-input { height: 26px; width: 130px; border: 1px solid #6440d6; border-radius: 99px; padding: 0 10px; font: inherit; font-size: 12px; outline: none; }
.tabs { display: flex; gap: 2px; margin-bottom: 6px; }
.tabs button { border: 0; background: none; padding: 4px 8px; border-radius: 8px; font: inherit; font-size: 12px; color: #5d5e67; cursor: pointer; }
.tabs button[aria-selected="true"] { background: #f1edff; color: #340098; font-weight: 600; }
.tabs .md { margin-left: auto; color: #85858f; font-size: 11px; align-self: center; }
textarea { width: 100%; min-height: 110px; resize: vertical; border: 1px solid #ececf1; border-radius: 10px;
  padding: 8px 10px; font: inherit; color: inherit; outline: none; display: block; }
textarea:focus { border-color: #6440d6; box-shadow: 0 0 0 3px rgba(100,64,214,.15); }
[hidden] { display: none !important; }
.md-box { min-height: 110px; max-height: 260px; overflow: auto; border: 1px solid #ececf1; border-radius: 10px; padding: 8px 10px; background: #fbfbfd; }
.approach { min-height: 0; max-height: 120px; margin-bottom: 12px; color: #33343b; }
.md-box p { margin: 0 0 6px; } .md-box ul, .md-box ol { margin: 0 0 6px; padding-left: 18px; }
.md-box code { background: #ececf1; border-radius: 4px; padding: 0 4px; font: 12px ui-monospace, SFMono-Regular, Menlo, monospace; }
.md-box pre { background: #17171d; color: #f4f4f7; border-radius: 8px; padding: 8px; overflow: auto; margin: 0 0 6px; }
.md-box pre code { background: none; padding: 0; color: inherit; }
.md-box a { color: #6440d6; }
.md-box .empty { color: #85858f; }
.code-note { font-size: 12px; color: #008a3b; background: #f0faf4; border: 1px solid #cdeed9; border-radius: 10px; padding: 7px 10px; margin-bottom: 10px; }
.code-note.info { color: #33343b; background: #f7f7fa; border-color: #ececf1; }
.linkbtn { border: 0; background: none; padding: 0; color: #6440d6; font: inherit; font-weight: 600; cursor: pointer; text-decoration: underline; }
:host(.dark) .code-note { color: #3ecf7a; background: #10291b; border-color: #1f4a32; }
:host(.dark) .code-note.info { color: #aeaebb; background: #1f1f27; border-color: #2a2a34; }
:host(.dark) .linkbtn { color: #b9a3ff; }
.label-row { display: flex; align-items: baseline; justify-content: space-between; }
.textbtn { border: 0; background: none; padding: 0; font: inherit; font-size: 11.5px; color: #6440d6; cursor: pointer; }
:host(.dark) .textbtn { color: #b9a3ff; }
.saved { margin-bottom: 12px; }
.saved summary { cursor: pointer; list-style: none; user-select: none; font-size: 12px; color: #5d5e67; }
.saved summary::-webkit-details-marker { display: none; }
.saved summary::before { content: "▸ "; }
.saved[open] summary::before { content: "▾ "; }
.saved .md-box, .saved .hl { margin-top: 6px; }
.ok { color: #008a3b; }
:host(.dark) .saved summary { color: #aeaebb; }
:host(.dark) .ok { color: #3ecf7a; }
textarea { margin-bottom: 12px; }
.note-preview { margin-bottom: 12px; }
.saved .hl { max-height: 260px; }
.row { display: flex; align-items: center; justify-content: space-between; margin-top: 10px; gap: 8px; }
.hint { color: #85858f; font-size: 11.5px; margin-top: 6px; }
a.link { color: #6440d6; font-weight: 600; text-decoration: none; font-size: 12px; }
a.link:hover { text-decoration: underline; }
.primary { border: 0; background: #6440d6; color: #fff; font: inherit; font-weight: 600; height: 32px; padding: 0 14px; border-radius: 10px; cursor: pointer; }
.primary:hover { background: #5533c4; }
.primary:disabled { opacity: .6; cursor: default; }
.msg { padding: 12px 14px; color: #5d5e67; }
.msg a { color: #6440d6; font-weight: 600; }
.err { color: #ba1a1a; }
/* Dark theme: follows LeetCode's own theme (it sets class="dark" on <html>), else the OS setting. */
:host(.dark) .wrap, :host(.dark) .pill { color: #ececf1; }
:host(.dark) .pill { background: #18181e; border-color: #3a3150; box-shadow: 0 4px 14px rgba(0,0,0,.5); }
:host(.dark) .pill .sub, :host(.dark) .meta, :host(.dark) .label, :host(.dark) .x, :host(.dark) .msg, :host(.dark) .tabs button, :host(.dark) .seg button, :host(.dark) .chip { color: #aeaebb; }
:host(.dark) .meta b { color: #ececf1; }
:host(.dark) .card { color-scheme: dark; background: #18181e; border-color: #2a2a34; box-shadow: 0 12px 32px rgba(0,0,0,.55); }
:host(.dark) .head { background: #262044; }
:host(.dark) .kicker, :host(.dark) a.link, :host(.dark) .msg a, :host(.dark) .md-box a { color: #b9a3ff; }
:host(.dark) .x:hover { background: rgba(255,255,255,.08); }
:host(.dark) .seg button, :host(.dark) .chip { background: #18181e; border-color: #2a2a34; }
:host(.dark) .seg button[aria-pressed="true"] { background: #262044; border-color: #8467f2; color: #ddd2ff; }
:host(.dark) .chip[aria-pressed="true"] { background: #7c5cf0; border-color: #7c5cf0; color: #fff; }
:host(.dark) .chip-input { background: #18181e; color: #ececf1; border-color: #8467f2; }
:host(.dark) .tabs button[aria-selected="true"] { background: #262044; color: #ddd2ff; }
:host(.dark) textarea { background: #0f0f14; border-color: #2a2a34; color: #ececf1; }
:host(.dark) textarea:focus { border-color: #8467f2; box-shadow: 0 0 0 3px rgba(132,103,242,.25); }
:host(.dark) .md-box { background: #0f0f14; border-color: #2a2a34; color: #ececf1; }
:host(.dark) .md-box code { background: #2a2a34; }
.md-box pre.hl code, :host(.dark) .md-box pre.hl code { background: none; padding: 0; }
:host(.dark) .primary { background: #7c5cf0; } :host(.dark) .primary:hover { background: #8b6cf6; }
:host(.dark) .hint { color: #81818f; }
:host(.dark) .err { color: #ff6b6b; }
`;

const LOGO = `<svg viewBox="0 0 32 32" width="18" height="18" aria-hidden="true"><path d="M9 16a7 7 0 1 1 7 7" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/><circle cx="16" cy="16" r="2.5" fill="#fff"/></svg>`;
const PILL_LOGO = `<svg class="plogo" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="16" fill="#7655e9"/><path d="M10 16a6 6 0 1 1 6 6" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/><circle cx="16" cy="16" r="2.2" fill="#fff"/></svg>`;

export interface EditorOptions {
  kicker: string;
  /** The accepted code and what the server did with it (only when "save my code" is on). */
  code?: { status: Exclude<CodeSaved, null>; code: { code: string; language: string | null } };
  entry: Pick<ProblemEntry, "id" | "status" | "notes" | "patterns"> & Partial<ProblemEntry>;
  tags: string[];
  onSave(update: NoteUpdate): Promise<void>;
}

export class Overlay {
  private host: HTMLElement;
  private root: ShadowRoot;
  private wrap: HTMLElement;
  private cardOpen = false;
  private onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape" && this.cardOpen) this.closeCard();
  };
  /** Called after the card closes, so the launcher can come back. */
  onClose: (() => void) | null = null;

  constructor(private problemTitle = "") {
    document.getElementById("codeatlas-overlay")?.remove();
    this.host = document.createElement("div");
    this.host.id = "codeatlas-overlay";
    // Closed, so LeetCode's page scripts can't reach into the note box.
    this.root = this.host.attachShadow({ mode: __OPEN_SHADOW__ ? "open" : "closed" });
    this.root.innerHTML = `<style>${CSS}${HIGHLIGHT_CSS}</style><div class="wrap"></div>`;
    this.wrap = this.root.querySelector(".wrap")!;
    document.documentElement.appendChild(this.host);
    this.syncTheme();
    // LeetCode switches theme by toggling a class on <html>; follow it.
    new MutationObserver(() => this.syncTheme()).observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme"] });
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => this.syncTheme());
    document.addEventListener("keydown", this.onKey, true);
  }

  private syncTheme() {
    const html = document.documentElement;
    const lc = html.classList.contains("dark") ? "dark" : html.classList.contains("light") ? "light" : html.dataset.theme;
    const dark = lc ? lc === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
    this.host.classList.toggle("dark", dark);
  }

  setTitle(title: string) {
    this.problemTitle = title;
  }

  get isCardOpen() {
    return this.cardOpen;
  }

  // ---- Launcher ----

  showLauncher(entry: ProblemEntry | null | undefined, onClick: () => void) {
    if (this.cardOpen) return;
    const sub = entry === undefined ? "" : entry === null ? "Not solved yet" : entry.solvedAt ? `Solved ${shortDate(entry.solvedAt)}` : "Solved";
    const due = !!entry?.nextReviewAt && new Date(entry.nextReviewAt) <= new Date();
    const dotTitle = due ? "Revision due" : entry ? STATUS_LABEL[entry.status] : "";
    this.wrap.innerHTML = `<button class="pill" title="${entry === null ? "You haven't solved this problem yet. It's saved to CodeAtlas when you get Accepted." : "CodeAtlas: your note for this problem"}">
      ${PILL_LOGO}<span>CodeAtlas</span>${sub ? `<span class="sub">· ${esc(sub)}</span>` : ""}
      ${entry ? `<span class="dot${due || entry.status !== "SOLVED" ? " rev" : ""}" title="${esc(dotTitle)}"></span>` : ""}
    </button>`;
    this.wrap.querySelector(".pill")!.addEventListener("click", onClick);
  }

  hideLauncher() {
    if (!this.cardOpen) this.wrap.innerHTML = "";
  }

  // ---- Card ----

  private renderCard(body: string, kicker: string) {
    this.cardOpen = true;
    this.wrap.innerHTML = `
      <div class="card" role="dialog" aria-label="CodeAtlas">
        <div class="head">
          <div class="logo">${LOGO}</div>
          <div class="head-text"><div class="kicker">${esc(kicker)}</div><div class="title">${esc(this.problemTitle)}</div></div>
          <button class="x" aria-label="Close">×</button>
        </div>
        ${body}
      </div>`;
    this.wrap.querySelector(".x")!.addEventListener("click", () => this.closeCard());
  }

  showLoading(kicker = "Accepted", text = "Saving to CodeAtlas…") {
    this.renderCard(`<div class="msg">${esc(text)}</div>`, kicker);
  }

  showEditor(opts: EditorOptions) {
    const { entry } = opts;
    let status = entry.status;
    const patterns = new Set(entry.patterns);
    let suggestions = suggestPatterns(entry.patterns, opts.tags);

    const meta = [
      entry.solvedAt ? `Solved <b>${esc(shortDate(entry.solvedAt))}</b>` : "",
      entry.reviewCount ? `Revised <b>${entry.reviewCount}×</b>` : "",
      entry.nextReviewAt ? `Next revision <b>${new Date(entry.nextReviewAt) <= new Date() ? "due now" : esc(shortDate(entry.nextReviewAt))}</b>` : "",
    ].filter(Boolean);

    const codeSaved = Boolean(opts.code) && opts.code?.status !== "kept";
    if (codeSaved) meta.push(`<span class="ok">✓ Code saved</span>`);
    const hasSaved = Boolean(entry.approach || entry.code?.trim());

    this.renderCard(
      `<div class="body">
        ${meta.length ? `<div class="meta">${meta.map((m) => `<span>${m}</span>`).join("")}</div>` : ""}
        ${opts.code && !codeSaved ? `<div class="code-note info">Your note already has different code. <button class="linkbtn" data-replace-code>Replace it with this solution</button></div>` : ""}
        ${hasSaved ? `<details class="saved"><summary>Your approach and code</summary>
          ${entry.approach ? `<div class="md-box approach">${renderMarkdown(entry.approach)}</div>` : ""}
          ${entry.code?.trim() ? `<pre class="hl"><code>${highlight(entry.code, entry.codeLanguage)}</code></pre>` : ""}
        </details>` : ""}
        <div class="seg" role="radiogroup" aria-label="How did it go?">
          ${STATUSES.map((s) => `<button data-status="${s}" role="radio" aria-pressed="${s === status}" title="${s === "SOLVED" ? "Got it" : "Adds it to your revision queue"}">${STATUS_LABEL[s]}</button>`).join("")}
        </div>
        <div class="label-row"><p class="label">Note</p><button class="textbtn" data-preview>Preview</button></div>
        <textarea placeholder="The approach, the trick, or what tripped you up… (Markdown works)">${esc(entry.notes ?? "")}</textarea>
        <div class="md-box note-preview" hidden></div>
        <p class="label">Patterns</p>
        <div class="chips"></div>
        <div class="row">
          <a class="link" href="${esc(`${SITE_URL}/problems/${encodeURIComponent(entry.id)}`)}" target="_blank" rel="noreferrer">Open in CodeAtlas ↗</a>
          <button class="primary" title="Save (⌘/Ctrl + Enter) · Esc closes">Save</button>
        </div>
        <div class="hint" hidden></div>
      </div>`,
      opts.kicker,
    );

    const segButtons = [...this.wrap.querySelectorAll<HTMLButtonElement>(".seg button")];
    for (const b of segButtons) {
      b.addEventListener("click", () => {
        status = b.dataset.status as ProblemStatus;
        for (const o of segButtons) o.setAttribute("aria-pressed", String(o === b));
      });
    }

    const chips = this.wrap.querySelector<HTMLElement>(".chips")!;
    // Chosen patterns and a few likely ones; the rest wait behind "+ More".
    let showAll = false;
    const renderChips = () => {
      const few = [...new Set([...suggestions.filter((p) => patterns.has(p)), ...suggestions])].slice(0, Math.max(4, patterns.size));
      const shown = showAll ? suggestions : few;
      chips.innerHTML =
        shown.map((p) => `<button class="chip" data-p="${esc(p)}" aria-pressed="${patterns.has(p)}">${esc(p)}</button>`).join("") +
        (showAll ? `<button class="chip add" data-add="1">+ Add your own</button>` : `<button class="chip add" data-more="1">+ More</button>`);
    };
    renderChips();
    chips.addEventListener("click", (e) => {
      const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
      if (!b) return;
      if (b.dataset.more) {
        showAll = true;
        renderChips();
        return;
      }
      if (b.dataset.add) {
        const input = document.createElement("input");
        input.className = "chip-input";
        input.placeholder = "Pattern name";
        input.maxLength = 60;
        b.replaceWith(input);
        input.focus();
        let done = false;
        const commit = () => {
          if (done) return;
          done = true;
          const v = input.value.trim();
          if (v && patterns.size < 20) {
            patterns.add(v);
            if (!suggestions.includes(v)) suggestions = [...suggestions, v];
          }
          renderChips();
        };
        input.addEventListener("keydown", (ev) => {
          ev.stopPropagation();
          if (ev.key === "Enter") commit();
          if (ev.key === "Escape") {
            done = true;
            renderChips();
          }
        });
        input.addEventListener("blur", commit);
        return;
      }
      const p = b.dataset.p!;
      if (patterns.has(p)) patterns.delete(p);
      else if (patterns.size < 20) patterns.add(p);
      b.setAttribute("aria-pressed", String(patterns.has(p)));
    });

    const textarea = this.wrap.querySelector("textarea")!;
    const preview = this.wrap.querySelector<HTMLElement>(".note-preview")!;
    const previewBtn = this.wrap.querySelector<HTMLButtonElement>("[data-preview]")!;
    previewBtn.addEventListener("click", () => {
      const showPreview = preview.hidden;
      textarea.hidden = showPreview;
      preview.hidden = !showPreview;
      previewBtn.textContent = showPreview ? "Edit" : "Preview";
      if (showPreview) preview.innerHTML = textarea.value.trim() ? renderMarkdown(textarea.value) : `<p class="empty">Nothing to preview yet.</p>`;
      else textarea.focus();
    });

    const save = this.wrap.querySelector<HTMLButtonElement>(".primary")!;
    const hint = this.wrap.querySelector<HTMLElement>(".hint")!;
    // "Replace the note's code": sent with the next save.
    let replaceCode = false;
    this.wrap.querySelector<HTMLButtonElement>("[data-replace-code]")?.addEventListener("click", (e) => {
      replaceCode = true;
      (e.currentTarget as HTMLElement).parentElement!.textContent = "✓ This solution will replace the note's code when you save.";
    });
    // Keep LeetCode's editor shortcuts from firing while typing here.
    textarea.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Escape") this.closeCard();
      if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save.click();
    });
    save.addEventListener("click", async () => {
      save.disabled = true;
      save.textContent = "Saving…";
      try {
        await opts.onSave({ notes: textarea.value.trim(), status, patterns: [...patterns], ...(replaceCode && opts.code ? { code: opts.code.code } : {}) });
        save.textContent = "Saved ✓";
        hint.hidden = false;
        hint.textContent = status === "SOLVED" ? "Saved to CodeAtlas." : "Saved. It's in your revision queue.";
        setTimeout(() => this.closeCard(), 1400);
      } catch (e) {
        save.disabled = false;
        save.textContent = "Save";
        hint.hidden = false;
        hint.innerHTML = `<span class="err">${esc((e as Error).message)}</span>`;
      }
    });
    setTimeout(() => textarea.focus(), 50);
  }

  showNotLogged() {
    this.renderCard(
      `<div class="msg">You haven't solved this problem yet. When you get <b>Accepted</b>, CodeAtlas saves it automatically and this box opens so you can add a note.
        <div class="row"><a class="link" href="${esc(SITE_URL)}/problems" target="_blank" rel="noreferrer">Your problems ↗</a></div></div>`,
      "CodeAtlas",
    );
  }

  showError(message: string, notConnected = false) {
    this.renderCard(
      `<div class="msg ${notConnected ? "" : "err"}">${esc(message)}${notConnected ? ` <a href="${esc(SITE_URL)}/settings" target="_blank" rel="noreferrer">Connect it in CodeAtlas</a>` : ""}</div>`,
      notConnected ? "CodeAtlas" : "Couldn't save",
    );
  }

  closeCard() {
    if (!this.cardOpen) return;
    this.cardOpen = false;
    this.wrap.innerHTML = "";
    this.onClose?.();
  }
}

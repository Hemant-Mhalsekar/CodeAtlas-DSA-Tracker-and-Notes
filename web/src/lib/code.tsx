// Syntax highlighting for code in notes (Prism, a small set of interview languages).
// Prism escapes everything it outputs, so the HTML it returns is safe to render.
import Prism from "prismjs";
import "prismjs/components/prism-clike";
import "prismjs/components/prism-c";
import "prismjs/components/prism-cpp";
import "prismjs/components/prism-java";
import "prismjs/components/prism-python";
import "prismjs/components/prism-javascript";
import "prismjs/components/prism-typescript";
import "prismjs/components/prism-go";
import "prismjs/components/prism-csharp";
import "prismjs/components/prism-kotlin";
import "prismjs/components/prism-swift";
import "prismjs/components/prism-rust";
import "prismjs/components/prism-sql";
import "prismjs/components/prism-ruby";
import "prismjs/components/prism-scala";
import "prismjs/components/prism-dart";
import { clsx } from "clsx";
import { useMemo, useRef, type KeyboardEvent } from "react";

/** The names CodeAtlas uses (and Markdown fence names) → Prism grammar ids. */
const GRAMMAR: Record<string, string> = {
  python: "python", py: "python", python3: "python", java: "java", "c++": "cpp", cpp: "cpp", c: "c", "c#": "csharp", csharp: "csharp", cs: "csharp",
  javascript: "javascript", js: "javascript", typescript: "typescript", ts: "typescript", go: "go", golang: "go", kotlin: "kotlin", kt: "kotlin",
  swift: "swift", rust: "rust", rs: "rust", sql: "sql", mysql: "sql", ruby: "ruby", rb: "ruby", scala: "scala", dart: "dart",
};

/** Guesses the language of a snippet when none was chosen. */
export function guessLanguage(code: string): string | null {
  const c = code.slice(0, 3000);
  if (/^\s*(SELECT|WITH|INSERT|UPDATE|DELETE)\b/im.test(c) && /\bFROM\b/i.test(c)) return "sql";
  if (/#include\s*<|std::|vector<|\bauto\s+\w+\s*=|->\s*\w+\s*\(|\bnullptr\b/.test(c)) return "cpp";
  if (/\bfn\s+\w+\s*\(|\blet\s+mut\b|\bimpl\b|->\s*(i32|i64|usize|bool|Vec)/.test(c)) return "rust";
  if (/\bfunc\s+\w+\s*\(.*\)\s*[\w\[\]*]*\s*\{|\bpackage\s+main\b|:=/.test(c)) return "go";
  if (/\bdef\s+\w+\s*\(.*\)\s*(->\s*[\w\[\], .]+)?:\s*$|^\s*(from|import)\s+\w+|self\.\w+|\belif\b/m.test(c)) return "python";
  if (/\bfun\s+\w+\s*\(|\bval\s+\w+\s*[:=]/.test(c)) return "kotlin";
  if (/\bfunc\s+\w+\s*\(.*\)\s*->|\bvar\s+\w+\s*:\s*\[/.test(c)) return "swift";
  if (/\b(public|private)\s+(int|void|boolean|String|List<|int\[\])|\bnew\s+HashMap<|System\.out\./.test(c)) return "java";
  if (/\bpublic\s+\w+(\[\])?\s+\w+\s*\(|\bvar\s+\w+\s*=\s*new\b|\bDictionary<|\bConsole\.Write/.test(c)) return "csharp";
  if (/:\s*(number|string|boolean)\b|\binterface\s+\w+\s*\{|<\w+>\s*\(/.test(c)) return "typescript";
  if (/\b(const|let|var)\s+\w+\s*=|\bfunction\s*\w*\s*\(|=>/.test(c)) return "javascript";
  return null;
}

const LABEL: Record<string, string> = {
  python: "Python", java: "Java", cpp: "C++", c: "C", csharp: "C#", javascript: "JavaScript", typescript: "TypeScript", go: "Go",
  kotlin: "Kotlin", swift: "Swift", rust: "Rust", sql: "SQL", ruby: "Ruby", scala: "Scala", dart: "Dart",
};
/** Display name for the language we'd guess for this code, e.g. "Java". */
export const guessedLabel = (code: string) => {
  const id = guessLanguage(code);
  return id ? LABEL[id] : null;
};

export function grammarFor(language: string | null | undefined, code: string) {
  const id = (language && GRAMMAR[language.trim().toLowerCase()]) || guessLanguage(code);
  return id && Prism.languages[id] ? { id, grammar: Prism.languages[id] } : null;
}

export function highlight(code: string, language?: string | null): string {
  const g = grammarFor(language, code);
  if (!g) return Prism.util.encode(code) as string;
  return Prism.highlight(code, g.grammar, g.id);
}

const BOX = "code-hl rounded-xl bg-[#17171d] p-4 font-mono text-[13px] leading-relaxed text-[#e4e4ec]";

/** Read-only highlighted code. */
export function CodeBlock({ code, language, className }: { code: string; language?: string | null; className?: string }) {
  const html = useMemo(() => highlight(code, language), [code, language]);
  return <pre className={clsx(BOX, "overflow-x-auto", className)}><code dangerouslySetInnerHTML={{ __html: html }} /></pre>;
}

/**
 * Editable highlighted code: a transparent textarea over a highlighted copy of the same text, both
 * in one grid cell so they always line up (lines wrap instead of scrolling sideways).
 */
export function CodeEditor({ value, onChange, language, placeholder, onFocus, label }: {
  value: string;
  onChange: (v: string) => void;
  language?: string | null;
  placeholder?: string;
  onFocus?: () => void;
  label: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const html = useMemo(() => highlight(value, language), [value, language]);
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    const el = e.currentTarget;
    const { selectionStart: s, selectionEnd: end, value: v } = el;
    const set = (next: string, caret: number) => {
      onChange(next);
      requestAnimationFrame(() => el.setSelectionRange(caret, caret));
    };
    if (e.key === "Tab" && !e.shiftKey) {
      e.preventDefault();
      set(`${v.slice(0, s)}    ${v.slice(end)}`, s + 4);
    } else if (e.key === "Enter" && !e.metaKey && !e.ctrlKey) {
      // Keep the current line's indent (one level more after an opening brace or colon).
      const lineStart = v.lastIndexOf("\n", s - 1) + 1;
      const indent = v.slice(lineStart, s).match(/^[ \t]*/)![0];
      const extra = /[{[(:]\s*$/.test(v.slice(lineStart, s)) ? "    " : "";
      e.preventDefault();
      set(`${v.slice(0, s)}\n${indent}${extra}${v.slice(end)}`, s + 1 + indent.length + extra.length);
    }
  };
  const shared = "col-start-1 row-start-1 m-0 min-h-[9rem] whitespace-pre-wrap break-words p-4 font-mono text-[13px] leading-relaxed [overflow-wrap:anywhere] [tab-size:4]";
  return (
    <div className="code-hl grid rounded-2xl bg-[#17171d] focus-within:ring-2 focus-within:ring-primary/40">
      <pre aria-hidden className={clsx(shared, "pointer-events-none text-[#e4e4ec]")}>
        <code dangerouslySetInnerHTML={{ __html: html + "\n" }} />
      </pre>
      <textarea
        ref={ref}
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={onFocus}
        onKeyDown={onKeyDown}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        placeholder={placeholder}
        className={clsx(shared, "resize-none overflow-hidden bg-transparent text-transparent caret-white outline-none selection:bg-primary/40 selection:text-transparent placeholder:text-[#6b7089]")}
      />
    </div>
  );
}

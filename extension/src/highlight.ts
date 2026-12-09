// Syntax highlighting for code shown in the note box (same languages and colours as the website).
// Prism escapes what it outputs, so the HTML is safe to insert.
import "./prism-manual";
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

const GRAMMAR: Record<string, string> = {
  python: "python", py: "python", python3: "python", java: "java", "c++": "cpp", cpp: "cpp", c: "c", "c#": "csharp", csharp: "csharp", cs: "csharp",
  javascript: "javascript", js: "javascript", typescript: "typescript", ts: "typescript", go: "go", golang: "go", kotlin: "kotlin", kt: "kotlin",
  swift: "swift", rust: "rust", rs: "rust", sql: "sql", mysql: "sql", ruby: "ruby", rb: "ruby", scala: "scala", dart: "dart",
};

/** Guesses the language of a snippet when none is known. */
export function guessLanguage(code: string): string | null {
  const c = code.slice(0, 3000);
  if (/^\s*(SELECT|WITH|INSERT|UPDATE|DELETE)\b/im.test(c) && /\bFROM\b/i.test(c)) return "sql";
  if (/#include\s*<|std::|vector<|\bauto\s+\w+\s*=|\bnullptr\b/.test(c)) return "cpp";
  if (/\bfn\s+\w+\s*\(|\blet\s+mut\b|\bimpl\b/.test(c)) return "rust";
  if (/\bfunc\s+\w+\s*\(.*\)\s*[\w\[\]*]*\s*\{|\bpackage\s+main\b|:=/.test(c)) return "go";
  if (/\bdef\s+\w+\s*\(.*\)\s*(->\s*[\w\[\], .]+)?:\s*$|^\s*(from|import)\s+\w+|self\.\w+|\belif\b/m.test(c)) return "python";
  if (/\bfun\s+\w+\s*\(|\bval\s+\w+\s*[:=]/.test(c)) return "kotlin";
  if (/\b(public|private)\s+(int|void|boolean|String|List<|int\[\])|\bnew\s+HashMap<|System\.out\./.test(c)) return "java";
  if (/:\s*(number|string|boolean)\b|\binterface\s+\w+\s*\{/.test(c)) return "typescript";
  if (/\b(const|let|var)\s+\w+\s*=|\bfunction\s*\w*\s*\(|=>/.test(c)) return "javascript";
  return null;
}

export function highlight(code: string, language?: string | null): string {
  const id = (language && GRAMMAR[language.trim().toLowerCase()]) || guessLanguage(code);
  const grammar = id ? Prism.languages[id] : undefined;
  return grammar ? Prism.highlight(code, grammar, id!) : (Prism.util.encode(code) as string);
}

/** Token colours, for a dark code background (used inside the note box's shadow root). */
export const HIGHLIGHT_CSS = `
.hl { background: #17171d; color: #e4e4ec; border-radius: 10px; padding: 10px 12px; margin: 0 0 8px; overflow: auto;
  font: 11.5px/1.55 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; tab-size: 4;
  /* Keep code lines intact (scroll sideways); dark, thin scrollbars to match. */
  white-space: pre; color-scheme: dark; scrollbar-width: thin; scrollbar-color: #43434f transparent; }
.hl code { font: inherit; background: none; padding: 0; color: inherit; }
.hl .token.comment, .hl .token.prolog, .hl .token.doctype, .hl .token.cdata { color: #6b7089; font-style: italic; }
.hl .token.keyword, .hl .token.important, .hl .token.atrule, .hl .token.rule { color: #c792ea; }
.hl .token.string, .hl .token.char, .hl .token.attr-value, .hl .token.template-string, .hl .token.regex { color: #c3e88d; }
.hl .token.number, .hl .token.boolean, .hl .token.constant, .hl .token.symbol { color: #f78c6c; }
.hl .token.function, .hl .token.method { color: #82aaff; }
.hl .token.class-name, .hl .token.builtin, .hl .token.namespace { color: #ffcb6b; }
.hl .token.operator, .hl .token.entity, .hl .token.url { color: #89ddff; }
.hl .token.punctuation { color: #a6accd; }
.hl .token.annotation, .hl .token.decorator, .hl .token.directive, .hl .token.macro, .hl .token.property { color: #f07178; }
`;

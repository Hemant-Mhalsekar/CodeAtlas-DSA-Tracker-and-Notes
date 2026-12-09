import { CodeBlock } from "../lib/code";
import { AlertTriangle, Lightbulb } from "lucide-react";
import type { ProblemItem } from "../lib/api";
import { hasAnyNote } from "../lib/format";
import { Markdown } from "../lib/markdown";

/** Read-only rendering of a problem's notes (used when revising). */
export function NoteView({ p, collapseCode = false }: { p: ProblemItem; collapseCode?: boolean }) {
  const n = p.note;
  if (!hasAnyNote(p)) {
    return <p className="text-ink-2">No notes for this one yet. After rating it, add what you remember on the problem page.</p>;
  }
  return (
    <div className="space-y-5 text-ink-2">
      {p.mistakes.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {p.mistakes.map((m) => <span key={m} className="rounded-full bg-hard-soft px-2.5 py-0.5 text-xs font-medium text-hard">{m}</span>)}
        </div>
      )}
      {n.approach && <div><h3 className="mb-1 font-display font-semibold text-ink">Approach</h3><Markdown text={n.approach} /></div>}
      {(n.timeComplexity || n.spaceComplexity) && (
        <div className="grid gap-3 sm:grid-cols-2">
          {n.timeComplexity && <div className="rounded-xl bg-canvas p-3"><p className="text-xs">Time</p><p className="font-mono font-semibold text-ink">{n.timeComplexity}</p>{n.timeNote && <p className="text-[13px]">{n.timeNote}</p>}</div>}
          {n.spaceComplexity && <div className="rounded-xl bg-canvas p-3"><p className="text-xs">Space</p><p className="font-mono font-semibold text-ink">{n.spaceComplexity}</p>{n.spaceNote && <p className="text-[13px]">{n.spaceNote}</p>}</div>}
        </div>
      )}
      {n.insights && <div><h3 className="mb-1 flex items-center gap-2 font-display font-semibold text-ink"><Lightbulb className="size-4 text-medium" /> Key insights</h3><Markdown text={n.insights} /></div>}
      {n.pitfalls && <div className="rounded-xl border border-medium/25 bg-medium-soft/50 p-3"><h3 className="mb-1 flex items-center gap-2 font-display font-semibold text-ink"><AlertTriangle className="size-4 text-medium" /> Pitfalls</h3><Markdown text={n.pitfalls} /></div>}
      {n.code && (collapseCode ? (
        <details className="group">
          <summary className="flex cursor-pointer list-none items-center gap-2 font-display font-semibold text-ink [&::-webkit-details-marker]:hidden">
            <span className="text-muted transition-transform group-open:rotate-90">▸</span> Code{n.codeLanguage ? <span className="text-xs font-normal text-muted">{n.codeLanguage}</span> : null}
          </summary>
          <div className="mt-2"><CodeBlock code={n.code} language={n.codeLanguage} /></div>
        </details>
      ) : <div><h3 className="mb-1 font-display font-semibold text-ink">Code{n.codeLanguage ? <span className="ml-2 text-xs font-normal text-muted">{n.codeLanguage}</span> : null}</h3><CodeBlock code={n.code} language={n.codeLanguage} /></div>)}
      {p.notes?.trim() && <div><h3 className="mb-1 font-display font-semibold text-ink">Quick notes</h3><Markdown text={p.notes} /></div>}
    </div>
  );
}

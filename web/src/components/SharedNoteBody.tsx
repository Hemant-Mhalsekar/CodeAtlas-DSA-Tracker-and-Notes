import { AlertTriangle, Clock, Code2, Database, Lightbulb, NotebookPen, Route } from "lucide-react";
import type { ReactNode } from "react";
import type { StructuredNote } from "../lib/api";
import { Markdown } from "../lib/markdown";

function Block({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <section className="card p-6">
      <h2 className="flex items-center gap-2 font-semibold">{icon}{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** Full-page, read-only rendering of a shared note (one card per section). */
export function SharedNoteBody({ note, notes, patterns, mistakes }: { note: StructuredNote; notes: string | null; patterns: string[]; mistakes: string[] }) {
  const hasComplexity = note.timeComplexity || note.spaceComplexity || note.timeNote || note.spaceNote;
  const empty = !note.approach && !hasComplexity && !note.insights && !note.pitfalls && !note.code && !notes?.trim();
  return (
    <div className="space-y-6">
      {empty && <p className="card p-6 text-[13px] text-ink-2">No notes written yet.</p>}
      {note.approach && <Block title="Approach" icon={<Route className="size-[18px] text-primary" />}><Markdown text={note.approach} className="text-[14px] leading-relaxed" /></Block>}
      {hasComplexity && (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
          <Block title="Time complexity" icon={<Clock className="size-[18px] text-primary" />}>
            <p className="font-mono text-lg font-semibold">{note.timeComplexity || "–"}</p>
            {note.timeNote && <Markdown text={note.timeNote} className="mt-1 text-[13px] text-ink-2" />}
          </Block>
          <Block title="Space complexity" icon={<Database className="size-[18px] text-primary" />}>
            <p className="font-mono text-lg font-semibold">{note.spaceComplexity || "–"}</p>
            {note.spaceNote && <Markdown text={note.spaceNote} className="mt-1 text-[13px] text-ink-2" />}
          </Block>
        </div>
      )}
      {note.insights && <Block title="Key insights" icon={<Lightbulb className="size-[18px] text-medium" />}><Markdown text={note.insights} className="text-[14px] leading-relaxed" /></Block>}
      {note.pitfalls && <Block title="Pitfalls" icon={<AlertTriangle className="size-[18px] text-hard" />}><Markdown text={note.pitfalls} className="text-[14px] leading-relaxed" /></Block>}
      {note.code && (
        <section className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-6 py-3"><h2 className="flex items-center gap-2 font-semibold"><Code2 className="size-[18px] text-primary" /> Code</h2>{note.codeLanguage && <span className="rounded-md bg-canvas px-2 py-0.5 text-xs text-ink-2">{note.codeLanguage}</span>}</div>
          <pre className="overflow-x-auto bg-[#17171d] p-5 font-mono text-[13px] leading-relaxed text-[#ececf1]"><code>{note.code}</code></pre>
        </section>
      )}
      {notes?.trim() && <Block title="Quick notes" icon={<NotebookPen className="size-[18px] text-primary" />}><Markdown text={notes} className="text-[14px] leading-relaxed" /></Block>}
      {(patterns.length > 0 || mistakes.length > 0) && (
        <section className="card flex flex-wrap gap-6 p-6 text-[13px]">
          {patterns.length > 0 && <div><p className="mb-2 text-xs font-medium text-ink-2">Patterns</p><div className="flex flex-wrap gap-1.5">{patterns.map((t) => <span key={t} className="rounded-full bg-primary-container px-2.5 py-0.5 text-xs text-primary">{t}</span>)}</div></div>}
          {mistakes.length > 0 && <div><p className="mb-2 text-xs font-medium text-ink-2">Mistakes made</p><div className="flex flex-wrap gap-1.5">{mistakes.map((t) => <span key={t} className="rounded-full bg-hard/10 px-2.5 py-0.5 text-xs text-hard">{t}</span>)}</div></div>}
        </section>
      )}
    </div>
  );
}

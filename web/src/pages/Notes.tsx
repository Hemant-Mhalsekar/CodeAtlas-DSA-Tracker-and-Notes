import { BookOpen, Search } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { DifficultyBadge, EmptyState, Skeleton } from "../components/ui";
import { useProblems } from "../hooks/queries";
import { problemLabel, timeAgo } from "../lib/format";

/** Plain-text preview: drop Markdown markers but keep the code itself (brackets, minus signs…). */
const excerpt = (s: string) =>
  s.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/^\s*(?:[-*•]|\d+[.)])\s+/gm, "").replace(/[`*#>]/g, "").replace(/\s+/g, " ").trim().slice(0, 180);

export function NotesPage() {
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const { data, isLoading } = useProblems({ hasNotes: "true", q: debounced || undefined, sort: "updated", pageSize: 60 });

  return (
    <>
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight">Notes</h1>
          <p className="mt-1 text-ink-2">Everything you've written about the problems you solved.</p>
        </div>
        <div className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input className="input pl-9" placeholder="Search your notes…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search notes" />
        </div>
      </div>
      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-44" />)}</div>
      ) : !data?.items.length ? (
        <div className="card">
          <EmptyState icon={<BookOpen className="size-5" />} title={debounced ? "No notes match" : "No notes yet"} body={debounced ? "Try another word." : "Open any problem and write down the approach, complexity and pitfalls. Notes from the Chrome extension land here too."} action={<Link to="/problems" className="btn-primary">Go to problems</Link>} />
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {data.items.map((it) => {
            const text = it.note.approach || it.note.insights || it.notes || it.note.pitfalls || "";
            return (
              <Link key={it.id} to={`/problems/${it.id}`} className="card flex flex-col p-5 transition-shadow hover:shadow-md">
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-display font-semibold leading-snug">{problemLabel(it.problem)}</h2>
                  <DifficultyBadge value={it.problem.difficulty} />
                </div>
                <p className="mt-2 line-clamp-3 flex-1 text-[13px] text-ink-2">{excerpt(text) || "Code and complexity only."}</p>
                <div className="mt-4 flex flex-wrap items-center gap-1.5">
                  {it.note.timeComplexity && <span className="rounded-md bg-canvas px-2 py-0.5 font-mono text-[11px] text-ink">{it.note.timeComplexity}</span>}
                  {[...it.patterns, ...it.problem.tags].slice(0, 2).map((t) => <span key={t} className="rounded-full bg-primary-container px-2 py-0.5 text-[11px] text-on-primary-container">{t}</span>)}
                  {it.mistakes.length > 0 && <span className="rounded-full bg-hard-soft px-2 py-0.5 text-[11px] text-hard">{it.mistakes.length} mistake{it.mistakes.length > 1 ? "s" : ""}</span>}
                  <span className="ml-auto text-[11px] text-muted">{timeAgo(it.updatedAt)}</span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}

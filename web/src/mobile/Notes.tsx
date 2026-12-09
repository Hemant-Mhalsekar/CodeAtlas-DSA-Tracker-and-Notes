import { ArrowLeft, BookOpen, ExternalLink, Search, Star } from "lucide-react";
import { useDeferredValue, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { NoteView } from "../components/NoteView";
import { DifficultyBadge, EmptyState, Skeleton } from "../components/ui";
import { useProblem, useProblems } from "../hooks/queries";
import { relativeDay } from "../lib/format";
import { MobileHeader } from "./MobileLayout";

/** First readable line of a Markdown note (list markers, headings and emphasis removed). */
const firstLine = (s: string | null | undefined) =>
  (s ?? "").split("\n").map((l) => l.replace(/^\s*(#{1,6}|[-*>]|\d+[.)])\s+/, "").replace(/[*`]/g, "").trim()).find((l) => l && !l.startsWith("```")) ?? "";

export function MobileNotes() {
  const [q, setQ] = useState("");
  const query = useDeferredValue(q.trim());
  const { data, isLoading } = useProblems({ hasNotes: "true", q: query || undefined, pageSize: 50, sort: "updated" });
  const items = data?.items ?? [];
  return (
    <div className="space-y-4">
      <MobileHeader title="Notes" subtitle={data ? `${data.total} problem${data.total === 1 ? "" : "s"} with notes` : "Your notes"} />
      <label className="relative block">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
        <input className="input h-11 rounded-2xl pl-10" type="search" placeholder="Search notes and problems" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search notes" />
      </label>
      {isLoading ? <div className="space-y-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20" />)}</div> : items.length === 0 ? (
        <div className="card"><EmptyState icon={<BookOpen className="size-5" />} title={query ? "Nothing matches" : "No notes yet"} body={query ? "Try another word." : "Notes you write on the website or in the extension show up here."} /></div>
      ) : (
        <ul className="stagger space-y-2">
          {items.map((p) => (
            <li key={p.id}>
              <Link to={`/app/notes/${p.id}`} className="card block p-4 active:scale-[0.99]">
                <div className="flex items-start gap-2">
                  <p className="min-w-0 flex-1 truncate font-semibold">{p.problem.frontendId ? `${p.problem.frontendId}. ` : ""}{p.problem.title}</p>
                  {p.favorite && <Star className="size-4 shrink-0 fill-medium text-medium" />}
                  <DifficultyBadge value={p.problem.difficulty} />
                </div>
                <p className="mt-1 line-clamp-2 text-[13px] text-ink-2">{firstLine(p.note.approach) || firstLine(p.notes) || firstLine(p.note.insights) || "Code only"}</p>
                <p className="mt-1.5 text-[11px] text-muted">{[p.patterns[0] ?? p.problem.tags[0], `updated ${relativeDay(p.updatedAt)}`].filter(Boolean).join(" · ")}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function MobileNote() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { data: p, isLoading } = useProblem(id);
  return (
    <div className="space-y-4">
      <button className="flex items-center gap-1.5 text-[14px] font-medium text-ink-2" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate("/app/notes"))}><ArrowLeft className="size-4" /> Notes</button>
      {isLoading || !p ? <Skeleton className="h-96" /> : (
        <>
          <div>
            <div className="flex items-center gap-2"><DifficultyBadge value={p.problem.difficulty} />{(p.patterns[0] ?? p.problem.tags[0]) && <span className="text-[12px] text-ink-2">{p.patterns[0] ?? p.problem.tags[0]}</span>}</div>
            <h1 className="mt-2 text-[24px] font-bold leading-tight tracking-tight">{p.problem.frontendId ? `${p.problem.frontendId}. ` : ""}{p.problem.title}</h1>
            {p.problem.source === "LEETCODE" && (
              <a href={`https://leetcode.com/problems/${p.problem.slug}/`} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-[13px] font-medium text-primary">Open on LeetCode <ExternalLink className="size-3.5" /></a>
            )}
          </div>
          <article className="card p-5"><NoteView p={p} /></article>
          <p className="text-center text-[12px] text-muted">Edit notes and code on the website.</p>
        </>
      )}
    </div>
  );
}

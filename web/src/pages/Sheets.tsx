import { ArrowLeft, ArrowRight, Layers } from "lucide-react";
import { Link, useParams } from "react-router";
import { LearnProblemRow, ProgressBar } from "../components/LearnBits";
import { EmptyState, Skeleton } from "../components/ui";
import { useSheet, useSheets } from "../hooks/queries";

export function SheetsPage() {
  const { data, isLoading } = useSheets();
  return (
    <>
      <div className="mb-7">
        <h1 className="text-[28px] font-bold tracking-tight">Problem Sheets</h1>
        <p className="mt-1 text-ink-2">Popular interview prep lists, tracked automatically against the problems you've solved.</p>
      </div>
      {isLoading || !data ? (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2"><Skeleton className="h-52" /><Skeleton className="h-52" /></div>
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          {data.map((s) => {
            const pct = Math.round((s.solved / s.total) * 100);
            return (
              <Link key={s.id} to={`/sheets/${s.id}`} className="card flex flex-col p-6 transition-shadow hover:shadow-md">
                <div className="flex items-start justify-between gap-3"><h2 className="text-xl font-bold">{s.name}</h2><span className="rounded-full bg-primary-container px-2.5 py-0.5 text-xs font-medium text-on-primary-container">{pct}%</span></div>
                <p className="mt-1 text-[13px] text-ink-2">{s.description}</p>
                <ProgressBar value={s.solved} total={s.total} className="mt-5" />
                <div className="mt-2 flex justify-between text-[13px] text-ink-2"><span>{s.solved} completed</span><span>{s.total - s.solved} remaining</span></div>
                <div className="mt-3 flex gap-4 text-xs text-ink-2">
                  <span><b className="text-easy">{s.easy.solved}</b>/{s.easy.total} Easy</span>
                  <span><b className="text-medium">{s.medium.solved}</b>/{s.medium.total} Medium</span>
                  <span><b className="text-hard">{s.hard.solved}</b>/{s.hard.total} Hard</span>
                </div>
                <div className="mt-5 flex items-center justify-between border-t border-line pt-4 text-[13px]">
                  <span className="text-ink-2">{s.withNotes} with notes</span>
                  <span className="inline-flex items-center gap-1 font-medium text-primary">{s.solved ? "Continue sheet" : "Start sheet"} <ArrowRight className="size-4" /></span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
      <p className="mt-6 text-xs text-muted">Lists, patterns and videos come from the open-source <a className="underline" href="https://github.com/neetcode-gh/leetcode" target="_blank" rel="noreferrer">neetcode-gh/leetcode</a> repository.</p>
    </>
  );
}

export function SheetDetailPage() {
  const { id = "" } = useParams();
  const { data, isLoading, error } = useSheet(id);
  if (isLoading) return <div className="space-y-4"><Skeleton className="h-24" /><Skeleton className="h-96" /></div>;
  if (error || !data) return <div className="card"><EmptyState icon={<Layers className="size-5" />} title="Sheet not found" body="It may have been renamed." action={<Link to="/sheets" className="btn-primary">All sheets</Link>} /></div>;
  return (
    <>
      <Link to="/sheets" className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-ink-2 hover:text-ink"><ArrowLeft className="size-4" /> All sheets</Link>
      <div className="card mb-6 p-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div><h1 className="text-[28px] font-bold tracking-tight">{data.name}</h1><p className="mt-1 text-ink-2">{data.description}</p></div>
          <p className="font-display text-2xl font-bold text-primary">{data.solved} <span className="text-base font-medium text-ink-2">/ {data.total}</span></p>
        </div>
        <ProgressBar value={data.solved} total={data.total} className="mt-4" />
      </div>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {data.groups.map((g) => (
          <section key={g.pattern} className="card min-w-0 p-5">
            <div className="flex items-center justify-between"><h2 className="font-semibold">{g.pattern}</h2><span className="text-xs text-ink-2">{g.solved}/{g.problems.length}</span></div>
            <ProgressBar value={g.solved} total={g.problems.length} className="mt-2 h-1.5" />
            <div className="mt-2 divide-y divide-line">{g.problems.map((p) => <LearnProblemRow key={p.slug} p={p} dense />)}</div>
          </section>
        ))}
      </div>
    </>
  );
}

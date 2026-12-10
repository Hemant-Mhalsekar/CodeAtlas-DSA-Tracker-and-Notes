import { clsx } from "clsx";
import { CalendarClock, CheckCircle2, History, Play } from "lucide-react";
import { Link } from "react-router";
import { DifficultyBadge, EmptyState, Skeleton } from "../components/ui";
import { MistakeCoach } from "../components/AiCoach";
import { useRevisionQueue } from "../hooks/queries";
import { problemLabel, relativeDay } from "../lib/format";

export function RevisionPage() {
  const { data, isLoading } = useRevisionQueue();
  const upcomingTotal = data?.upcoming.reduce((s, d) => s + d.count, 0) ?? 0;
  const maxDay = Math.max(1, ...(data?.upcoming.map((d) => d.count) ?? [1]));

  return (
    <>
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight">Revision</h1>
          <p className="mt-1 text-ink-2">Recall each problem before looking at your notes. Your rating decides when it comes back.</p>
        </div>
        {data && data.due.length > 0 && <Link to="/revision/session" className="btn-primary"><Play className="size-4" /> Start revision ({data.due.length})</Link>}
      </div>

      {isLoading || !data ? (
        <div className="space-y-4"><Skeleton className="h-28" /><Skeleton className="h-64" /></div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="card min-w-0 lg:col-span-8">
            <div className="flex items-center justify-between border-b border-line px-6 py-4">
              <h2 className="text-lg font-semibold">Due now</h2>
              <span className="rounded-full bg-primary-container px-2.5 py-0.5 text-xs font-medium text-on-primary-container">{data.due.length} due</span>
            </div>
            {data.due.length ? (
              <ul className="stagger divide-y divide-line">
                {data.due.map((d) => (
                  <li key={d.id}>
                    <Link to={`/problems/${d.id}`} className="flex items-center gap-3 px-6 py-3.5 hover:bg-canvas/60">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">{problemLabel(d.problem)}</p>
                        <p className="truncate text-xs text-muted">{[...d.patterns, ...d.problem.tags].slice(0, 3).join(" · ") || "No topics"} · {d.lastReviewedAt ? `last revised ${relativeDay(d.lastReviewedAt)}` : "never revised"}</p>
                      </div>
                      <DifficultyBadge value={d.problem.difficulty} />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState icon={<CheckCircle2 className="size-5" />} title="All caught up" body={upcomingTotal ? `Nothing due right now. ${upcomingTotal} coming up in the next two weeks.` : "Mark a problem as Needs Revision, or press Add to revision on its page, to start your queue."} action={<Link to="/problems" className="btn-secondary">Browse problems</Link>} />
            )}
          </section>

          <div className="space-y-6 lg:col-span-4">
            <MistakeCoach />
            <section className="card p-6">
              <div className="flex items-center gap-3">
                <span className="grid size-10 place-items-center rounded-xl bg-easy-soft text-easy"><History className="size-5" /></span>
                <div><p className="font-display text-2xl font-bold">{data.reviewedToday}</p><p className="text-xs text-ink-2">revised today</p></div>
              </div>
            </section>
            <section className="card p-6">
              <h2 className="flex items-center gap-2 font-semibold"><CalendarClock className="size-4 text-primary" /> Coming up</h2>
              {data.upcoming.length ? (
                <ul className="mt-4 space-y-2">
                  {data.upcoming.map((d) => (
                    <li key={d.day} className="grid grid-cols-[90px_1fr_24px] items-center gap-3 text-[13px]">
                      <span className="text-ink-2">{relativeDay(d.day + "T12:00:00")}</span>
                      <span className="h-2 overflow-hidden rounded-full bg-line"><span className={clsx("block bar-grow h-full rounded-full bg-brand-soft")} style={{ width: `${(d.count / maxDay) * 100}%` }} /></span>
                      <span className="text-right font-medium">{d.count}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-2 text-[13px] text-ink-2">Nothing scheduled for the next two weeks.</p>}
            </section>
          </div>
        </div>
      )}
    </>
  );
}

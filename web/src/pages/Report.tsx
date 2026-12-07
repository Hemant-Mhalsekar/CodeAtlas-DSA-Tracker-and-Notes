import { clsx } from "clsx";
import { BookOpenCheck, CalendarCheck, Check, ChevronLeft, ChevronRight, Copy, Flame, History, NotebookPen, Sparkles, Target, Timer, Trophy } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { Avatar, DifficultyBadge, EmptyState, Skeleton } from "../components/ui";
import { useWeeklyReport } from "../hooks/queries";
import type { WeeklyReport } from "../lib/api";
import { addDays, fmtDay, fmtMinutes, localDay, startOfLocalDayIso, weekStart } from "../lib/dates";
import { CountUp } from "../components/Motion";
import { problemLabel } from "../lib/format";

const DAY = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function Delta({ now, prev, unit = "" }: { now: number; prev: number; unit?: string }) {
  if (!now && !prev) return null;
  const d = now - prev;
  return <span className={clsx("text-xs font-medium", d > 0 ? "text-easy" : d < 0 ? "text-hard" : "text-ink-2")}>{d > 0 ? "+" : ""}{d}{unit} vs last week</span>;
}

function Tile({ icon, label, value, sub }: { icon: ReactNode; label: string; value: ReactNode; sub?: ReactNode }) {
  return (
    <div className="card min-w-0 p-5">
      <div className="flex items-center gap-2 text-[13px] text-ink-2">{icon}{label}</div>
      <p className="mt-2 font-display text-[28px] font-bold leading-none">{value}</p>
      <div className="mt-2 min-h-4">{sub}</div>
    </div>
  );
}

export function summaryText(r: WeeklyReport) {
  const range = `${fmtDay(r.week.start, { month: "short", day: "numeric" })} – ${fmtDay(r.week.end, { month: "short", day: "numeric" })}`;
  return [`My CodeAtlas week (${range})`, ...r.highlights.map((h) => `• ${h}`)].join("\n");
}

export function ReportPage() {
  const today = localDay();
  const [params, setParams] = useSearchParams();
  const start = weekStart(params.get("week") ?? today);
  const { data: r, isLoading, isFetching } = useWeeklyReport(start, startOfLocalDayIso(start), today);
  const [copied, setCopied] = useState(false);
  const go = (s: string) => setParams(s === weekStart(today) ? {} : { week: s });
  const isCurrent = start === weekStart(today);

  const copy = async () => {
    if (!r) return;
    try {
      await navigator.clipboard.writeText(summaryText(r));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard blocked; nothing to do
    }
  };

  return (
    <>
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight">Weekly Report</h1>
          <p className="mt-1 text-ink-2">How your practice went, Monday to Sunday.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-xl border border-line bg-surface">
            <button className="grid size-9 place-items-center text-ink-2 hover:text-ink" onClick={() => go(addDays(start, -7))} aria-label="Previous week"><ChevronLeft className="size-4" /></button>
            <span className="min-w-36 text-center text-[13px] font-semibold">{fmtDay(start, { month: "short", day: "numeric" })} – {fmtDay(addDays(start, 6), { month: "short", day: "numeric" })}</span>
            <button className="grid size-9 place-items-center text-ink-2 hover:text-ink disabled:opacity-30" onClick={() => go(addDays(start, 7))} disabled={isCurrent} aria-label="Next week"><ChevronRight className="size-4" /></button>
          </div>
          {!isCurrent && <button className="btn-ghost h-9 text-[13px]" onClick={() => go(weekStart(today))}>This week</button>}
          <button className="btn-secondary h-9 text-[13px]" onClick={() => void copy()} disabled={!r?.highlights.length}>{copied ? <><Check className="size-4 text-easy" /> Copied</> : <><Copy className="size-4" /> Copy summary</>}</button>
        </div>
      </div>

      {isLoading || !r ? (
        <div className="space-y-6"><Skeleton className="h-36" /><div className="grid grid-cols-2 gap-4 lg:grid-cols-5">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-32" />)}</div><Skeleton className="h-72" /></div>
      ) : (
        <div className={clsx("space-y-6 transition-opacity", isFetching && "opacity-70")}>
          <section className="card border-primary/20 bg-gradient-to-br from-primary-container/60 to-surface p-6">
            <h2 className="flex items-center gap-2 font-semibold"><Sparkles className="size-4 text-primary" /> {r.week.isCurrent ? "This week so far" : "Week in review"}</h2>
            {r.highlights.length ? (
              <ul className="stagger mt-3 grid gap-x-8 gap-y-2 md:grid-cols-2">{r.highlights.map((h) => <li key={h} className="flex gap-2 text-[14px] leading-snug"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary" />{h}</li>)}</ul>
            ) : <p className="mt-2 text-ink-2">A quiet week. Pick a couple of problems in the <Link to="/planner" className="font-medium text-primary hover:underline">Planner</Link> to get going.</p>}
          </section>

          <div className="stagger grid grid-cols-2 gap-4 lg:grid-cols-5">
            <Tile icon={<CalendarCheck className="size-4 text-primary" />} label="Solved" value={<CountUp value={r.solved.total} />} sub={<Delta now={r.solved.total} prev={r.solved.prevTotal} />} />
            <Tile icon={<Flame className="size-4 text-medium" />} label="Active days" value={<>{r.solved.activeDays}<span className="text-base font-medium text-ink-2"> / 7</span></>} sub={r.streak.current !== null && <span className="text-xs text-ink-2">Current streak {r.streak.current} days</span>} />
            <Tile icon={<History className="size-4 text-primary" />} label="Revised" value={<CountUp value={r.revision.total} />} sub={<Delta now={r.revision.total} prev={r.revision.prevTotal} />} />
            <Tile icon={<Timer className="size-4 text-primary" />} label="Focus time" value={fmtMinutes(r.focus.minutes)} sub={<span className="text-xs text-ink-2">{r.focus.sessions} session{r.focus.sessions === 1 ? "" : "s"}</span>} />
            <Tile icon={<Target className="size-4 text-primary" />} label="Plan done" value={r.plan.total ? `${Math.round((r.plan.done / r.plan.total) * 100)}%` : "–"} sub={<span className="text-xs text-ink-2">{r.plan.done} of {r.plan.total} tasks</span>} />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <section className="card min-w-0 p-6 lg:col-span-7">
              <h2 className="text-lg font-semibold">Day by day</h2>
              <p className="text-[13px] text-ink-2">Problems solved, with focus minutes underneath</p>
              <DayBars r={r} today={today} />
            </section>
            <section className="card min-w-0 p-6 lg:col-span-5">
              <h2 className="text-lg font-semibold">What you practised</h2>
              <div className="mt-4 flex h-3 overflow-hidden rounded-full bg-canvas">
                {r.solved.total > 0 && (["easy", "medium", "hard"] as const).map((k) => <div key={k} className={clsx(k === "easy" ? "bg-easy" : k === "medium" ? "bg-medium" : "bg-hard")} style={{ width: `${(r.solved[k] / r.solved.total) * 100}%` }} />)}
              </div>
              <div className="mt-2 flex gap-4 text-xs text-ink-2"><span>Easy {r.solved.easy}</span><span>Medium {r.solved.medium}</span><span>Hard {r.solved.hard}</span></div>
              {r.topics.length ? (
                <ul className="stagger mt-5 space-y-2.5">
                  {r.topics.map((t) => (
                    <li key={t.name} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-[13px]">
                      <span className="truncate font-medium">{t.name}</span><span className="text-ink-2">{t.count}</span>
                      <span className="col-span-2 h-1.5 overflow-hidden rounded-full bg-canvas"><span className="block bar-grow h-full rounded-full bg-primary/70" style={{ width: `${(t.count / r.topics[0].count) * 100}%` }} /></span>
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-5 text-[13px] text-ink-2">Topics show up once you solve something this week.</p>}
              {(r.notesWritten > 0 || r.revision.total > 0) && (
                <div className="mt-5 grid grid-cols-2 gap-3 border-t border-line pt-4 text-[13px]">
                  <p className="flex items-center gap-2"><NotebookPen className="size-4 text-ink-2" /> {r.notesWritten} note{r.notesWritten === 1 ? "" : "s"} updated</p>
                  {r.revision.total > 0 && <p className="flex items-center gap-2"><BookOpenCheck className="size-4 text-ink-2" /> Recall: {r.revision.easy} easy · {r.revision.ok} ok · {r.revision.hard} hard</p>}
                </div>
              )}
            </section>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <section className="card min-w-0 p-6 lg:col-span-7">
              <h2 className="text-lg font-semibold">Problems solved</h2>
              {r.solved.problems.length ? (
                <ul className="mt-3 divide-y divide-line">
                  {r.solved.problems.map((p) => (
                    <li key={p.id} className="flex items-center gap-3 py-2.5">
                      <Link to={`/problems/${p.id}`} className="min-w-0 flex-1 truncate text-[13px] font-medium hover:text-primary">{problemLabel(p)}</Link>
                      <span className="hidden text-xs text-muted sm:inline">{new Date(p.solvedAt).toLocaleDateString("en-US", { weekday: "short" })}</span>
                      <DifficultyBadge value={p.difficulty} />
                    </li>
                  ))}
                </ul>
              ) : <EmptyState icon={<CalendarCheck className="size-5" />} title="Nothing solved this week" body="Solves synced from LeetCode or logged by hand show up here." />}
            </section>
            <div className="min-w-0 space-y-6 lg:col-span-5">
              {r.friends.length > 1 && (
                <section className="card p-6">
                  <h2 className="flex items-center gap-2 font-semibold"><Trophy className="size-4 text-medium" /> Friends this week</h2>
                  <ol className="mt-3 space-y-2">
                    {r.friends.map((f, i) => (
                      <li key={f.username} className={clsx("flex items-center gap-3 rounded-xl px-2 py-1.5 text-[13px]", f.me && "bg-primary-container/50")}>
                        <span className="w-4 text-center text-xs font-semibold text-ink-2">{i + 1}</span>
                        <Avatar name={f.displayName ?? f.username} src={f.avatarUrl} size={26} />
                        <Link to={`/u/${f.username}`} className="min-w-0 flex-1 truncate font-medium hover:text-primary">{f.me ? "You" : f.displayName ?? f.username}</Link>
                        <span className="font-semibold">{f.solved}</span>
                      </li>
                    ))}
                  </ol>
                </section>
              )}
              {r.contests.length > 0 && (
                <section className="card p-6">
                  <h2 className="font-semibold">Contests</h2>
                  <ul className="mt-3 space-y-2 text-[13px]">
                    {r.contests.map((c) => (
                      <li key={c.title} className="flex items-center justify-between gap-3">
                        <span className="truncate font-medium">{c.title}</span>
                        <span className="shrink-0 text-ink-2">{c.solved}/{c.total} · #{c.ranking.toLocaleString()}{c.change !== null && <span className={clsx("ml-1.5 font-semibold", c.change >= 0 ? "text-easy" : "text-hard")}>{c.change >= 0 ? "+" : ""}{c.change}</span>}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {r.goals.length > 0 && (
                <section className="card p-6">
                  <h2 className="font-semibold">Monthly goals</h2>
                  <ul className="mt-3 space-y-3">
                    {r.goals.map((g) => (
                      <li key={g.label} className="text-[13px]">
                        <div className="flex justify-between"><span>{g.label}</span><span className="text-ink-2"><b className="text-ink">{g.current}</b> / {g.target}</span></div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-canvas"><div className={clsx("bar-grow h-full rounded-full", g.status === "behind" ? "bg-medium" : "bg-primary")} style={{ width: `${Math.min(100, (g.current / g.target) * 100)}%` }} /></div>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {r.mistakes.length > 0 && (
                <section className="card p-6">
                  <h2 className="font-semibold">Mistakes this week</h2>
                  <div className="mt-3 flex flex-wrap gap-2">{r.mistakes.map((m) => <Link key={m.tag} to={`/problems?mistake=${encodeURIComponent(m.tag)}`} className="rounded-full bg-hard/10 px-3 py-1 text-xs font-medium text-hard hover:bg-hard/15">{m.tag} · {m.count}</Link>)}</div>
                </section>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function DayBars({ r, today }: { r: WeeklyReport; today: string }) {
  const max = Math.max(1, ...r.solved.byDay);
  return (
    <div className="mt-5 grid grid-cols-7 gap-2">
      {r.solved.byDay.map((n, i) => {
        const date = addDays(r.week.start, i);
        const future = date > today;
        return (
          <div key={i} className="flex min-w-0 flex-col items-center">
            <div className="flex h-52 w-full items-end justify-center">
              <div className="flex w-full max-w-10 flex-col items-center">
                {n > 0 && <span className="mb-1 text-xs font-semibold">{n}</span>}
                <div className={clsx("w-full rounded-t-lg", n ? (date === today ? "bg-brand" : "bg-heat-2") : future ? "bg-transparent" : "bg-canvas")} style={{ height: n ? `${(n / max) * 180}px` : "6px" }} title={`${n} solved`} />
              </div>
            </div>
            <p className={clsx("mt-2 text-xs", date === today ? "font-semibold text-primary" : "text-ink-2")}>{DAY[i]}</p>
            <p className="text-[11px] text-muted">{r.focus.byDay[i] ? fmtMinutes(r.focus.byDay[i]) : future ? "" : "–"}</p>
          </div>
        );
      })}
    </div>
  );
}

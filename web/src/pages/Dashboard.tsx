import { clsx } from "clsx";
import { AlertTriangle, ArrowRight, Brain, Share2, CheckCircle2, Flame, Leaf, Link2, Play, Plus, ShieldAlert, TrendingUp, Zap } from "lucide-react";
import { useState, type ReactNode } from "react";
import { CalendarDays, Check, FileBarChart, Timer } from "lucide-react";
import { Link } from "react-router";
import { DifficultyDonut, HeatLegend, Heatmap, WeeklyChart } from "../components/charts";
import { AddProblemModal } from "../components/AddProblemModal";
import { ShareCard } from "../components/ShareCard";
import { DailyQuestionCard } from "../components/DailyQuestion";
import { DifficultyBadge, EmptyState, Skeleton } from "../components/ui";
import { GoalCard } from "./Planner";
import { useDashboard, useInvalidatePlanning, useMe, usePlan } from "../hooks/queries";
import { api } from "../lib/api";
import { localDay } from "../lib/dates";
import { CountUp, stagger } from "../components/Motion";
import type { Dashboard } from "../lib/api";
import { greeting, problemLabel, relativeDay, timeAgo } from "../lib/format";

function StatCard({ label, value, sub, bar, barClass, icon, iconClass, index = 0 }: {
  label: string; value: number; sub: ReactNode; bar?: number; barClass: string; icon: ReactNode; iconClass: string; index?: number;
}) {
  return (
    <div className="card animate-rise p-5" style={stagger(index, 70)}>
      <div className="flex items-center justify-between">
        <p className="font-medium text-ink-2">{label}</p>
        <span className={clsx("grid size-8 place-items-center rounded-lg", iconClass)}>{icon}</span>
      </div>
      <p className="mt-3 flex items-baseline gap-1.5"><span className="font-display text-[32px] font-bold leading-none tracking-tight"><CountUp value={value} /></span><span className="text-[13px] text-ink-2">problems</span></p>
      <div className="mt-4 flex items-center gap-3">
        {bar === undefined ? <span className="flex-1" /> : <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line"><div className={clsx("bar-grow h-full rounded-full", barClass)} style={{ width: `${Math.min(100, bar)}%` }} /></div>}
        <span className="text-xs text-ink-2">{sub}</span>
      </div>
    </div>
  );
}

function Stats({ d }: { d: Dashboard }) {
  const pct = (n: number) => (d.totals.total ? Math.round((n / d.totals.total) * 100) : 0);
  const delta = d.thisWeek - d.lastWeek;
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard label="Total Solved" value={d.totals.total} barClass="bg-brand" icon={<CheckCircle2 className="size-4" />} iconClass="bg-primary-container text-primary"
        sub={<span className={delta > 0 ? "text-easy" : undefined}>{d.thisWeek} this week{delta !== 0 && ` (${delta > 0 ? "+" : ""}${delta})`}</span>} />
      <StatCard index={1} label="Easy" value={d.totals.easy} bar={pct(d.totals.easy)} barClass="bg-easy" icon={<Leaf className="size-4" />} iconClass="bg-easy-soft text-easy" sub={`${pct(d.totals.easy)}% of total`} />
      <StatCard index={2} label="Medium" value={d.totals.medium} bar={pct(d.totals.medium)} barClass="bg-medium" icon={<TrendingUp className="size-4" />} iconClass="bg-medium-soft text-medium" sub={`${pct(d.totals.medium)}% of total`} />
      <StatCard index={3} label="Hard" value={d.totals.hard} bar={pct(d.totals.hard)} barClass="bg-hard" icon={<Zap className="size-4" />} iconClass="bg-hard-soft text-hard" sub={`${pct(d.totals.hard)}% of total`} />
    </div>
  );
}

function Streak({ d }: { d: Dashboard }) {
  const items = [
    { label: "Current streak", value: d.streaks.current },
    { label: "Longest streak", value: d.streaks.longest },
    { label: "Active days", value: d.streaks.activeDays },
  ];
  return (
    <section className="card p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">Streak & Activity</h2>
          <p className="mt-0.5 text-ink-2">Days with at least one submission over the last 12 months</p>
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Flame className={clsx("size-6", d.streaks.current ? "text-medium" : "text-line-strong")} />
          {items.map((it, i) => (
            <div key={it.label} className={clsx(i > 0 && "border-l border-line pl-5")}>
              <p className="text-xs text-ink-2">{it.label}</p>
              <p className="font-display text-[15px] font-bold">{it.value} {it.label === "Active days" ? "days" : it.value === 1 ? "day" : "days"}</p>
            </div>
          ))}
        </div>
      </div>
      <div className="mt-6"><Heatmap days={d.heatmap} /></div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-2">
        <span>Hover a day to see its count. Days are in UTC, like LeetCode's own calendar.</span>
        <HeatLegend />
      </div>
    </section>
  );
}

function Recent({ d, onAdd }: { d: Dashboard; onAdd: () => void }) {
  return (
    <section className="card p-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Recent Activity</h2>
        <Link to="/problems" className="text-[13px] font-medium text-primary hover:underline">View all</Link>
      </div>
      {d.recent.length ? (
        <ul className="mt-3 divide-y divide-line">
          {d.recent.map((r) => (
            <li key={r.id}><Link to={`/problems/${r.id}`} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-3 hover:bg-canvas/70">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-easy-soft text-easy"><CheckCircle2 className="size-4" /></span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">Solved {problemLabel(r)}</p>
                <p className="truncate text-xs text-muted">{timeAgo(r.solvedAt)}{r.tags.length ? ` · ${r.tags.slice(0, 2).join(" / ")}` : ""}</p>
              </div>
              <DifficultyBadge value={r.difficulty} />
            </Link></li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={<Plus className="size-5" />} title="No problems yet" body="Connect LeetCode or log a problem you've solved to start tracking." action={<button className="btn-primary" onClick={onAdd}><Plus className="size-4" /> Log a problem</button>} />
      )}
    </section>
  );
}

function RevisionCard({ d }: { d: Dashboard }) {
  const { dueCount, due } = d.revision;
  return (
    <section className="card flex flex-col p-6">
      <div className="flex items-start gap-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary-container text-primary"><Brain className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">Due for revision today</h2>
            {dueCount > 0 && <span className="rounded-full bg-primary-container px-2.5 py-0.5 text-xs font-medium text-on-primary-container">{dueCount} due</span>}
          </div>
          <p className="mt-0.5 text-ink-2">Spaced repetition brings problems back right before you'd forget them.</p>
        </div>
      </div>
      {due.length ? (
        <>
          <ul className="mt-5 divide-y divide-line rounded-2xl border border-line">
            {due.map((p) => (
              <li key={p.id}>
                <Link to={`/problems/${p.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-canvas/60">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{problemLabel(p)}</p>
                    <p className="truncate text-xs text-muted">{[...p.patterns, ...p.tags].slice(0, 2).join(" · ") || "No topics"} · {p.lastReviewedAt ? `last revised ${relativeDay(p.lastReviewedAt)}` : "first revision"}</p>
                  </div>
                  <DifficultyBadge value={p.difficulty} />
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-5 flex items-center justify-between gap-3">
            <span className="text-[13px] text-ink-2">About {Math.max(2, dueCount * 3)} min</span>
            <Link to="/revision/session" className="btn-primary"><Play className="size-4" /> Start revision</Link>
          </div>
        </>
      ) : (
        <div className="mt-5 rounded-2xl border border-dashed border-line-strong px-5 py-6 text-center text-ink-2">
          Nothing due. Mark a problem <b className="font-medium text-ink">Needs Revision</b> or press <b className="font-medium text-ink">Add to revision</b> on its page.
        </div>
      )}
    </section>
  );
}

function MistakesCard({ d }: { d: Dashboard }) {
  const max = Math.max(1, ...d.mistakes.map((m) => m.count));
  return (
    <section className="card p-6">
      <h2 className="flex items-center gap-2 text-lg font-semibold"><AlertTriangle className="size-[18px] text-medium" /> Common mistakes</h2>
      <p className="mt-0.5 text-ink-2">From the mistake log on your notes</p>
      {d.mistakes.length ? (
        <ul className="mt-5 space-y-3">
          {d.mistakes.map((m) => (
            <li key={m.tag}>
              <Link to={`/problems?mistake=${encodeURIComponent(m.tag)}`} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 rounded-lg hover:opacity-80">
                <span className="truncate text-[13px] font-medium">{m.tag}</span>
                <span className="text-xs text-ink-2">{m.count}</span>
                <span className="col-span-2 h-1.5 overflow-hidden rounded-full bg-line"><span className="block bar-grow h-full rounded-full bg-hard/70" style={{ width: `${(m.count / max) * 100}%` }} /></span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-5 text-[13px] text-ink-2">Tag what went wrong (off-by-one, TLE, missed edge case…) on a problem's page and your patterns show up here.</p>
      )}
    </section>
  );
}

function LeetCodeBanner() {
  const { data: user } = useMe();
  if (!user) return null;
  if (!user.leetcodeUsername) {
    return (
      <div className="card mb-6 flex flex-wrap items-center gap-4 border-brand-soft bg-primary-container/50 p-5">
        <span className="grid size-10 place-items-center rounded-xl bg-surface text-primary"><Link2 className="size-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">Connect your LeetCode account</p>
          <p className="text-ink-2">Bring in your solved counts, streak calendar and recent problems automatically.</p>
        </div>
        <Link to="/connect" className="btn-primary">Connect <ArrowRight className="size-4" /></Link>
      </div>
    );
  }
  if (!user.leetcodeVerified) {
    return (
      <div className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface px-5 py-3.5">
        <ShieldAlert className="size-5 text-medium" />
        <p className="flex-1 text-ink-2"><span className="font-medium text-ink">{user.leetcodeUsername}</span> isn't verified yet. Verify it to appear on leaderboards later.</p>
        <Link to="/connect" className="text-[13px] font-medium text-primary hover:underline">Verify now</Link>
      </div>
    );
  }
  return null;
}

function TodayPlanCard() {
  const today = localDay();
  const { data, isLoading } = usePlan(today, today);
  const invalidate = useInvalidatePlanning();
  const toggle = async (id: string, done: boolean) => { await api.patch(`/plan/${id}`, { done }); invalidate(); };
  const items = data ?? [];
  const done = items.filter((i) => i.done || i.autoDone).length;
  return (
    <section className="card flex h-full flex-col p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold"><CalendarDays className="size-4 text-primary" /> Today's plan</h2>
          <p className="mt-0.5 text-ink-2">{items.length ? `${done} of ${items.length} done` : "Nothing planned yet"}</p>
        </div>
        <Link to="/planner" className="text-[13px] font-medium text-primary hover:underline">Open planner</Link>
      </div>
      {isLoading ? <Skeleton className="mt-4 h-32" /> : items.length ? (
        <ul className="mt-4 space-y-2">
          {items.slice(0, 5).map((i) => {
            const isDone = i.done || i.autoDone;
            return (
              <li key={i.id} className="flex items-center gap-3 rounded-xl border border-line p-3">
                <button className={clsx("grid size-5 shrink-0 place-items-center rounded border", isDone ? "border-easy bg-easy text-white" : "border-line-strong hover:border-primary")}
                  disabled={i.autoDone && !i.done} onClick={() => toggle(i.id, !i.done)} aria-label={isDone ? "Mark not done" : "Mark done"}>{isDone && <Check className="size-3.5 animate-pop" />}</button>
                <Link to={i.kind === "REVISION" ? "/revision" : i.userProblemId ? `/problems/${i.userProblemId}` : "/planner"} className={clsx("min-w-0 flex-1 truncate text-[13px] font-medium hover:text-primary", isDone && "text-ink-2 line-through")}>{i.title}</Link>
                {i.difficulty && <DifficultyBadge value={i.difficulty} />}
                {i.userProblemId && !isDone && <Link to={`/focus?problem=${i.userProblemId}&label=${encodeURIComponent(i.title)}`} className="text-muted hover:text-primary" aria-label={`Focus on ${i.title}`}><Timer className="size-4" /></Link>}
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="mt-4 flex flex-1 flex-col items-start justify-center rounded-xl border border-dashed border-line p-5">
          <p className="text-[13px] text-ink-2">Pick a few problems for today, or let CodeAtlas suggest some.</p>
          <Link to="/planner" className="btn-secondary mt-3 h-8 text-xs">Plan today</Link>
        </div>
      )}
    </section>
  );
}

export function DashboardPage() {
  const { data: user } = useMe();
  const { data: d, isLoading, error } = useDashboard();
  const [adding, setAdding] = useState(false);
  const [sharing, setSharing] = useState(false);
  const name = user?.displayName || user?.username || "";

  return (
    <>
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight">Dashboard</h1>
          <p className="mt-1 text-ink-2"><span className="font-medium text-ink">{greeting()}, {name}!</span> Here's your DSA progress.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/report" className="btn-secondary"><FileBarChart className="size-4" /> Weekly report</Link>
          {d && user && <button className="btn-secondary" onClick={() => setSharing(true)}><Share2 className="size-4" /> Share progress</button>}
          <button className="btn-secondary" onClick={() => setAdding(true)}><Plus className="size-4" /> Log Problem</button>
        </div>
      </div>

      <LeetCodeBanner />

      {error ? (
        <div className="card p-6 text-hard">Couldn't load your dashboard. Refresh to try again.</div>
      ) : isLoading || !d ? (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[132px]" />)}</div>
          <Skeleton className="h-64" />
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12"><Skeleton className="h-72 lg:col-span-7" /><Skeleton className="h-72 lg:col-span-5" /></div>
        </div>
      ) : (
        <div className="space-y-6">
          <Stats d={d} />
          <div className="animate-rise" style={stagger(3, 70)}><DailyQuestionCard /></div>
          <div className="grid animate-rise grid-cols-1 gap-6 lg:grid-cols-12" style={stagger(4, 70)}>
            <div className="min-w-0 lg:col-span-7"><RevisionCard d={d} /></div>
            <div className="min-w-0 lg:col-span-5"><TodayPlanCard /></div>
          </div>
          <div className="animate-rise" style={stagger(5, 70)}><Streak d={d} /></div>
          <div className="grid animate-rise grid-cols-1 gap-6 lg:grid-cols-12" style={stagger(6, 70)}>
            <section className="card min-w-0 p-6 lg:col-span-7">
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-lg font-semibold">Weekly Activity</h2>
                  <p className="mt-0.5 text-ink-2">Problems solved per day this week</p>
                </div>
                <span className="font-display font-bold text-primary">{d.thisWeek} solved</span>
              </div>
              <div className="mt-4"><WeeklyChart week={d.week} /></div>
            </section>
            <section className="card min-w-0 p-6 lg:col-span-5">
              <h2 className="text-lg font-semibold">Difficulty Distribution</h2>
              <p className="mt-0.5 text-ink-2">Balance across Easy, Medium and Hard</p>
              <div className="mt-6"><DifficultyDonut totals={d.totals} /></div>
            </section>
          </div>
          <div className="grid animate-rise grid-cols-1 gap-6 lg:grid-cols-12" style={stagger(7, 70)}>
            <div className="min-w-0 lg:col-span-7"><Recent d={d} onAdd={() => setAdding(true)} /></div>
            <div className="min-w-0 space-y-6 lg:col-span-5"><GoalCard today={localDay()} compact /><MistakesCard d={d} /></div>
          </div>
        </div>
      )}
      <AddProblemModal open={adding} onClose={() => setAdding(false)} />
      {d && user && <ShareCard open={sharing} onClose={() => setSharing(false)} user={user} dashboard={d} />}
    </>
  );
}

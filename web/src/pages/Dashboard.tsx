import { clsx } from "clsx";
import { ArrowRight, CheckCircle2, Flame, Leaf, Link2, Plus, ShieldAlert, TrendingUp, Trophy, Zap } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router";
import { DifficultyDonut, HeatLegend, Heatmap, WeeklyChart } from "../components/charts";
import { AddProblemModal } from "../components/AddProblemModal";
import { DifficultyBadge, EmptyState, Skeleton } from "../components/ui";
import { useDashboard, useMe } from "../hooks/queries";
import type { Dashboard } from "../lib/api";
import { greeting, problemLabel, timeAgo } from "../lib/format";

function StatCard({ label, value, sub, bar, barClass, icon, iconClass }: {
  label: string; value: number; sub: ReactNode; bar?: number; barClass: string; icon: ReactNode; iconClass: string;
}) {
  return (
    <div className="card p-5">
      <div className="flex items-center justify-between">
        <p className="font-medium text-ink-2">{label}</p>
        <span className={clsx("grid size-8 place-items-center rounded-lg", iconClass)}>{icon}</span>
      </div>
      <p className="mt-3 flex items-baseline gap-1.5"><span className="font-display text-[32px] font-bold leading-none tracking-tight">{value}</span><span className="text-[13px] text-ink-2">problems</span></p>
      <div className="mt-4 flex items-center gap-3">
        {bar === undefined ? <span className="flex-1" /> : <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line"><div className={clsx("h-full rounded-full", barClass)} style={{ width: `${Math.min(100, bar)}%` }} /></div>}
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
      <StatCard label="Easy" value={d.totals.easy} bar={pct(d.totals.easy)} barClass="bg-easy" icon={<Leaf className="size-4" />} iconClass="bg-easy-soft text-easy" sub={`${pct(d.totals.easy)}% of total`} />
      <StatCard label="Medium" value={d.totals.medium} bar={pct(d.totals.medium)} barClass="bg-medium" icon={<TrendingUp className="size-4" />} iconClass="bg-medium-soft text-medium" sub={`${pct(d.totals.medium)}% of total`} />
      <StatCard label="Hard" value={d.totals.hard} bar={pct(d.totals.hard)} barClass="bg-hard" icon={<Zap className="size-4" />} iconClass="bg-hard-soft text-hard" sub={`${pct(d.totals.hard)}% of total`} />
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
            <li key={r.id} className="flex items-center gap-3 py-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-easy-soft text-easy"><CheckCircle2 className="size-4" /></span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">Solved {problemLabel(r)}</p>
                <p className="truncate text-xs text-muted">{timeAgo(r.solvedAt)}{r.tags.length ? ` · ${r.tags.slice(0, 2).join(" / ")}` : ""}</p>
              </div>
              <DifficultyBadge value={r.difficulty} />
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState icon={<Plus className="size-5" />} title="No problems yet" body="Connect LeetCode or log a problem you've solved to start tracking." action={<button className="btn-primary" onClick={onAdd}><Plus className="size-4" /> Log a problem</button>} />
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
        <span className="grid size-10 place-items-center rounded-xl bg-white text-primary"><Link2 className="size-5" /></span>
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
      <div className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-white px-5 py-3.5">
        <ShieldAlert className="size-5 text-medium" />
        <p className="flex-1 text-ink-2"><span className="font-medium text-ink">{user.leetcodeUsername}</span> isn't verified yet. Verify it to appear on leaderboards later.</p>
        <Link to="/connect" className="text-[13px] font-medium text-primary hover:underline">Verify now</Link>
      </div>
    );
  }
  return null;
}

export function DashboardPage() {
  const { data: user } = useMe();
  const { data: d, isLoading, error } = useDashboard();
  const [adding, setAdding] = useState(false);
  const name = user?.displayName || user?.username || "";

  return (
    <>
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight">Dashboard</h1>
          <p className="mt-1 text-ink-2"><span className="font-medium text-ink">{greeting()}, {name}!</span> Here's your DSA progress.</p>
        </div>
        <button className="btn-secondary" onClick={() => setAdding(true)}><Plus className="size-4" /> Log Problem</button>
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
          <Streak d={d} />
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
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
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="min-w-0 lg:col-span-7"><Recent d={d} onAdd={() => setAdding(true)} /></div>
            <section className="card flex min-w-0 flex-col p-6 lg:col-span-5">
              <h2 className="text-lg font-semibold">Coming next</h2>
              <p className="mt-0.5 text-ink-2">On the roadmap for CodeAtlas</p>
              <ul className="mt-4 space-y-3">
                {[
                  ["Notes & voice notes", "Save the approach and trick for every problem"],
                  ["Revision queue", "Spaced repetition before patterns fade"],
                  ["Chrome extension", "Import your full LeetCode history"],
                ].map(([t, b]) => (
                  <li key={t} className="flex gap-3 rounded-xl border border-line p-3">
                    <Trophy className="mt-0.5 size-4 shrink-0 text-brand-soft" />
                    <div><p className="font-medium">{t}</p><p className="text-xs text-ink-2">{b}</p></div>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      )}
      <AddProblemModal open={adding} onClose={() => setAdding(false)} />
    </>
  );
}

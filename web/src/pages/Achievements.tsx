import { clsx } from "clsx";
import { Award, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { AchievementGroups, Medal, TIER_LABEL } from "../components/Achievements";
import { CountUp } from "../components/Motion";
import { EmptyState, Skeleton } from "../components/ui";
import { useAchievements } from "../hooks/queries";
import type { Achievement, AchievementTier } from "../lib/api";
import { formatDate } from "../lib/format";

type Filter = "all" | "earned" | "locked";
const TIERS: AchievementTier[] = ["gold", "silver", "bronze"];

const progressOf = (a: Achievement) => a.progress.current / Math.max(1, a.progress.target);

/** What's left, in words: "3 more problems", "12 more days"… */
function toGo(a: Achievement) {
  const left = Math.max(0, a.progress.target - a.progress.current);
  const unit: Record<string, [string, string]> = {
    Solving: ["problem", "problems"], Consistency: ["day in a row", "days in a row"], "Notes & revision": ["to go", "to go"],
  };
  if (a.id.startsWith("focus")) return `${Math.ceil(left / 60)} more hour${Math.ceil(left / 60) === 1 ? "" : "s"} of focus`;
  if (a.id === "mock-90") return `score ${a.progress.target}+ in a mock`;
  const [one, many] = unit[a.group] ?? ["to go", "to go"];
  return one === "to go" ? `${left} to go` : `${left} more ${left === 1 ? one : many}`;
}

function Ring({ value, total }: { value: number; total: number }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const pct = total ? value / total : 0;
  return (
    <div className="relative grid size-36 shrink-0 place-items-center">
      <svg viewBox="0 0 120 120" className="absolute inset-0 -rotate-90">
        <circle cx="60" cy="60" r={r} fill="none" stroke="var(--color-line)" strokeWidth="10" />
        <circle cx="60" cy="60" r={r} fill="none" stroke="url(#ach-grad)" strokeWidth="10" strokeLinecap="round"
          strokeDasharray={`${pct * c} ${c}`} className="transition-[stroke-dasharray] duration-1000 ease-out" />
        <defs><linearGradient id="ach-grad" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stopColor="#a78bfa" /><stop offset="1" stopColor="#6440d6" /></linearGradient></defs>
      </svg>
      <div className="text-center">
        <p className="font-display text-3xl font-bold"><CountUp value={value} /></p>
        <p className="text-[12px] text-ink-2">of {total} earned</p>
      </div>
    </div>
  );
}

export function AchievementsPage() {
  const { data, isLoading } = useAchievements();
  const [filter, setFilter] = useState<Filter>("all");
  const list = data?.achievements ?? [];

  const { next, recent, tiers, shown } = useMemo(() => {
    const locked = list.filter((a) => !a.earned);
    const earned = list.filter((a) => a.earned);
    return {
      next: locked.filter((a) => a.progress.current > 0).sort((a, b) => progressOf(b) - progressOf(a)).slice(0, 3),
      recent: [...earned].sort((a, b) => (b.earnedAt ?? "").localeCompare(a.earnedAt ?? "")).slice(0, 4),
      tiers: TIERS.map((t) => ({ tier: t, earned: earned.filter((a) => a.tier === t).length, total: list.filter((a) => a.tier === t).length })),
      shown: filter === "earned" ? earned : filter === "locked" ? locked : list,
    };
  }, [list, filter]);

  if (isLoading) return <div className="space-y-6"><Skeleton className="h-48" /><Skeleton className="h-96" /></div>;
  if (!data) return <div className="card"><EmptyState icon={<Award className="size-5" />} title="Couldn't load achievements" body="Refresh to try again." /></div>;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[28px] font-bold tracking-tight">Achievements</h1>
        <p className="mt-1 text-ink-2">Milestones for solving, staying consistent, revising and practising. Earned ones show on your profile.</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <section className="card relative flex flex-wrap items-center gap-6 overflow-hidden p-6 lg:col-span-7">
          <div aria-hidden className="pointer-events-none absolute -right-16 -top-20 size-64 rounded-full bg-brand/10 blur-3xl" />
          <Ring value={data.earned} total={data.total} />
          <div className="relative min-w-0 flex-1 space-y-3">
            {tiers.map((t) => (
              <div key={t.tier} className="flex items-center gap-3">
                <Medal icon="award" tier={t.tier} size={32} locked={!t.earned} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between text-[13px]"><span className="font-medium">{TIER_LABEL(t.tier)}</span><span className="tabular-nums text-ink-2">{t.earned} / {t.total}</span></div>
                  <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line"><div className={clsx("bar-grow h-full rounded-full", { gold: "bg-[#e0a82e]", silver: "bg-[#9aa3b5]", bronze: "bg-[#c7743e]" }[t.tier])} style={{ width: `${t.total ? (t.earned / t.total) * 100 : 0}%` }} /></div>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="card p-6 lg:col-span-5">
          <h2 className="flex items-center gap-2 text-lg font-semibold"><Sparkles className="size-4 text-primary" /> Up next</h2>
          {next.length ? (
            <ul className="stagger mt-4 space-y-4">
              {next.map((a) => (
                <li key={a.id} className="flex items-center gap-3">
                  <Medal icon={a.icon} tier={a.tier} size={40} locked />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2"><p className="truncate font-semibold">{a.name}</p><span className="shrink-0 text-[12px] text-ink-2">{toGo(a)}</span></div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line"><div className="bar-grow h-full rounded-full bg-brand" style={{ width: `${progressOf(a) * 100}%` }} /></div>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-[13px] text-ink-2">{data.earned === data.total ? "You've earned every achievement. Legendary." : "Solve a problem or finish a revision to get things moving."}</p>
          )}
        </section>
      </div>

      {recent.length > 0 && (
        <section className="card p-6">
          <h2 className="text-lg font-semibold">Recently earned</h2>
          <ul className="stagger mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
            {recent.map((a) => (
              <li key={a.id} className="group flex flex-col items-center rounded-2xl bg-canvas/60 p-4 text-center">
                <span className="transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:scale-105"><Medal icon={a.icon} tier={a.tier} size={60} /></span>
                <p className="mt-3 font-semibold leading-tight">{a.name}</p>
                <p className="mt-0.5 text-[11px] text-muted">{TIER_LABEL(a.tier)} · {a.earnedAt ? formatDate(a.earnedAt) : ""}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="card p-6">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">All achievements</h2>
          <div role="tablist" className="inline-grid grid-cols-3 gap-1 rounded-xl bg-canvas p-1">
            {(["all", "earned", "locked"] as const).map((f) => (
              <button key={f} role="tab" aria-selected={filter === f} onClick={() => setFilter(f)}
                className={clsx("h-8 rounded-lg px-4 text-[13px] font-medium", filter === f ? "bg-surface text-ink shadow-sm" : "text-ink-2 hover:text-ink")}>
                {{ all: `All ${list.length}`, earned: `Earned ${data.earned}`, locked: `Locked ${list.length - data.earned}` }[f]}
              </button>
            ))}
          </div>
        </div>
        {shown.length ? <AchievementGroups list={shown} /> : <p className="py-6 text-center text-ink-2">{filter === "earned" ? "Nothing earned yet." : "Nothing left to unlock."}</p>}
      </section>
    </div>
  );
}

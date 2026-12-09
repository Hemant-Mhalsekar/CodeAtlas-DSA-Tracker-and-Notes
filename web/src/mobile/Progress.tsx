import { useMutation, useQueryClient } from "@tanstack/react-query";
import { clsx } from "clsx";
import { Award, ChevronRight, Download, Flame, LogOut, Monitor, Share, Smartphone } from "lucide-react";
import { useMemo } from "react";
import { Link, useNavigate } from "react-router";
import { NotificationSettings } from "../components/NotificationSettings";
import { ThemeSelect } from "../components/ThemeToggle";
import { CountUp } from "../components/Motion";
import { Skeleton } from "../components/ui";
import { keys, useAchievements, useDashboard, useMe } from "../hooks/queries";
import { api } from "../lib/api";
import { clearOfflineData, useInstallPrompt } from "../lib/pwa";
import { MobileHeader } from "./MobileLayout";

const HEAT = ["bg-heat-0", "bg-heat-1", "bg-heat-2", "bg-heat-3", "bg-heat-4"];
const level = (n: number) => (n <= 0 ? 0 : n === 1 ? 1 : n <= 3 ? 2 : n <= 5 ? 3 : 4);

/** The last 16 weeks of activity, Monday-first columns. */
function MiniHeatmap({ days }: { days: { date: string; count: number }[] }) {
  const weeks = useMemo(() => {
    const recent = days.slice(-16 * 7);
    const out: { date: string; count: number }[][] = [];
    for (let i = 0; i < recent.length; i += 7) out.push(recent.slice(i, i + 7));
    return out;
  }, [days]);
  return (
    <div className="flex justify-between gap-[3px]" aria-label="Activity over the last 16 weeks">
      {weeks.map((w, i) => (
        <div key={i} className="flex flex-1 flex-col gap-[3px]">
          {w.map((d) => <span key={d.date} title={`${d.date}: ${d.count}`} className={clsx("aspect-square w-full rounded-[3px]", HEAT[level(d.count)])} />)}
        </div>
      ))}
    </div>
  );
}

function InstallCard() {
  const { installed, canPrompt, ios, install } = useInstallPrompt();
  if (installed) return null;
  return (
    <section className="card p-4">
      <p className="flex items-center gap-2 font-semibold"><Smartphone className="size-4 text-primary" /> Install CodeAtlas</p>
      {canPrompt ? (
        <>
          <p className="mt-1 text-[13px] text-ink-2">Add it to your home screen: opens full screen, works offline, and can send reminders.</p>
          <button className="btn-primary mt-3 w-full" onClick={() => void install()}><Download className="size-4" /> Install app</button>
        </>
      ) : ios ? (
        <p className="mt-1 text-[13px] text-ink-2">In Safari, tap <Share className="inline size-4 align-text-bottom" /> <b>Share</b>, then <b>Add to Home Screen</b>. Notifications work once it's on your home screen.</p>
      ) : (
        <p className="mt-1 text-[13px] text-ink-2">Open your browser's menu and choose <b>Install app</b> or <b>Add to Home screen</b>.</p>
      )}
    </section>
  );
}

export function MobileProgress() {
  const { data: d, isLoading } = useDashboard();
  const { data: me } = useMe();
  const { data: ach } = useAchievements();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const logout = useMutation({
    mutationFn: async () => api.post("/auth/logout"),
    onSettled: () => {
      clearOfflineData();
      qc.setQueryData(keys.me, null);
      qc.clear();
      navigate("/login");
    },
  });
  const next = ach?.achievements.filter((a) => !a.earned && a.progress.current > 0)
    .sort((a, b) => b.progress.current / b.progress.target - a.progress.current / a.progress.target)[0];
  const diffs = d ? ([["Easy", d.totals.easy, "bg-easy"], ["Medium", d.totals.medium, "bg-medium"], ["Hard", d.totals.hard, "bg-hard"]] as const) : [];

  return (
    <div className="space-y-4">
      <MobileHeader title="Progress" subtitle={me ? `@${me.username}` : undefined} />
      {isLoading || !d ? <div className="space-y-3"><Skeleton className="h-32" /><Skeleton className="h-40" /></div> : (
        <>
          <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#2a1d63] to-[#17171d] p-5 text-white">
            <div aria-hidden className="absolute -right-10 -top-10 size-40 rounded-full bg-brand/40 blur-2xl" />
            <p className="flex items-center gap-1.5 text-[13px] text-white/75"><Flame className="size-4 text-[#f0a440]" /> Current streak</p>
            <p className="mt-1 font-display text-5xl font-bold"><CountUp value={d.streaks.current} /><span className="ml-1 text-xl font-semibold text-white/70">days</span></p>
            <p className="mt-1 text-[13px] text-white/70">Best {d.streaks.longest} · {d.streaks.activeDays} active days this year</p>
          </section>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="card p-4"><p className="text-[12px] text-ink-2">Solved</p><p className="font-display text-3xl font-bold"><CountUp value={d.totals.total} /></p></div>
            <div className="card p-4">
              <p className="text-[12px] text-ink-2">This week</p>
              <p className="font-display text-3xl font-bold">{d.thisWeek}</p>
              <p className={clsx("text-[12px]", d.thisWeek >= d.lastWeek ? "text-easy" : "text-ink-2")}>{d.thisWeek >= d.lastWeek ? "▲" : "▼"} {Math.abs(d.thisWeek - d.lastWeek)} vs last week</p>
            </div>
          </div>

          <section className="card space-y-2.5 p-4">
            {diffs.map(([label, n, cls]) => (
              <div key={label}>
                <div className="flex justify-between text-[13px]"><span>{label}</span><span className="tabular-nums text-ink-2">{n}</span></div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-line"><div className={clsx("bar-grow h-full rounded-full", cls)} style={{ width: `${d.totals.total ? (n / d.totals.total) * 100 : 0}%` }} /></div>
              </div>
            ))}
          </section>

          <section className="card p-4">
            <p className="mb-3 text-[13px] font-semibold">Last 16 weeks</p>
            <MiniHeatmap days={d.heatmap} />
          </section>

          {ach && (
            <Link to="/achievements" className="card flex items-center gap-3 p-4 active:scale-[0.99]">
              <span className="grid size-10 place-items-center rounded-xl bg-primary-container text-primary"><Award className="size-5" /></span>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{ach.earned} of {ach.total} achievements</p>
                {next && <p className="truncate text-[12px] text-ink-2">Next: {next.name} ({next.progress.current}/{next.progress.target})</p>}
              </div>
              <ChevronRight className="size-4 text-muted" />
            </Link>
          )}
        </>
      )}

      <InstallCard />
      <section className="card space-y-3 p-4">
        <p className="font-semibold">Appearance</p>
        <ThemeSelect />
      </section>
      <div className="[&_section>h2]:text-base"><NotificationSettings /></div>
      <section className="card divide-y divide-line">
        <a href="/dashboard" className="flex items-center gap-3 p-4"><Monitor className="size-4 text-ink-2" /><span className="flex-1">Open the full website</span><ChevronRight className="size-4 text-muted" /></a>
        <button className="flex w-full items-center gap-3 p-4 text-left text-hard" onClick={() => logout.mutate()} disabled={logout.isPending}><LogOut className="size-4" /> Log out</button>
      </section>
    </div>
  );
}

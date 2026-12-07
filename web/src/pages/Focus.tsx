import { clsx } from "clsx";
import { Bell, Pause, Play, RotateCcw, SkipForward } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { mmss, useFocus, type Mode } from "../components/FocusTimer";
import { useFocusStats, usePlan, useProblems } from "../hooks/queries";
import { fmtMinutes, localDay, startOfLocalDayIso, weekStart } from "../lib/dates";
import { problemLabel } from "../lib/format";

const MODES: { id: Mode; label: string }[] = [
  { id: "focus", label: "Focus" },
  { id: "short", label: "Short break" },
  { id: "long", label: "Long break" },
];

export function FocusPage() {
  const f = useFocus();
  const [params] = useSearchParams();
  const today = localDay();
  const stats = useFocusStats(startOfLocalDayIso(today), startOfLocalDayIso(weekStart(today)));
  const plan = usePlan(today, today);
  const recent = useProblems({ sort: "updated", pageSize: 40 });
  const [notifPerm, setNotifPerm] = useState(typeof Notification !== "undefined" ? Notification.permission : "denied");

  // Arriving from a problem page links the timer to it.
  useEffect(() => {
    const id = params.get("problem");
    const label = params.get("label");
    if (id && label && !f.running) f.setLinked({ userProblemId: id, label });
  }, [params]);

  const options = useMemo(() => {
    const list: { value: string; label: string }[] = [];
    const seen = new Set<string>();
    for (const p of plan.data ?? []) if (p.userProblemId && !seen.has(p.userProblemId)) { seen.add(p.userProblemId); list.push({ value: p.userProblemId, label: `Today: ${p.title}` }); }
    for (const p of recent.data?.items ?? []) if (!seen.has(p.id)) { seen.add(p.id); list.push({ value: p.id, label: problemLabel(p.problem) }); }
    return list;
  }, [plan.data, recent.data]);

  const total = f.durations[f.mode] * 60e3;
  const pct = 1 - f.remainingMs / total;
  const R = 110;
  const C = 2 * Math.PI * R;

  return (
    <>
      <div className="mb-7">
        <h1 className="text-[28px] font-bold tracking-tight">Focus Timer</h1>
        <p className="mt-1 text-ink-2">Pomodoro intervals linked to the problem you're solving. The timer keeps running while you use the rest of CodeAtlas.</p>
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="card min-w-0 p-6 lg:col-span-7">
          <div className="mx-auto flex w-fit rounded-xl bg-canvas p-1" role="tablist" aria-label="Timer mode">
            {MODES.map((m) => (
              <button key={m.id} role="tab" aria-selected={f.mode === m.id} disabled={f.running}
                onClick={() => f.setMode(m.id)}
                className={clsx("h-9 rounded-lg px-4 text-[13px] font-medium disabled:cursor-not-allowed", f.mode === m.id ? "bg-surface text-primary shadow-sm" : "text-ink-2 hover:text-ink")}>
                {m.label} ({f.durations[m.id]}:00)
              </button>
            ))}
          </div>

          <div className="relative mx-auto mt-6 grid size-64 place-items-center">
            {f.running && <span aria-hidden className={clsx("absolute inset-6 animate-breathe rounded-full blur-2xl", f.mode === "focus" ? "bg-brand/25" : "bg-easy/20")} />}
            <svg viewBox="0 0 260 260" className="absolute inset-0 -rotate-90" aria-hidden>
              <circle cx="130" cy="130" r={R} fill="none" stroke="var(--color-line)" strokeWidth="10" />
              <circle cx="130" cy="130" r={R} fill="none" stroke={f.mode === "focus" ? "var(--color-brand)" : "var(--color-easy)"} strokeWidth="10" strokeLinecap="round"
                strokeDasharray={C} strokeDashoffset={C * (1 - pct)} className="transition-[stroke-dashoffset] duration-300" />
            </svg>
            <div className="text-center">
              <p className="font-display text-6xl font-bold tabular-nums tracking-tight" aria-live="off">{mmss(f.remainingMs)}</p>
              <p className="mt-1 text-[13px] text-ink-2">{f.running ? (f.mode === "focus" ? "Deep work in progress" : "On a break") : f.active ? "Paused" : f.mode === "focus" ? "Ready for deep work" : "Time for a break"}</p>
            </div>
          </div>

          <div className="mt-6 flex justify-center gap-2">
            {f.running ? (
              <button className="btn-primary min-w-28" onClick={f.pause}><Pause className="size-4" /> Pause</button>
            ) : (
              <button className="btn-primary min-w-28" onClick={f.start}><Play className="size-4" /> {f.active ? "Resume" : "Start"}</button>
            )}
            <button className="btn-secondary" onClick={f.reset}><RotateCcw className="size-4" /> Reset</button>
            <button className="btn-ghost" onClick={f.skip} title="Skip to the next interval"><SkipForward className="size-4" /> Skip</button>
          </div>

          <div className="mt-6 border-t border-line pt-5">
            <label className="label" htmlFor="linked">Linked problem</label>
            <select id="linked" className="input" disabled={f.running}
              value={f.linked?.userProblemId ?? ""}
              onChange={(e) => {
                const o = options.find((x) => x.value === e.target.value);
                f.setLinked(o ? { userProblemId: o.value, label: o.label.replace(/^Today: /, "") } : null);
              }}>
              <option value="">No problem (general study)</option>
              {f.linked?.userProblemId && !options.some((o) => o.value === f.linked!.userProblemId) && <option value={f.linked.userProblemId}>{f.linked.label}</option>}
              {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            {f.linked?.userProblemId && <Link to={`/problems/${f.linked.userProblemId}`} className="mt-2 inline-block text-[13px] font-medium text-primary hover:underline">Open notes for {f.linked.label}</Link>}
          </div>

          <details className="mt-5 text-[13px]">
            <summary className="cursor-pointer text-ink-2">Timer settings</summary>
            <div className="mt-3 grid grid-cols-3 gap-3">
              {MODES.map((m) => (
                <label key={m.id}><span className="label">{m.label} (min)</span>
                  <input type="number" min={1} max={m.id === "focus" ? 120 : 60} className="input" value={f.durations[m.id]} disabled={f.running}
                    onChange={(e) => f.setDuration(m.id, Math.max(1, Math.min(120, Number(e.target.value) || 1)))} /></label>
              ))}
            </div>
            {notifPerm !== "granted" && typeof Notification !== "undefined" && (
              <button className="btn-secondary mt-3 h-9 text-xs" onClick={async () => setNotifPerm(await Notification.requestPermission())}><Bell className="size-4" /> Notify me when a session ends</button>
            )}
          </details>
        </section>

        <div className="min-w-0 space-y-6 lg:col-span-5">
          <section className="card p-6">
            <h2 className="text-lg font-semibold">Focus time</h2>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-line bg-canvas p-4"><p className="text-xs text-ink-2">Today</p><p className="mt-1 font-display text-2xl font-bold">{fmtMinutes(stats.data?.todayMinutes ?? 0)}</p></div>
              <div className="rounded-2xl border border-line bg-canvas p-4"><p className="text-xs text-ink-2">This week</p><p className="mt-1 font-display text-2xl font-bold text-primary">{fmtMinutes(stats.data?.weekMinutes ?? 0)}</p></div>
            </div>
            <p className="mt-3 text-[13px] text-ink-2">{stats.data?.todaySessions ?? 0} session{stats.data?.todaySessions === 1 ? "" : "s"} today · {stats.data?.weekSessions ?? 0} this week</p>
          </section>
          {Boolean(stats.data?.topProblems.length) && (
            <section className="card p-6">
              <h2 className="font-semibold">Most time this week</h2>
              <ul className="mt-3 space-y-2">
                {stats.data!.topProblems.map((p) => <li key={p.userProblemId} className="flex justify-between gap-3 text-[13px]"><Link to={`/problems/${p.userProblemId}`} className="truncate font-medium hover:text-primary">{p.title}</Link><span className="text-ink-2">{fmtMinutes(p.minutes)}</span></li>)}
              </ul>
            </section>
          )}
          {Boolean(stats.data?.recent.length) && (
            <section className="card p-6">
              <h2 className="font-semibold">Today's sessions</h2>
              <ul className="mt-3 space-y-2 text-[13px]">
                {stats.data!.recent.map((r) => <li key={r.id} className="flex justify-between gap-3"><span className="truncate">{r.label ?? "General study"}</span><span className="shrink-0 text-ink-2">{new Date(r.startedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} · {r.minutes}m</span></li>)}
              </ul>
            </section>
          )}
          <p className="text-xs text-muted">Every 4th break is a long one. Focus blocks are saved when they finish.</p>
        </div>
      </div>
    </>
  );
}

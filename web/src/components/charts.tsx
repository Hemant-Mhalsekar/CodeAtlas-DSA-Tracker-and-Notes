import { clsx } from "clsx";
import { useEffect, useRef } from "react";
import { Bar, BarChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Dashboard } from "../lib/api";

const HEAT = ["bg-heat-0", "bg-heat-1", "bg-heat-2", "bg-heat-3", "bg-heat-4"];
const level = (n: number) => (n <= 0 ? 0 : n === 1 ? 1 : n <= 3 ? 2 : n <= 5 ? 3 : 4);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function Heatmap({ days }: { days: Dashboard["heatmap"] }) {
  // days start on a Monday; chunk into week columns
  const weeks: Dashboard["heatmap"][] = [];
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));
  const monthLabels = weeks.map((w, i) => {
    const m = Number(w[0].date.slice(5, 7)) - 1;
    const prev = i > 0 ? Number(weeks[i - 1][0].date.slice(5, 7)) - 1 : -1;
    return m !== prev && i > 0 ? MONTHS[m] : "";
  });
  const scroller = useRef<HTMLDivElement>(null);
  // Show the most recent weeks first on narrow screens.
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [days.length]);
  const fmt = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

  return (
    <div ref={scroller} className="overflow-x-auto pb-1">
      <div className="inline-flex min-w-full flex-col gap-1.5">
        <div className="flex gap-[5px] pl-9 text-[11px] text-muted">
          {monthLabels.map((m, i) => <span key={i} className="w-[13px] overflow-visible whitespace-nowrap">{m}</span>)}
        </div>
        <div className="flex gap-[5px]">
          <div className="flex w-8 flex-col justify-between py-[1px] text-[11px] text-muted">
            <span>Mon</span><span>Wed</span><span>Fri</span>
          </div>
          {weeks.map((w, i) => (
            <div key={i} className="flex flex-col gap-[5px]">
              {w.map((d) => (
                <span
                  key={d.date}
                  className={clsx("size-[13px] animate-dot rounded-full", HEAT[level(d.count)])}
                  style={{ animationDelay: `${i * 9}ms` }}
                  title={`${d.count} ${d.count === 1 ? "submission" : "submissions"} · ${fmt(d.date)}`}
                />
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function HeatLegend() {
  return (
    <span className="flex items-center gap-1.5 text-[11px] text-muted">
      Less {HEAT.map((c) => <span key={c} className={clsx("size-[11px] rounded-full", c)} />)} More
    </span>
  );
}

const DAY = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function WeeklyChart({ week }: { week: Dashboard["week"] }) {
  const today = new Date().toISOString().slice(0, 10);
  const data = week.map((d, i) => ({ ...d, label: DAY[i], isToday: d.date === today }));
  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={data} margin={{ top: 20, right: 4, left: -24, bottom: 0 }}>
        <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: "var(--color-line)" }} tick={{ fill: "var(--color-ink-2)", fontSize: 12 }} />
        <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: "var(--color-muted)", fontSize: 11 }} />
        <Tooltip
          cursor={{ fill: "var(--color-canvas)" }}
          contentStyle={{ borderRadius: 12, border: "1px solid var(--color-line)", fontSize: 12 }}
          formatter={(v) => [`${v} solved`, ""]}
          labelFormatter={(l) => String(l)}
        />
        <Bar dataKey="count" radius={[8, 8, 0, 0]} maxBarSize={36} label={{ position: "top", fill: "var(--color-ink-2)", fontSize: 11 }}>
          {data.map((d) => <Cell key={d.date} fill={d.isToday ? "var(--color-brand)" : "var(--color-heat-1)"} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export function DifficultyDonut({ totals }: { totals: Dashboard["totals"] }) {
  const rows = [
    { name: "Easy", value: totals.easy, color: "var(--color-easy)" },
    { name: "Medium", value: totals.medium, color: "var(--color-medium)" },
    { name: "Hard", value: totals.hard, color: "var(--color-hard)" },
  ];
  const pct = (n: number) => (totals.total ? Math.round((n / totals.total) * 100) : 0);
  return (
    <div className="flex flex-col items-center gap-6 sm:flex-row sm:justify-center sm:gap-10">
      <div className="relative size-40">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={totals.total ? rows : [{ name: "None", value: 1, color: "var(--color-line)" }]} dataKey="value" innerRadius={52} outerRadius={72} startAngle={90} endAngle={-270} stroke="none" isAnimationActive={false}>
              {(totals.total ? rows : [{ color: "var(--color-line)" }]).map((r, i) => <Cell key={i} fill={r.color} />)}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
          <div><p className="font-display text-2xl font-bold">{totals.total}</p><p className="text-[11px] text-muted">Solved</p></div>
        </div>
      </div>
      <ul className="space-y-3">
        {rows.map((r) => (
          <li key={r.name} className="grid grid-cols-[auto_70px_auto] items-center gap-3">
            <span className="size-2.5 rounded-full" style={{ background: r.color }} />
            <span>{r.name}</span>
            <span className="text-ink-2">{pct(r.value)}% ({r.value})</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

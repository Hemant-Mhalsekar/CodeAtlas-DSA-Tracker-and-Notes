import { clsx } from "clsx";
import { Award, CalendarPlus, Check, ExternalLink, Medal, TrendingDown, TrendingUp, Trophy } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Avatar, EmptyState, Skeleton } from "../components/ui";
import { useContests, useInvalidatePlanning } from "../hooks/queries";
import { api, type Contests } from "../lib/api";
import { CountUp } from "../components/Motion";
import { localDay } from "../lib/dates";

const fmtDate = (sec: number, opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" }) => new Date(sec * 1000).toLocaleDateString("en-US", opts);
const fmtTime = (sec: number) => new Date(sec * 1000).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const fmtDuration = (s: number) => `${Math.floor(s / 3600)}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
function untilText(sec: number, now = Date.now() / 1000) {
  const d = sec - now;
  if (d <= 0) return "Live now";
  const days = Math.floor(d / 86400), hours = Math.floor((d % 86400) / 3600), mins = Math.floor((d % 3600) / 60);
  return days ? `in ${days}d ${hours}h` : hours ? `in ${hours}h ${mins}m` : `in ${mins}m`;
}

export function ContestsPage() {
  const { data, isLoading } = useContests();
  return (
    <>
      <div className="mb-7">
        <h1 className="text-[28px] font-bold tracking-tight">Contests</h1>
        <p className="mt-1 text-ink-2">Your LeetCode contest rating, past results and what's coming up. Updates with every sync.</p>
      </div>
      {isLoading || !data ? <div className="space-y-6"><Skeleton className="h-32" /><Skeleton className="h-80" /></div> : (
        <div className="space-y-6">
          {!data.linked ? (
            <EmptyState icon={<Trophy className="size-5" />} title="Connect LeetCode to see your contests" body="Your rating and results come from your public LeetCode profile." action={<Link to="/connect" className="btn-primary">Connect LeetCode</Link>} />
          ) : data.summary ? <Summary s={data.summary} /> : (
            <section className="card p-6">
              <h2 className="font-semibold">No rated contests yet</h2>
              <p className="mt-1 text-[13px] text-ink-2">Once you take part in a LeetCode contest, your rating, rank and history show up here after the next sync. The next ones are listed below.</p>
            </section>
          )}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="min-w-0 space-y-6 lg:col-span-8">
              {data.history.length > 1 && <RatingChart history={data.history} />}
              {data.history.length > 0 && <History history={data.history} />}
            </div>
            <div className="min-w-0 space-y-6 lg:col-span-4">
              <Upcoming items={data.upcoming} />
              {data.friends.length > 0 && <FriendsBoard friends={data.friends} />}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function Summary({ s }: { s: NonNullable<Contests["summary"]> }) {
  const tiles = [
    { label: "Contest rating", value: <CountUp value={s.rating} />, sub: s.lastChange !== null ? <span className={clsx("inline-flex items-center gap-1 font-medium", s.lastChange >= 0 ? "text-easy" : "text-hard")}>{s.lastChange >= 0 ? <TrendingUp className="size-3.5" /> : <TrendingDown className="size-3.5" />}{s.lastChange >= 0 ? "+" : ""}{s.lastChange} last contest</span> : s.badge ?? "" },
    { label: "Global rank", value: s.globalRanking ? `#${s.globalRanking.toLocaleString()}` : "–", sub: s.topPercentage !== null ? `Top ${s.topPercentage.toFixed(1)}%` : "" },
    { label: "Contests", value: <CountUp value={s.attended} />, sub: s.badge ? <span className="inline-flex items-center gap-1 font-medium text-medium"><Award className="size-3.5" /> {s.badge}</span> : "attended" },
    { label: "Peak rating", value: <CountUp value={s.peak} />, sub: s.bestRank ? `Best rank #${s.bestRank.ranking.toLocaleString()}` : "" },
  ];
  return (
    <div className="stagger grid grid-cols-2 gap-4 lg:grid-cols-4">
      {tiles.map((t) => (
        <div key={t.label} className="card min-w-0 p-5">
          <p className="text-[13px] text-ink-2">{t.label}</p>
          <p className="mt-2 font-display text-[28px] font-bold leading-none">{t.value}</p>
          <p className="mt-2 truncate text-xs text-ink-2">{t.sub}</p>
        </div>
      ))}
    </div>
  );
}

function RatingChart({ history }: { history: Contests["history"] }) {
  const data = history.slice().reverse().map((h) => ({ ...h, label: fmtDate(h.startTime, { month: "short", year: "2-digit" }) }));
  return (
    <section className="card p-6">
      <h2 className="text-lg font-semibold">Rating over time</h2>
      <div className="mt-4 h-64">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
            <CartesianGrid stroke="var(--color-line)" vertical={false} />
            <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "var(--color-ink-2)", fontSize: 11 }} minTickGap={24} />
            <YAxis domain={[(min: number) => Math.floor((min - 30) / 50) * 50, (max: number) => Math.ceil((max + 30) / 50) * 50]} tickLine={false} axisLine={false} tick={{ fill: "var(--color-muted)", fontSize: 11 }} allowDecimals={false} />
            <Tooltip contentStyle={{ borderRadius: 12, border: "1px solid var(--color-line)", fontSize: 12 }}
              labelFormatter={(_, p) => (p?.[0]?.payload as { title?: string })?.title ?? ""} formatter={(v) => [v, "Rating"]} />
            <Line type="monotone" dataKey="rating" stroke="var(--color-brand)" strokeWidth={2.5} dot={{ r: 3, fill: "var(--color-brand)" }} activeDot={{ r: 5 }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}

function History({ history }: { history: Contests["history"] }) {
  const [all, setAll] = useState(false);
  const rows = all ? history : history.slice(0, 10);
  return (
    <section className="card overflow-hidden">
      <h2 className="px-6 pt-6 text-lg font-semibold">Past contests</h2>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[520px] text-[13px]">
          <thead><tr className="border-b border-line text-left text-xs text-ink-2"><th className="px-6 py-2 font-medium">Contest</th><th className="py-2 font-medium">Rank</th><th className="py-2 font-medium">Solved</th><th className="py-2 font-medium">Time</th><th className="px-6 py-2 text-right font-medium">Rating</th></tr></thead>
          <tbody className="stagger">
            {rows.map((h, i) => {
              const prev = history[history.indexOf(h) + 1];
              const change = prev ? h.rating - prev.rating : null;
              return (
                <tr key={h.title + i} className="border-b border-line last:border-0">
                  <td className="px-6 py-3"><p className="font-medium">{h.slug ? <a href={`https://leetcode.com/contest/${h.slug}/`} target="_blank" rel="noreferrer" className="hover:text-primary">{h.title}</a> : h.title}</p><p className="text-xs text-muted">{fmtDate(h.startTime)}</p></td>
                  <td className="py-3">#{h.ranking.toLocaleString()}</td>
                  <td className="py-3"><span className={clsx("font-semibold", h.solved === h.total && "text-easy")}>{h.solved}</span>/{h.total}</td>
                  <td className="py-3 tabular-nums text-ink-2">{h.solved ? fmtDuration(h.finishSeconds) : "–"}</td>
                  <td className="px-6 py-3 text-right"><span className="font-semibold">{h.rating}</span>{change !== null && <span className={clsx("ml-1.5 text-xs font-semibold", change >= 0 ? "text-easy" : "text-hard")}>{change >= 0 ? "+" : ""}{change}</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {history.length > 10 && <button className="w-full border-t border-line py-3 text-[13px] font-medium text-primary hover:bg-canvas" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${history.length}`}</button>}
    </section>
  );
}

function Upcoming({ items }: { items: Contests["upcoming"] }) {
  const invalidate = useInvalidatePlanning();
  const [added, setAdded] = useState<Set<number>>(new Set());
  const add = async (c: Contests["upcoming"][number]) => {
    await api.post("/plan", { date: localDay(new Date(c.startTime * 1000)), kind: "CUSTOM", title: `LeetCode ${c.title} at ${new Date(c.startTime * 1000).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}` });
    invalidate();
    setAdded(new Set(added).add(c.startTime));
  };
  return (
    <section className="card p-6">
      <h2 className="flex items-center gap-2 font-semibold"><Medal className="size-4 text-primary" /> Upcoming</h2>
      <ul className="stagger mt-3 space-y-3">
        {items.map((c) => (
          <li key={c.startTime} className="rounded-xl border border-line p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-[13px] font-semibold">{c.title}</p>
                <p className="text-xs text-ink-2">{fmtTime(c.startTime)} · {Math.round(c.duration / 60)} min</p>
              </div>
              <span className="shrink-0 rounded-full bg-primary-container px-2 py-0.5 text-[11px] font-semibold text-primary">{untilText(c.startTime)}</span>
            </div>
            <div className="mt-2 flex gap-2">
              <button className="btn-secondary h-7 px-2 text-xs" disabled={added.has(c.startTime)} onClick={() => void add(c)}>{added.has(c.startTime) ? <><Check className="size-3.5" /> In planner</> : <><CalendarPlus className="size-3.5" /> Add to planner</>}</button>
              {c.slug && <a href={`https://leetcode.com/contest/${c.slug}/`} target="_blank" rel="noreferrer" className="btn-ghost h-7 px-2 text-xs">Register <ExternalLink className="size-3" /></a>}
            </div>
          </li>
        ))}
      </ul>
      {items.some((c) => c.estimated) && <p className="mt-3 text-[11px] text-muted">Times come from LeetCode's regular schedule, as LeetCode couldn't be reached just now.</p>}
    </section>
  );
}

function FriendsBoard({ friends }: { friends: Contests["friends"] }) {
  return (
    <section className="card p-6">
      <h2 className="flex items-center gap-2 font-semibold"><Trophy className="size-4 text-medium" /> Friends by rating</h2>
      <ol className="stagger mt-3 space-y-2">
        {friends.map((f, i) => (
          <li key={f.id} className={clsx("flex items-center gap-3 rounded-xl px-2 py-1.5 text-[13px]", f.me && "bg-primary-container/50")}>
            <span className="w-4 text-center text-xs font-semibold text-ink-2">{i + 1}</span>
            <Avatar name={f.displayName ?? f.username} src={f.avatarUrl} size={26} />
            <div className="min-w-0 flex-1"><Link to={`/u/${f.username}`} className="block truncate font-medium hover:text-primary">{f.me ? "You" : f.displayName ?? f.username}</Link><p className="text-[11px] text-muted">{f.attended} contests</p></div>
            <span className="font-semibold">{f.rating?.toLocaleString()}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

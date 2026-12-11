import { clsx } from "clsx";
import { ArrowLeft, CalendarClock, CheckCircle2, Circle, ExternalLink, Flag, Loader2, Lock, PlayCircle, Route, Trophy, Users } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Avatar, DifficultyBadge, EmptyState, Skeleton } from "../components/ui";
import { useMe } from "../hooks/queries";
import { api, errorMessage, type Difficulty } from "../lib/api";
import { localDay } from "../lib/dates";

interface TrackState { startedAt: string; deadline: string | null; completedAt: string | null; overdue: boolean }
interface TrackSummary {
  id: string; name: string; group: string; description: string; prereqs: string[];
  total: number; solved: number;
  byDifficulty: { difficulty: Difficulty; total: number; solved: number }[];
  mine: TrackState | null;
}
interface TrackDetail {
  id: string; name: string; group: string; description: string; prereqs: { id: string; name: string }[];
  total: number; solved: number; nextSlug: string | null;
  problems: { slug: string; title: string; difficulty: Difficulty; url: string; video: string | null; premium: boolean; solved: boolean }[];
  mine: TrackState | null;
}
export interface Weekly {
  week: string; startsAt: string; endsAt: string;
  topic: { id: string; name: string; description: string };
  target: number; joined: boolean; myCount: number; participants: number; finishers: number;
  leaderboard: { username: string; displayName: string | null; avatarUrl: string | null; count: number; done: boolean; me: boolean }[];
  suggestions: { slug: string; title: string; difficulty: Difficulty; url: string }[];
  nextTopic: string; lastTopic: string;
}

const today = () => localDay(new Date());
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const daysLeft = (iso: string) => Math.ceil((Date.parse(`${iso}T23:59:59`) - Date.now()) / 86_400_000);

function Bar({ value, total, done }: { value: number; total: number; done?: boolean }) {
  return (
    <div className="h-2 overflow-hidden rounded-full bg-canvas" role="progressbar" aria-valuenow={value} aria-valuemax={total}>
      <div className={clsx("bar-grow h-full rounded-full", done ? "bg-easy" : "bg-primary")} style={{ width: `${pct(value, total)}%` }} />
    </div>
  );
}

// ---- Weekly topic challenge ----

export function useWeekly() {
  return useQuery({ queryKey: ["weekly-challenge"], queryFn: async () => (await api.get<Weekly>("/weekly-challenge")).data, staleTime: 60_000 });
}

/** This week's topic for everyone: join, see your count and the leaderboard. */
export function WeeklyChallengeCard({ compact = false }: { compact?: boolean }) {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const q = useWeekly();
  const join = useMutation({
    mutationFn: async (j: boolean) => (await api.post<Weekly>("/weekly-challenge", { join: j })).data,
    onSuccess: (d) => qc.setQueryData(["weekly-challenge"], d),
  });
  const w = q.data;
  if (!w) return <Skeleton className="h-44" />;
  const ends = new Date(w.endsAt);
  const left = Math.max(0, Math.ceil((ends.getTime() - Date.now()) / 86_400_000));
  const done = w.myCount >= w.target;
  return (
    <section className="card overflow-hidden">
      <div className="bg-gradient-to-br from-primary to-primary/80 p-6 text-white">
        <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-white/75"><CalendarClock className="size-3.5" /> Weekly topic challenge · {left} day{left === 1 ? "" : "s"} left</p>
        <h2 className="mt-2 text-2xl font-bold tracking-tight">{w.topic.name}</h2>
        <p className="mt-1 max-w-xl text-[13px] text-white/85">Solve {w.target} {w.topic.name} problems by Sunday. {w.topic.description}</p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          {w.joined ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1.5 text-[13px] font-semibold">{done ? <><Trophy className="size-4" /> Done! {w.myCount}/{w.target}</> : <>{w.myCount} of {w.target} solved</>}</span>
          ) : (
            <button className="btn h-9 bg-white px-4 text-[13px] font-semibold text-primary hover:bg-white/90" disabled={join.isPending || me?.isDemo} onClick={() => join.mutate(true)}>
              {join.isPending ? <Loader2 className="size-4 animate-spin" /> : <Flag className="size-4" />} Join this week
            </button>
          )}
          <span className="flex items-center gap-1.5 text-[13px] text-white/80"><Users className="size-4" /> {w.participants} joined · {w.finishers} finished</span>
          {w.joined && <button className="ml-auto text-xs text-white/70 hover:text-white" onClick={() => join.mutate(false)}>Leave</button>}
        </div>
        {w.joined && <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/20"><div className="h-full rounded-full bg-white" style={{ width: `${pct(Math.min(w.myCount, w.target), w.target)}%` }} /></div>}
      </div>
      {!compact && (
        <div className="grid gap-6 p-6 md:grid-cols-2">
          <div>
            <h3 className="mb-2 text-[13px] font-semibold">Try these</h3>
            {w.suggestions.length === 0 ? <p className="text-[13px] text-muted">You've solved every NeetCode 150 problem in this topic: any other {w.topic.name} problem counts too.</p> : (
              <ul className="space-y-1.5">
                {w.suggestions.map((p) => (
                  <li key={p.slug}><a href={p.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-[13px] hover:bg-canvas"><DifficultyBadge value={p.difficulty} /><span className="min-w-0 flex-1 truncate">{p.title}</span><ExternalLink className="size-3.5 text-muted" /></a></li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-xs text-muted">Any problem in the topic solved this week counts, once it's synced from LeetCode or logged.</p>
          </div>
          <div>
            <h3 className="mb-2 text-[13px] font-semibold">Leaderboard</h3>
            {w.leaderboard.length === 0 ? <p className="text-[13px] text-muted">Nobody has joined yet. Be the first!</p> : (
              <ol className="space-y-1.5">
                {w.leaderboard.map((r, i) => (
                  <li key={r.username} className={clsx("flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px]", r.me && "bg-primary-container/60")}>
                    <span className="w-5 text-right text-xs text-muted">{i + 1}</span>
                    <Avatar name={r.displayName || r.username} src={r.avatarUrl} size={24} />
                    <Link to={`/u/${r.username}`} className="min-w-0 flex-1 truncate font-medium hover:underline">{r.me ? "You" : r.displayName || `@${r.username}`}</Link>
                    <span className={clsx("font-semibold tabular-nums", r.done && "text-easy")}>{r.count}/{w.target}</span>
                    {r.done && <Trophy className="size-3.5 text-easy" />}
                  </li>
                ))}
              </ol>
            )}
            <p className="mt-3 text-xs text-muted">Last week: {w.lastTopic} · Next week: {w.nextTopic}. People with a private profile only see themselves.</p>
          </div>
        </div>
      )}
      {join.isError && <p className="px-6 pb-4 text-[13px] text-hard">{errorMessage(join.error)}</p>}
    </section>
  );
}

// ---- Tracks ----

/** Topic tracks: each skill-map topic's NeetCode 150 problems, Easy to Hard, plus the weekly challenge. */
export function TracksPage() {
  const q = useQuery({ queryKey: ["tracks"], queryFn: async () => (await api.get<{ tracks: TrackSummary[] }>("/tracks", { params: { today: today() } })).data.tracks });
  const [filter, setFilter] = useState<"all" | "mine" | "done">("all");
  const tracks = q.data;
  const shown = tracks?.filter((t) => (filter === "mine" ? t.mine && !t.mine.completedAt : filter === "done" ? t.solved === t.total : true));
  const groups = [...new Set(tracks?.map((t) => t.group))];
  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight">Topic Tracks</h1>
          <p className="mt-1 text-ink-2">Master one pattern at a time: each track is that topic's NeetCode 150 problems, Easy to Hard.</p>
        </div>
        <div className="flex rounded-xl border border-line bg-surface p-1 text-[13px]">
          {(["all", "mine", "done"] as const).map((f) => (
            <button key={f} onClick={() => setFilter(f)} className={clsx("h-8 rounded-lg px-3 font-medium", filter === f ? "bg-primary-container text-primary" : "text-ink-2 hover:text-ink")}>
              {f === "all" ? "All" : f === "mine" ? "In progress" : "Finished"}
            </button>
          ))}
        </div>
      </div>
      <div className="mb-8"><WeeklyChallengeCard /></div>
      {!shown ? <Skeleton className="h-64" /> : shown.length === 0 ? (
        <EmptyState icon={<Route className="size-5" />} title={filter === "mine" ? "No tracks in progress" : "No finished tracks yet"} body="Open a topic below and press Start track." />
      ) : groups.map((g) => {
        const items = shown.filter((t) => t.group === g);
        if (!items.length) return null;
        return (
          <section key={g} className="mb-8">
            <h2 className="mb-3 text-xs font-medium uppercase tracking-wider text-muted">{g}</h2>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {items.map((t) => {
                const finished = t.solved === t.total;
                return (
                  <Link key={t.id} to={`/tracks/${t.id}`} className="card group flex flex-col p-5 transition-shadow hover:shadow-md">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-semibold group-hover:text-primary">{t.name}</h3>
                      {finished ? <span className="flex items-center gap-1 rounded-full bg-easy-soft px-2 py-0.5 text-[11px] font-medium text-easy"><CheckCircle2 className="size-3" /> Finished</span>
                        : t.mine ? <span className={clsx("rounded-full px-2 py-0.5 text-[11px] font-medium", t.mine.overdue ? "bg-hard-soft text-hard" : "bg-primary-container text-primary")}>{t.mine.overdue ? "Overdue" : t.mine.deadline ? `${daysLeft(t.mine.deadline)}d left` : "Started"}</span> : null}
                    </div>
                    <p className="mt-1 line-clamp-2 flex-1 text-[13px] text-ink-2">{t.description}</p>
                    <div className="mt-4 space-y-1.5">
                      <div className="flex justify-between text-xs text-ink-2"><span>{t.solved} of {t.total} solved</span><span>{pct(t.solved, t.total)}%</span></div>
                      <Bar value={t.solved} total={t.total} done={finished} />
                      <div className="flex gap-3 pt-1 text-[11px] text-muted">{t.byDifficulty.filter((d) => d.total).map((d) => <span key={d.difficulty}>{d.difficulty[0]}{d.difficulty.slice(1).toLowerCase()} {d.solved}/{d.total}</span>)}</div>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        );
      })}
    </>
  );
}

export function TrackPage() {
  const { id = "" } = useParams();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["tracks", id], queryFn: async () => (await api.get<TrackDetail>(`/tracks/${id}`, { params: { today: today() } })).data });
  const [days, setDays] = useState<7 | 14 | 30 | null>(14);
  const start = useMutation({
    mutationFn: async (d: 7 | 14 | 30 | null) => (await api.post<TrackDetail>(`/tracks/${id}`, { days: d, today: today() })).data,
    onSuccess: (d) => {
      qc.setQueryData(["tracks", id], d);
      void qc.invalidateQueries({ queryKey: ["tracks"], exact: true });
    },
  });
  const leave = useMutation({
    mutationFn: () => api.delete(`/tracks/${id}`),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["tracks"] }),
  });
  const t = q.data;
  if (q.isError) return <EmptyState icon={<Route className="size-5" />} title="Track not found" body={<Link to="/tracks" className="text-primary">Back to all tracks</Link>} />;
  if (!t) return <Skeleton className="h-96" />;
  const finished = t.solved === t.total;
  return (
    <>
      <Link to="/tracks" className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-ink-2 hover:text-ink"><ArrowLeft className="size-4" /> All tracks</Link>
      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card p-6 lg:col-span-1 lg:self-start">
          <p className="text-xs font-medium uppercase tracking-wider text-muted">{t.group}</p>
          <h1 className="mt-1 text-[26px] font-bold tracking-tight">{t.name}</h1>
          <p className="mt-2 text-[13px] text-ink-2">{t.description}</p>
          {t.prereqs.length > 0 && <p className="mt-3 text-xs text-ink-2">Builds on: {t.prereqs.map((p, i) => <span key={p.id}>{i > 0 && ", "}<Link to={`/tracks/${p.id}`} className="font-medium text-primary hover:underline">{p.name}</Link></span>)}</p>}
          <div className="mt-5 space-y-1.5">
            <div className="flex justify-between text-[13px]"><span className="font-semibold">{t.solved} of {t.total}</span><span className="text-ink-2">{pct(t.solved, t.total)}%</span></div>
            <Bar value={t.solved} total={t.total} done={finished} />
          </div>
          <div className="mt-5 border-t border-line pt-5">
            {finished ? (
              <p className="flex items-center gap-2 text-[13px] font-medium text-easy"><Trophy className="size-4" /> Track finished{t.mine?.completedAt && ` on ${new Date(t.mine.completedAt).toLocaleDateString()}`}. That earns the Pattern master badge.</p>
            ) : t.mine ? (
              <div className="space-y-3 text-[13px]">
                <p className={clsx("flex items-center gap-2 font-medium", t.mine.overdue ? "text-hard" : "text-primary")}>
                  <CalendarClock className="size-4" /> {t.mine.deadline ? (t.mine.overdue ? `Deadline passed (${t.mine.deadline})` : `Finish by ${new Date(`${t.mine.deadline}T12:00:00`).toLocaleDateString([], { month: "short", day: "numeric" })} · ${daysLeft(t.mine.deadline)} days left`) : "In progress, no deadline"}
                </p>
                {t.nextSlug && <a href={t.problems.find((p) => p.slug === t.nextSlug)!.url} target="_blank" rel="noreferrer" className="btn-primary h-10 w-full">Next: {t.problems.find((p) => p.slug === t.nextSlug)!.title} <ExternalLink className="size-4" /></a>}
                <button className="w-full text-center text-xs text-muted hover:text-hard" disabled={leave.isPending} onClick={() => leave.mutate()}>Stop tracking this</button>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-[13px] font-medium">Set yourself a deadline?</p>
                <div className="flex flex-wrap gap-2">
                  {([7, 14, 30, null] as const).map((d) => (
                    <button key={String(d)} onClick={() => setDays(d)} className={clsx("rounded-full border px-3 py-1 text-xs font-medium", days === d ? "border-primary bg-primary-container text-primary" : "border-line text-ink-2")}>{d ? `${d} days` : "No deadline"}</button>
                  ))}
                </div>
                <button className="btn-primary h-10 w-full" disabled={start.isPending} onClick={() => start.mutate(days)}>{start.isPending ? <Loader2 className="size-4 animate-spin" /> : <Flag className="size-4" />} Start track</button>
                {start.isError && <p className="text-[13px] text-hard">{errorMessage(start.error)}</p>}
              </div>
            )}
          </div>
        </section>
        <section className="card p-2 lg:col-span-2">
          <ol>
            {t.problems.map((p, i) => {
              const prev = t.problems[i - 1];
              return (
                <li key={p.slug}>
                  {(!prev || prev.difficulty !== p.difficulty) && <p className="px-4 pb-1 pt-4 text-xs font-medium uppercase tracking-wider text-muted">{p.difficulty[0]}{p.difficulty.slice(1).toLowerCase()}</p>}
                  <div className={clsx("flex items-center gap-3 rounded-xl px-4 py-2.5", p.slug === t.nextSlug && t.mine && "bg-primary-container/50")}>
                    {p.solved ? <CheckCircle2 className="size-5 shrink-0 text-easy" aria-label="Solved" /> : <Circle className="size-5 shrink-0 text-line-strong" aria-label="Not solved" />}
                    <a href={p.url} target="_blank" rel="noreferrer" className={clsx("min-w-0 flex-1 truncate text-[14px] hover:text-primary", p.solved && "text-ink-2")}>{p.title}</a>
                    {p.premium && <Lock className="size-3.5 text-muted" aria-label="LeetCode Premium" />}
                    <DifficultyBadge value={p.difficulty} />
                    {p.video && <a href={p.video} target="_blank" rel="noreferrer" aria-label={`Video explanation for ${p.title}`} className="text-muted hover:text-hard"><PlayCircle className="size-4" /></a>}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      </div>
    </>
  );
}

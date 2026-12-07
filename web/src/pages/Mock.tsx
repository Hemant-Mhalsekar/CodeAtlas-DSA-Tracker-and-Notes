import { useMutation, useQueryClient } from "@tanstack/react-query";
import { clsx } from "clsx";
import { ArrowLeft, CalendarPlus, Check, CircleDashed, ExternalLink, Flag, Mic, Play, RotateCcw, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Alert, DifficultyBadge, EmptyState, Modal, Skeleton } from "../components/ui";
import { useInvalidatePlanning, useMe, useMock, useMocks, useSkillMap } from "../hooks/queries";
import { api, errorMessage, type Mock, type MockLevel, type MockOutcome, type MockRatings, type MocksResponse } from "../lib/api";
import { CountUp } from "../components/Motion";
import { addDays, localDay } from "../lib/dates";

const LEVEL_LABEL: Record<MockLevel, string> = { EASY_MEDIUM: "Easy → Medium", MEDIUM: "Medium", MEDIUM_HARD: "Medium + Hard", HARD: "Hard" };
const PRESETS: { label: string; body: string; minutes: number; count: number; level: MockLevel }[] = [
  { label: "Phone screen", body: "1 Medium · 45 min", minutes: 45, count: 1, level: "MEDIUM" },
  { label: "Onsite round", body: "2 problems · 60 min", minutes: 60, count: 2, level: "EASY_MEDIUM" },
  { label: "Senior loop", body: "Medium + Hard · 75 min", minutes: 75, count: 2, level: "MEDIUM_HARD" },
  { label: "Hard mode", body: "2 Hard · 90 min", minutes: 90, count: 2, level: "HARD" },
];
const OUTCOMES: { id: Exclude<MockOutcome, "PENDING">; label: string; cls: string }[] = [
  { id: "SOLVED", label: "Solved", cls: "border-easy bg-easy/10 text-easy" },
  { id: "PARTIAL", label: "Partly", cls: "border-medium bg-medium/10 text-medium" },
  { id: "UNSOLVED", label: "Couldn't solve", cls: "border-hard bg-hard/10 text-hard" },
];
const RATINGS: { key: keyof MockRatings; label: string; hint: string }[] = [
  { key: "problemSolving", label: "Problem solving", hint: "Found the approach, handled edge cases" },
  { key: "communication", label: "Communication", hint: "Thought out loud, clarified the question" },
  { key: "code", label: "Code quality", hint: "Clean, correct, readable" },
  { key: "complexity", label: "Complexity analysis", hint: "Stated and justified time and space" },
];
const CHECKLIST = ["Restate the problem and ask clarifying questions", "Walk through an example by hand", "Say the brute force and its complexity", "Find a better approach before coding", "Write the code, talking as you go", "Test with your example and edge cases", "State the final time and space complexity"];

const mmss = (sec: number) => `${Math.floor(Math.abs(sec) / 60)}:${String(Math.abs(sec) % 60).padStart(2, "0")}`;
const fmtDuration = (sec: number) => (sec < 60 ? "under a minute" : sec < 3600 ? `${Math.round(sec / 60)} min` : `${Math.floor(sec / 3600)}h ${Math.round((sec % 3600) / 60)}m`);
const scoreTone = (s: number) => (s >= 75 ? "text-easy" : s >= 50 ? "text-medium" : "text-hard");

export function MockPage() {
  const { data, isLoading } = useMocks();
  if (isLoading || !data) return <div className="space-y-6"><Skeleton className="h-24" /><Skeleton className="h-80" /></div>;
  if (data.active) return <Session m={data.active} />;
  return <Home data={data} />;
}

// ---- Setup + history ----

function Home({ data }: { data: MocksResponse }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: me } = useMe();
  const skills = useSkillMap();
  const [f, setF] = useState({ minutes: 45, count: 1, level: "MEDIUM" as MockLevel, topics: me?.interview?.focus ?? [], includeSolved: false });
  const start = useMutation({
    mutationFn: async () => (await api.post<Mock>("/mocks", f)).data,
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["mocks"] }); window.scrollTo(0, 0); },
  });
  const s = data.stats;
  return (
    <>
      <div className="mb-7">
        <h1 className="text-[28px] font-bold tracking-tight">Mock Interview</h1>
        <p className="mt-1 text-ink-2">A timed round with problems picked for you. Solve them on LeetCode, mark how it went, then review yourself honestly.</p>
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="card min-w-0 p-6 lg:col-span-7">
          <h2 className="text-lg font-semibold">Set up a round</h2>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {PRESETS.map((p) => {
              const on = f.minutes === p.minutes && f.count === p.count && f.level === p.level;
              return (
                <button key={p.label} onClick={() => setF({ ...f, minutes: p.minutes, count: p.count, level: p.level })} aria-pressed={on}
                  className={clsx("rounded-xl border p-3 text-left", on ? "border-primary bg-primary-container/50" : "border-line hover:border-primary/50")}>
                  <p className="text-[13px] font-semibold">{p.label}</p><p className="text-xs text-ink-2">{p.body}</p>
                </button>
              );
            })}
          </div>
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <label><span className="label">Difficulty</span>
              <select className="input" value={f.level} onChange={(e) => setF({ ...f, level: e.target.value as MockLevel })}>{(Object.keys(LEVEL_LABEL) as MockLevel[]).map((l) => <option key={l} value={l}>{LEVEL_LABEL[l]}</option>)}</select></label>
            <label><span className="label">Problems</span>
              <select className="input" value={f.count} onChange={(e) => setF({ ...f, count: Number(e.target.value) })}>{[1, 2, 3].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
            <label><span className="label">Time</span>
              <select className="input" value={f.minutes} onChange={(e) => setF({ ...f, minutes: Number(e.target.value) })}>{[30, 45, 60, 75, 90, 120].map((n) => <option key={n} value={n}>{n} min</option>)}</select></label>
          </div>
          <div className="mt-5">
            <p className="label">Topics <span className="font-normal text-ink-2">(optional, up to 6{me?.interview?.focus.length ? "; your interview focus is preselected" : ""})</span></p>
            <div className="flex flex-wrap gap-1.5">
              {skills.data?.topics.map((t) => {
                const on = f.topics.includes(t.id);
                return <button key={t.id} aria-pressed={on} onClick={() => setF({ ...f, topics: on ? f.topics.filter((x) => x !== t.id) : f.topics.length < 6 ? [...f.topics, t.id] : f.topics })}
                  className={clsx("rounded-full border px-2.5 py-1 text-xs font-medium", on ? "border-primary bg-primary-container text-primary" : "border-line text-ink-2 hover:border-primary")}>{t.name}</button>;
              })}
            </div>
          </div>
          <label className="mt-4 flex items-center gap-2 text-[13px]"><input type="checkbox" checked={f.includeSolved} onChange={(e) => setF({ ...f, includeSolved: e.target.checked })} /> Include problems I've already solved</label>
          {start.isError && <div className="mt-4"><Alert>{errorMessage(start.error)}</Alert></div>}
          <button className="btn-primary mt-5 w-full sm:w-auto" disabled={start.isPending} onClick={() => start.mutate()}><Play className="size-4" /> Start the clock</button>
          <p className="mt-2 text-xs text-ink-2">The timer starts right away. Problems open on LeetCode in a new tab.</p>
        </section>

        <div className="min-w-0 space-y-6 lg:col-span-5">
          <section className="card p-6">
            <h2 className="text-lg font-semibold">Your mocks</h2>
            {s.count ? (
              <>
                <div className="mt-4 grid grid-cols-3 gap-3 text-center">
                  <div className="rounded-2xl bg-canvas p-3"><p className="font-display text-2xl font-bold"><CountUp value={s.count} /></p><p className="text-xs text-ink-2">done</p></div>
                  <div className="rounded-2xl bg-canvas p-3"><p className={clsx("font-display text-2xl font-bold", scoreTone(s.avgScore ?? 0))}><CountUp value={s.avgScore ?? 0} /></p><p className="text-xs text-ink-2">avg score</p></div>
                  <div className="rounded-2xl bg-canvas p-3"><p className="font-display text-2xl font-bold text-primary"><CountUp value={s.bestScore ?? 0} /></p><p className="text-xs text-ink-2">best</p></div>
                </div>
                {s.trend.length > 1 && (
                  <div className="mt-4 h-40">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={s.trend.map((t) => ({ ...t, label: new Date(t.date).toLocaleDateString("en-US", { month: "short", day: "numeric" }) }))} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                        <CartesianGrid stroke="var(--color-line)" vertical={false} />
                        <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "var(--color-ink-2)", fontSize: 11 }} minTickGap={20} />
                        <YAxis domain={[0, 100]} ticks={[0, 50, 100]} tickLine={false} axisLine={false} tick={{ fill: "var(--color-muted)", fontSize: 11 }} />
                        <Tooltip contentStyle={{ borderRadius: 12, border: "1px solid var(--color-line)", fontSize: 12 }} formatter={(v) => [v, "Score"]} />
                        <Line type="monotone" dataKey="score" stroke="var(--color-brand)" strokeWidth={2.5} dot={{ r: 3, fill: "var(--color-brand)" }} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}
                <ul className="stagger mt-4 space-y-2 text-[13px]">
                  {s.byDifficulty.filter((d) => d.attempted).map((d) => (
                    <li key={d.difficulty} className="flex items-center gap-3">
                      <span className="w-16"><DifficultyBadge value={d.difficulty} /></span>
                      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-canvas"><span className="block bar-grow h-full rounded-full bg-primary" style={{ width: `${(d.solved / d.attempted) * 100}%` }} /></span>
                      <span className="w-28 text-right text-ink-2">{d.solved}/{d.attempted} solved{d.avgSolveSec ? ` · ${Math.round(d.avgSolveSec / 60)}m` : ""}</span>
                    </li>
                  ))}
                </ul>
                {s.weakTopics.length > 0 && <p className="mt-4 text-[13px] text-ink-2">Most missed: {s.weakTopics.slice(0, 3).map((t) => <b key={t.topic} className="mr-1 font-medium text-ink">{t.topic} ({t.missed})</b>)}</p>}
              </>
            ) : <p className="mt-3 text-[13px] text-ink-2">No mocks yet. Your scores, solve rate by difficulty and weakest topics will show up here.</p>}
          </section>
        </div>
      </div>

      {data.history.length > 0 && (
        <section className="card mt-6 divide-y divide-line">
          <h2 className="px-6 py-4 text-lg font-semibold">History</h2>
          {data.history.map((m) => (
            <button key={m.id} onClick={() => navigate(`/mock/${m.id}`)} className="flex w-full flex-wrap items-center gap-3 px-6 py-3.5 text-left hover:bg-canvas">
              <span className={clsx("w-10 font-display text-xl font-bold", scoreTone(m.score ?? 0))}>{m.score}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium">{m.problems.map((p) => p.title).join(" · ")}</span>
                <span className="block text-xs text-ink-2">{new Date(m.startedAt).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })} · {LEVEL_LABEL[m.level]} · {m.usedSec ? fmtDuration(m.usedSec) : `${m.minutes} min`}</span>
              </span>
              <span className="flex gap-1">{m.problems.map((p, i) => <OutcomeDot key={i} o={p.outcome} />)}</span>
            </button>
          ))}
        </section>
      )}
    </>
  );
}

function OutcomeDot({ o }: { o: MockOutcome }) {
  return <span title={o.toLowerCase()} className={clsx("grid size-5 place-items-center rounded-full", o === "SOLVED" ? "bg-easy text-white" : o === "PARTIAL" ? "bg-medium text-white" : o === "UNSOLVED" ? "bg-hard text-white" : "bg-canvas text-muted")}>
    {o === "SOLVED" ? <Check className="size-3" /> : o === "UNSOLVED" ? <X className="size-3" /> : <CircleDashed className="size-3" />}
  </span>;
}

// ---- Live session ----

function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
}

function Session({ m }: { m: Mock }) {
  const qc = useQueryClient();
  const now = useNow();
  const [reviewing, setReviewing] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [checked, setChecked] = useState<number[]>([]);
  const left = Math.round((Date.parse(m.endsAt) - now) / 1000);
  const over = left < 0;
  useEffect(() => {
    const prev = document.title;
    document.title = `${over ? "+" : ""}${mmss(left)} · Mock interview`;
    return () => { document.title = prev; };
  }, [left, over]);
  const update = useMutation({
    mutationFn: async (a: { i: number; outcome?: MockOutcome; notes?: string }) => (await api.patch<Mock>(`/mocks/${m.id}/problems/${a.i}`, { outcome: a.outcome, notes: a.notes })).data,
    onSuccess: (data) => qc.setQueryData(["mocks"], (old: MocksResponse | undefined) => (old ? { ...old, active: data } : old)),
  });
  const remove = useMutation({ mutationFn: () => api.delete(`/mocks/${m.id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ["mocks"] }) });
  const allMarked = m.problems.every((p) => p.outcome !== "PENDING");

  return (
    <>
      <div className="sticky top-16 z-10 -mx-4 mb-6 border-b border-line bg-canvas/95 px-4 py-4 backdrop-blur sm:-mx-7 sm:px-7">
        <div className="flex flex-wrap items-center gap-4">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-primary"><Mic className="size-3.5" /> Mock interview in progress</p>
            <p className="text-[13px] text-ink-2">{LEVEL_LABEL[m.level]} · {m.problems.length} problem{m.problems.length > 1 ? "s" : ""} · {m.minutes} min{m.topicNames.length ? ` · ${m.topicNames.join(", ")}` : ""}</p>
          </div>
          <p className={clsx("ml-auto font-display text-4xl font-bold tabular-nums", over ? "text-hard" : left < 300 ? "text-medium" : "text-ink")} aria-live="off">{over ? "+" : ""}{mmss(left)}</p>
          <button className={clsx("h-10", allMarked || over ? "btn-primary" : "btn-secondary")} onClick={() => setReviewing(true)}><Flag className="size-4" /> End interview</button>
        </div>
        {over && <p className="mt-2 text-[13px] font-medium text-hard">Time's up. Wrap up, mark how each problem went, then end the interview.</p>}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="min-w-0 space-y-6 lg:col-span-8">
          {m.problems.map((p, i) => (
            <section key={p.slug} className="card p-6">
              <div className="flex flex-wrap items-start gap-3">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary-container text-[13px] font-bold text-primary">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <h2 className="text-lg font-semibold leading-snug">{p.title}</h2>
                  <div className="mt-1 flex items-center gap-2"><DifficultyBadge value={p.difficulty} /><span className="text-xs text-ink-2">{p.topic}</span></div>
                </div>
                <a href={p.url} target="_blank" rel="noreferrer" className="btn-secondary h-9 px-3 text-[13px]">Open on LeetCode <ExternalLink className="size-3.5" /></a>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-2" role="radiogroup" aria-label={`How did ${p.title} go?`}>
                {OUTCOMES.map((o) => (
                  <button key={o.id} role="radio" aria-checked={p.outcome === o.id} disabled={update.isPending}
                    onClick={() => update.mutate({ i, outcome: p.outcome === o.id ? "PENDING" : o.id })}
                    className={clsx("h-8 rounded-lg border px-3 text-xs font-semibold", p.outcome === o.id ? o.cls : "border-line text-ink-2 hover:border-ink-2")}>{o.label}</button>
                ))}
                {p.doneAtSec !== null && <span className="text-xs text-ink-2">marked at {mmss(p.doneAtSec)}</span>}
              </div>
              <ScratchNotes value={p.notes} onSave={(notes) => update.mutate({ i, notes })} />
            </section>
          ))}
        </div>
        <aside className="min-w-0 space-y-6 lg:col-span-4">
          <section className="card p-5">
            <h2 className="font-semibold">Interview checklist</h2>
            <ul className="mt-3 space-y-2">
              {CHECKLIST.map((c, i) => (
                <li key={c}><label className="flex cursor-pointer gap-2.5 text-[13px]"><input type="checkbox" className="mt-0.5" checked={checked.includes(i)} onChange={() => setChecked(checked.includes(i) ? checked.filter((x) => x !== i) : [...checked, i])} /><span className={clsx(checked.includes(i) && "text-ink-2 line-through")}>{c}</span></label></li>
              ))}
            </ul>
          </section>
          <p className="text-xs text-ink-2">Tip: explain your thinking out loud as if an interviewer were listening, even when practising alone.</p>
          <button className="btn-ghost h-8 text-xs text-ink-2 hover:text-hard" onClick={() => setDiscard(true)}><Trash2 className="size-3.5" /> Discard this mock</button>
        </aside>
      </div>
      <ReviewModal open={reviewing} onClose={() => setReviewing(false)} m={m} />
      <Modal open={discard} onClose={() => setDiscard(false)} title="Discard this mock?" footer={<><button className="btn-ghost" onClick={() => setDiscard(false)}>Keep going</button><button className="btn-primary bg-hard hover:bg-hard/90" onClick={() => remove.mutate()}>Discard</button></>}>
        <p className="text-[13px] text-ink-2">It won't be scored or saved to your history.</p>
      </Modal>
    </>
  );
}

function ScratchNotes({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [text, setText] = useState(value);
  const saved = useRef(value);
  useEffect(() => {
    if (text === saved.current) return;
    const t = setTimeout(() => { saved.current = text; onSave(text); }, 1200);
    return () => clearTimeout(t);
  }, [text, onSave]);
  return (
    <textarea className="input mt-4 min-h-24 font-mono text-[13px]" placeholder="Scratchpad: clarifying questions, approach, complexity…" value={text}
      onChange={(e) => setText(e.target.value)} onBlur={() => { if (text !== saved.current) { saved.current = text; onSave(text); } }} aria-label="Scratch notes" />
  );
}

function ReviewModal({ open, onClose, m }: { open: boolean; onClose: () => void; m: Mock }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [r, setR] = useState<Partial<MockRatings>>({});
  const [reflection, setReflection] = useState("");
  const finish = useMutation({
    mutationFn: async () => (await api.post<Mock>(`/mocks/${m.id}/finish`, { ratings: r, reflection })).data,
    onSuccess: (data) => { qc.invalidateQueries({ queryKey: ["mocks"] }); qc.setQueryData(["mock", data.id], data); navigate(`/mock/${data.id}`); },
  });
  const pending = m.problems.filter((p) => p.outcome === "PENDING").length;
  const complete = RATINGS.every((x) => r[x.key]);
  return (
    <Modal open={open} onClose={onClose} title="How did it go?"
      footer={<><button className="btn-ghost" onClick={onClose}>Back to the interview</button><button className="btn-primary" disabled={!complete || finish.isPending} onClick={() => finish.mutate()}>Finish and score</button></>}>
      <div className="space-y-4">
        {pending > 0 && <Alert tone="info">{pending} problem{pending > 1 ? "s aren't" : " isn't"} marked yet and will count as not solved.</Alert>}
        {RATINGS.map((x) => (
          <div key={x.key}>
            <div className="flex items-baseline justify-between gap-2"><p className="text-[13px] font-semibold">{x.label}</p><p className="text-xs text-ink-2">{x.hint}</p></div>
            <div className="mt-1.5 grid grid-cols-5 gap-1.5" role="radiogroup" aria-label={x.label}>
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} role="radio" aria-checked={r[x.key] === n} onClick={() => setR({ ...r, [x.key]: n })}
                  className={clsx("h-9 rounded-lg border text-[13px] font-semibold", r[x.key] === n ? "border-primary bg-primary text-white" : "border-line text-ink-2 hover:border-primary")}>{n}</button>
              ))}
            </div>
          </div>
        ))}
        <label className="block"><span className="label">What would you do differently? (optional)</span>
          <textarea className="input min-h-20" maxLength={5000} value={reflection} onChange={(e) => setReflection(e.target.value)} placeholder="I jumped into code before confirming the constraints…" /></label>
        {finish.isError && <Alert>{errorMessage(finish.error)}</Alert>}
      </div>
    </Modal>
  );
}

// ---- Result ----

export function MockResultPage() {
  const { id = "" } = useParams();
  const { data: m, isLoading, error } = useMock(id);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const invalidatePlan = useInvalidatePlanning();
  const [planned, setPlanned] = useState(false);
  // Start the score ring empty, then fill it on the next frame so it animates.
  const [ringReady, setRingReady] = useState(false);
  useEffect(() => {
    if (!m) return;
    const raf = requestAnimationFrame(() => setRingReady(true));
    return () => cancelAnimationFrame(raf);
  }, [m]);
  const missed = m?.problems.filter((p) => p.outcome !== "SOLVED") ?? [];
  const plan = useMutation({
    mutationFn: async () => { for (const p of missed) await api.post("/plan", { date: addDays(localDay(), 1), kind: "PROBLEM", problemSlug: p.slug }); },
    onSuccess: () => { invalidatePlan(); setPlanned(true); },
  });
  const remove = useMutation({ mutationFn: () => api.delete(`/mocks/${id}`), onSuccess: () => { qc.invalidateQueries({ queryKey: ["mocks"] }); navigate("/mock"); } });
  if (isLoading) return <Skeleton className="h-96" />;
  if (error || !m) return <EmptyState icon={<Flag className="size-5" />} title="Mock interview not found" body="It may have been deleted." action={<Link to="/mock" className="btn-primary">Back to mock interviews</Link>} />;
  if (m.status === "ACTIVE") return <EmptyState icon={<Play className="size-5" />} title="This mock is still running" body="Head back to finish it." action={<Link to="/mock" className="btn-primary">Continue</Link>} />;
  const score = m.score ?? 0;
  const shownScore = ringReady ? score : 0;
  return (
    <>
      <Link to="/mock" className="mb-5 inline-flex items-center gap-1.5 text-[13px] text-ink-2 hover:text-ink"><ArrowLeft className="size-4" /> Mock interviews</Link>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="card flex flex-col items-center p-6 text-center lg:col-span-4">
          <p className="text-[13px] text-ink-2">{new Date(m.startedAt).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })}</p>
          <div className="relative mt-4 grid size-40 place-items-center">
            <svg viewBox="0 0 120 120" className="absolute inset-0 -rotate-90" aria-hidden><circle cx="60" cy="60" r="52" fill="none" stroke="var(--color-line)" strokeWidth="10" /><circle cx="60" cy="60" r="52" fill="none" stroke={score >= 75 ? "var(--color-easy)" : score >= 50 ? "var(--color-medium)" : "var(--color-hard)"} strokeWidth="10" strokeLinecap="round" strokeDasharray={2 * Math.PI * 52} strokeDashoffset={2 * Math.PI * 52 * (1 - shownScore / 100)} className="transition-[stroke-dashoffset] duration-[1200ms] ease-[cubic-bezier(0.22,1,0.36,1)]" /></svg>
            <div><p className={clsx("font-display text-5xl font-bold", scoreTone(score))}><CountUp value={score} duration={1200} /></p><p className="text-xs text-ink-2">out of 100</p></div>
          </div>
          <p className="mt-4 text-[13px] text-ink-2">{LEVEL_LABEL[m.level]} · {m.problems.length} problem{m.problems.length > 1 ? "s" : ""} · {m.usedSec ? fmtDuration(m.usedSec) : "–"} of {m.minutes} min</p>
          <p className="mt-1 text-xs text-muted">60% from what you solved, 40% from your self-review</p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Link to="/mock" className="btn-primary"><RotateCcw className="size-4" /> Another round</Link>
            <button className="btn-ghost text-ink-2 hover:text-hard" onClick={() => remove.mutate()}><Trash2 className="size-4" /> Delete</button>
          </div>
        </section>
        <div className="min-w-0 space-y-6 lg:col-span-8">
          <section className="card p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">Problems</h2>
              {missed.length > 0 && <button className="btn-secondary h-8 text-xs" disabled={planned || plan.isPending} onClick={() => plan.mutate()}>{planned ? <><Check className="size-3.5" /> Planned for tomorrow</> : <><CalendarPlus className="size-3.5" /> Plan {missed.length === 1 ? "the missed one" : `the ${missed.length} missed`} for tomorrow</>}</button>}
            </div>
            <ul className="mt-3 divide-y divide-line">
              {m.problems.map((p) => (
                <li key={p.slug} className="py-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <OutcomeDot o={p.outcome} />
                    <a href={p.url} target="_blank" rel="noreferrer" className="min-w-0 flex-1 truncate text-[13px] font-medium hover:text-primary">{p.title}</a>
                    <span className="text-xs text-ink-2">{p.topic}</span>
                    <DifficultyBadge value={p.difficulty} />
                    <span className="w-24 text-right text-xs text-ink-2">{p.outcome === "SOLVED" ? "Solved" : p.outcome === "PARTIAL" ? "Partly" : "Not solved"}{p.doneAtSec !== null ? ` · ${mmss(p.doneAtSec)}` : ""}</span>
                  </div>
                  {p.notes && <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap rounded-xl bg-canvas p-3 font-mono text-xs text-ink-2">{p.notes}</pre>}
                </li>
              ))}
            </ul>
          </section>
          {m.ratings && (
            <section className="card p-6">
              <h2 className="text-lg font-semibold">Self-review</h2>
              <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                {RATINGS.map((x) => (
                  <li key={x.key}>
                    <div className="flex justify-between text-[13px]"><span className="font-medium">{x.label}</span><span className="text-ink-2">{m.ratings![x.key]}/5</span></div>
                    <div className="mt-1.5 flex gap-1">{[1, 2, 3, 4, 5].map((n) => <span key={n} className={clsx("h-2 flex-1 rounded-full", n <= m.ratings![x.key] ? "bg-primary" : "bg-canvas")} />)}</div>
                  </li>
                ))}
              </ul>
              {m.reflection && <blockquote className="mt-5 border-l-2 border-primary/40 pl-4 text-[13px] italic text-ink-2">{m.reflection}</blockquote>}
            </section>
          )}
        </div>
      </div>
    </>
  );
}

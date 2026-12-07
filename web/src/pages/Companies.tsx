import { useMutation } from "@tanstack/react-query";
import { clsx } from "clsx";
import { ArrowLeft, Building2, CalendarCheck, CalendarPlus, Check, ExternalLink, Search, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router";
import { useCompanies, useCompany, useInvalidatePlanning } from "../hooks/queries";
import { api, errorMessage, type CompanySource, type Difficulty } from "../lib/api";
import { localDay } from "../lib/dates";
import { DifficultyBadge, EmptyState, Skeleton, Spinner } from "../components/ui";

const shortDay = (d: string) => new Date(d + "T00:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" });
const monogramHue = (name: string) => [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

function Monogram({ name, size = 40 }: { name: string; size?: number }) {
  const hue = monogramHue(name);
  return (
    <span className="grid shrink-0 place-items-center rounded-xl font-display font-bold text-white" style={{ width: size, height: size, fontSize: size * 0.42, background: `linear-gradient(135deg, hsl(${hue} 65% 58%), hsl(${(hue + 40) % 360} 60% 45%))` }}>
      {name.replace(/[^A-Za-z0-9]/g, "").slice(0, 1).toUpperCase()}
    </span>
  );
}

function SourceNote({ source }: { source?: CompanySource }) {
  if (!source) return null;
  return (
    <p className="text-[12px] text-muted">
      Company tags from <a href={source.url} target="_blank" rel="noreferrer" className="underline hover:text-ink-2">leetcode-company-wise-problems-2022</a> ({source.license}), last updated {source.updated}. Frequency is how often a problem was reported for that company, not a promise it will come up.
    </p>
  );
}

export function CompaniesPage() {
  const { data, isLoading } = useCompanies();
  const [q, setQ] = useState("");
  const list = useMemo(() => (data?.companies ?? []).filter((c) => c.name.toLowerCase().includes(q.trim().toLowerCase())), [data, q]);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight">Companies</h1>
          <p className="mt-1 text-ink-2">Problems reported in interviews at each company, most frequent first. Pick one and plan your prep.</p>
        </div>
        <label className="relative w-full max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input className="input pl-9" placeholder="Find a company" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Find a company" />
        </label>
      </div>
      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{Array.from({ length: 9 }, (_, i) => <Skeleton key={i} className="h-40" />)}</div>
      ) : list.length === 0 ? (
        <div className="card"><EmptyState icon={<Building2 className="size-5" />} title="No company by that name" body="The lists cover the companies with the most reported problems." /></div>
      ) : (
        <ul className="stagger grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((c) => {
            const pct = c.total ? Math.round((c.solved / c.total) * 100) : 0;
            return (
              <li key={c.id}>
                <Link to={`/companies/${c.id}`} className="card lift flex h-full flex-col p-5">
                  <div className="flex items-center gap-3">
                    <Monogram name={c.name} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-display text-[16px] font-semibold">{c.name}</p>
                      <p className="text-[12px] text-ink-2">{c.total} problems · <span className="text-easy">{c.easy}</span> / <span className="text-medium">{c.medium}</span> / <span className="text-hard">{c.hard}</span></p>
                    </div>
                    <span className="font-display text-sm font-bold text-primary">{pct}%</span>
                  </div>
                  <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-line"><div className="bar-grow h-full rounded-full bg-brand" style={{ width: `${pct}%` }} /></div>
                  <p className="mt-1.5 text-[12px] text-muted">{c.solved} of {c.total} solved</p>
                  <p className="mt-3 line-clamp-2 text-[12px] text-ink-2">Top: {c.top.join(" · ")}</p>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <SourceNote source={data?.source} />
    </div>
  );
}

type Show = "all" | "unsolved" | "solved";

function PlanPrep({ id, name, onDone }: { id: string; name: string; onDone: (msg: string) => void }) {
  const [days, setDays] = useState(14);
  const [perDay, setPerDay] = useState(2);
  const [difficulty, setDifficulty] = useState<Difficulty | "">("");
  const invalidate = useInvalidatePlanning();
  const plan = useMutation({
    mutationFn: async () => (await api.post<{ added: number; from: string; to: string; remaining: number }>(`/companies/${id}/plan`, { start: localDay(), days, perDay, ...(difficulty ? { difficulty } : {}) })).data,
    onSuccess: (r) => {
      invalidate();
      onDone(`Added ${r.added} ${name} problem${r.added === 1 ? "" : "s"} to your planner, ${shortDay(r.from)} to ${shortDay(r.to)}.${r.remaining ? ` ${r.remaining} more to go after that.` : ""}`);
    },
  });
  return (
    <div className="card p-5">
      <p className="flex items-center gap-2 font-semibold"><Sparkles className="size-4 text-primary" /> Plan your {name} prep</p>
      <p className="mt-1 text-[13px] text-ink-2">Puts the most frequent problems you haven't solved on your planner, starting today. Anything already planned is skipped.</p>
      <div className="mt-4 grid grid-cols-3 gap-3">
        <label><span className="label">Days</span>
          <select className="input" value={days} onChange={(e) => setDays(Number(e.target.value))}>{[7, 14, 21, 30].map((d) => <option key={d} value={d}>{d} days</option>)}</select>
        </label>
        <label><span className="label">Per day</span>
          <select className="input" value={perDay} onChange={(e) => setPerDay(Number(e.target.value))}>{[1, 2, 3, 4].map((d) => <option key={d} value={d}>{d}</option>)}</select>
        </label>
        <label><span className="label">Difficulty</span>
          <select className="input" value={difficulty} onChange={(e) => setDifficulty(e.target.value as Difficulty | "")}>
            <option value="">Any</option><option value="EASY">Easy</option><option value="MEDIUM">Medium</option><option value="HARD">Hard</option>
          </select>
        </label>
      </div>
      {plan.error && <p className="mt-3 text-[13px] text-hard">{errorMessage(plan.error)}</p>}
      <button className="btn-primary mt-4 w-full" onClick={() => plan.mutate()} disabled={plan.isPending}>
        {plan.isPending ? <Spinner /> : <CalendarPlus className="size-4" />} Add up to {days * perDay} problems to my planner
      </button>
    </div>
  );
}

export function CompanyPage() {
  const { id = "" } = useParams();
  const { data, isLoading, error, refetch } = useCompany(id);
  const [show, setShow] = useState<Show>("unsolved");
  const [diff, setDiff] = useState<Difficulty | "">("");
  const [q, setQ] = useState("");
  const [toast, setToast] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const invalidate = useInvalidatePlanning();

  const rows = useMemo(() => (data?.problems ?? []).filter((p) =>
    (show === "all" || (show === "solved") === p.solved) && (!diff || p.difficulty === diff) && (!q.trim() || p.title.toLowerCase().includes(q.trim().toLowerCase()) || p.frontendId === q.trim()),
  ), [data, show, diff, q]);

  if (isLoading) return <div className="space-y-6"><Skeleton className="h-32" /><Skeleton className="h-96" /></div>;
  if (error || !data) return <div className="card"><EmptyState icon={<Building2 className="size-5" />} title="Company not found" body="Go back to the list and pick another." action={<Link to="/companies" className="btn-primary">All companies</Link>} /></div>;

  const pct = data.total ? Math.round((data.solved / data.total) * 100) : 0;
  const addToday = async (slug: string) => {
    setBusy(slug);
    try {
      await api.post("/plan", { date: localDay(), kind: "PROBLEM", problemSlug: slug, note: `${data.name} prep` });
      invalidate();
      await refetch();
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <Link to="/companies" className="inline-flex items-center gap-1.5 text-[13px] font-medium text-ink-2 hover:text-ink"><ArrowLeft className="size-4" /> All companies</Link>
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="card flex flex-col justify-center gap-4 p-6 lg:col-span-7">
          <div className="flex items-center gap-4">
            <Monogram name={data.name} size={56} />
            <div className="min-w-0">
              <h1 className="truncate text-[26px] font-bold tracking-tight">{data.name}</h1>
              <p className="text-ink-2">{data.total} reported problems</p>
            </div>
          </div>
          <div>
            <div className="flex items-baseline justify-between text-[13px]"><span className="text-ink-2"><b className="font-semibold text-ink">{data.solved}</b> of {data.total} solved</span><span className="font-display font-bold text-primary">{pct}%</span></div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-line"><div className="bar-grow h-full rounded-full bg-brand" style={{ width: `${pct}%` }} /></div>
          </div>
        </section>
        <div className="lg:col-span-5"><PlanPrep id={data.id} name={data.name} onDone={(m) => { setToast(m); void refetch(); }} /></div>
      </div>

      {toast && (
        <div className="flex animate-scale-in items-center gap-3 rounded-2xl border border-easy/30 bg-easy-soft px-4 py-3 text-[13px] text-easy">
          <CalendarCheck className="size-4" /> <span className="flex-1">{toast}</span> <Link to="/planner" className="font-semibold underline">Open planner</Link>
        </div>
      )}

      <section className="card overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 border-b border-line p-4">
          <div role="tablist" className="inline-grid grid-cols-3 gap-1 rounded-xl bg-canvas p-1">
            {(["unsolved", "all", "solved"] as const).map((s) => (
              <button key={s} role="tab" aria-selected={show === s} onClick={() => setShow(s)} className={clsx("h-8 rounded-lg px-3 text-[13px] font-medium", show === s ? "bg-surface text-ink shadow-sm" : "text-ink-2 hover:text-ink")}>
                {{ unsolved: "To do", all: "All", solved: "Solved" }[s]}
              </button>
            ))}
          </div>
          <select className="input h-9 w-auto" value={diff} onChange={(e) => setDiff(e.target.value as Difficulty | "")} aria-label="Difficulty">
            <option value="">All difficulties</option><option value="EASY">Easy</option><option value="MEDIUM">Medium</option><option value="HARD">Hard</option>
          </select>
          <label className="relative ml-auto w-full max-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <input className="input h-9 pl-9" placeholder="Filter" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter problems" />
          </label>
        </div>
        {rows.length === 0 ? (
          <p className="p-8 text-center text-ink-2">{show === "unsolved" ? `You've solved every ${data.name} problem${diff ? " at this difficulty" : ""}. Impressive.` : "Nothing matches."}</p>
        ) : (
          <ul className="divide-y divide-line">
            {rows.slice(0, 300).map((p) => (
              <li key={p.slug} className="flex items-center gap-3 px-4 py-2.5 sm:gap-4">
                <span className={clsx("grid size-6 shrink-0 place-items-center rounded-full", p.solved ? "bg-easy text-white" : "border border-line-strong")}>{p.solved && <Check className="size-3.5" />}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    {p.userProblemId
                      ? <Link to={`/problems/${p.userProblemId}`} className="truncate font-medium hover:text-primary">{p.frontendId ? `${p.frontendId}. ` : ""}{p.title}</Link>
                      : <a href={p.url} target="_blank" rel="noreferrer" className="truncate font-medium hover:text-primary">{p.frontendId ? `${p.frontendId}. ` : ""}{p.title}</a>}
                    {p.nc150 && <span className="hidden shrink-0 rounded-full bg-primary-container px-2 py-0.5 text-[10.5px] font-semibold text-on-primary-container sm:inline">NeetCode 150</span>}
                  </div>
                  <div className="mt-1 flex items-center gap-2">
                    <div className="h-1 w-24 overflow-hidden rounded-full bg-line" title={`Reported ${p.frequency} time${p.frequency === 1 ? "" : "s"}`}><div className="h-full rounded-full bg-primary/60" style={{ width: `${Math.max(4, (p.frequency / data.maxFrequency) * 100)}%` }} /></div>
                    <span className="text-[11px] text-muted">{p.frequency}×</span>
                  </div>
                </div>
                <DifficultyBadge value={p.difficulty} />
                <div className="hidden w-32 justify-end sm:flex">
                  {p.solved ? <span className="text-[12px] text-easy">Solved</span>
                    : p.plannedFor ? <span className="whitespace-nowrap text-[12px] text-ink-2">Planned {p.plannedFor === localDay() ? "today" : shortDay(p.plannedFor)}</span>
                    : <button className="btn-ghost h-8 px-2.5 text-[12px]" onClick={() => addToday(p.slug)} disabled={busy === p.slug}>{busy === p.slug ? <Spinner /> : <CalendarPlus className="size-3.5" />} Today</button>}
                </div>
                <a href={p.url} target="_blank" rel="noreferrer" className="btn-ghost h-8 px-2" aria-label={`Open ${p.title} on LeetCode`}><ExternalLink className="size-4" /></a>
              </li>
            ))}
          </ul>
        )}
      </section>
      <SourceNote source={data.source} />
    </div>
  );
}

import { clsx } from "clsx";
import { ArrowRight, CheckCircle2, Lock, PlayCircle, Search, Sparkles, TrendingUp, List } from "lucide-react";
import { useState } from "react";
import { Skeleton } from "../components/ui";
import { LearnProblemRow, ProgressBar } from "../components/LearnBits";
import { useSkillMap } from "../hooks/queries";
import type { SkillLevel, SkillTopic } from "../lib/api";

const LEVEL: Record<SkillLevel, { label: string; card: string; dot: string; pill: string }> = {
  strong: { label: "Strong", card: "border-brand bg-primary-container/40", dot: "bg-brand", pill: "bg-primary-container text-on-primary-container" },
  learning: { label: "Learning", card: "border-medium/60 bg-medium-soft/40", dot: "bg-medium", pill: "bg-medium-soft text-medium" },
  ready: { label: "Ready to start", card: "border-line-strong bg-surface", dot: "bg-easy", pill: "bg-easy-soft text-easy" },
  locked: { label: "Locked", card: "border-line bg-canvas text-ink-2", dot: "bg-line-strong", pill: "bg-canvas text-muted" },
};
const ICON: Record<SkillLevel, typeof CheckCircle2> = { strong: CheckCircle2, learning: TrendingUp, ready: Sparkles, locked: Lock };

function TopicCard({ t, selected, onSelect }: { t: SkillTopic; selected: boolean; onSelect: () => void }) {
  const Icon = ICON[t.level];
  return (
    <button onClick={onSelect} aria-pressed={selected}
      className={clsx("flex min-w-[180px] flex-1 flex-col rounded-2xl border-2 p-4 text-left transition-shadow hover:shadow-md", LEVEL[t.level].card, selected && "ring-2 ring-primary ring-offset-2")}>
      <span className="flex items-start justify-between gap-2"><span className="font-display font-semibold leading-snug">{t.name}</span><Icon className={clsx("size-4 shrink-0", t.level === "strong" ? "text-brand" : t.level === "learning" ? "text-medium" : t.level === "ready" ? "text-easy" : "text-muted")} /></span>
      <span className="mt-1 text-xs text-ink-2">{t.solved} / {t.total} solved</span>
      <ProgressBar value={t.solved} total={t.total} className="mt-2 h-1.5" />
    </button>
  );
}

export function SkillMapPage() {
  const { data, isLoading } = useSkillMap();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const topics = data?.topics ?? [];
  const selected = topics.find((t) => t.id === selectedId) ?? topics.find((t) => t.level === "learning") ?? topics.find((t) => t.level === "ready") ?? topics[0];
  const names = new Map(topics.map((t) => [t.id, t.name]));

  return (
    <>
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight">Skill Map</h1>
          <p className="mt-1 text-ink-2">How core patterns unlock advanced topics, based on the NeetCode roadmap. Counts are out of each topic's NeetCode 150 problems.</p>
        </div>
        <div className="flex flex-wrap gap-3 rounded-full border border-line bg-surface px-4 py-2 text-xs">
          {(Object.keys(LEVEL) as SkillLevel[]).map((l) => <span key={l} className="flex items-center gap-1.5"><span className={clsx("size-2.5 rounded-full", LEVEL[l].dot)} />{LEVEL[l].label}</span>)}
        </div>
      </div>
      {isLoading || !data ? (
        <div className="grid gap-6 lg:grid-cols-12"><div className="space-y-4 lg:col-span-8">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-32" />)}</div><Skeleton className="h-96 lg:col-span-4" /></div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="stagger min-w-0 space-y-4 lg:col-span-8">
            {data.tracks.map((track) => (
              <section key={track} className="card p-5">
                <p className="mb-3 text-xs font-medium text-ink-2">{track}</p>
                <div className="stagger flex flex-wrap items-stretch gap-3">
                  {topics.filter((t) => t.track === track).map((t, i) => (
                    <div key={t.id} className="flex min-w-[180px] flex-1 items-center gap-3">
                      {i > 0 && <ArrowRight className="hidden size-4 shrink-0 text-line-strong sm:block" aria-hidden />}
                      <TopicCard t={t} selected={selected?.id === t.id} onSelect={() => setSelectedId(t.id)} />
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>

          {selected && (
            <aside className="lg:col-span-4">
              <section className="card p-6 lg:sticky lg:top-24">
                <div className="flex items-center justify-between"><span className={clsx("rounded-full px-2.5 py-0.5 text-xs font-medium", LEVEL[selected.level].pill)}>{LEVEL[selected.level].label}</span><span className="font-display font-bold text-primary">{selected.solved} / {selected.total}</span></div>
                <h2 className="mt-3 text-xl font-bold">{selected.name}</h2>
                <p className="mt-2 text-[13px] leading-relaxed text-ink-2">{selected.description}</p>
                <div className="mt-4"><div className="mb-1 flex justify-between text-xs text-ink-2"><span>Topic mastery</span><span>{Math.min(100, Math.round((selected.solved / Math.max(1, selected.total)) * 100))}%</span></div><ProgressBar value={selected.solved} total={selected.total} /></div>
                {selected.prereqs.length > 0 && (
                  <div className="mt-5 border-t border-line pt-4">
                    <p className="mb-2 text-xs font-medium text-ink-2">Learn first</p>
                    <div className="flex flex-wrap gap-2">{selected.prereqs.map((p) => <button key={p} onClick={() => setSelectedId(p)} className="rounded-full bg-primary-container px-3 py-1 text-xs text-on-primary-container hover:bg-surface-2">{names.get(p)}</button>)}</div>
                  </div>
                )}
                {selected.recommended.length > 0 && (
                  <div className="mt-5 border-t border-line pt-4">
                    <p className="mb-1 text-xs font-medium text-ink-2">Recommended problems</p>
                    <div className="divide-y divide-line">{selected.recommended.map((p) => <LearnProblemRow key={p.slug} p={p} dense />)}</div>
                  </div>
                )}
                <div className="mt-5 border-t border-line pt-4">
                  <p className="mb-2 text-xs font-medium text-ink-2">Videos & practice</p>
                  <ul className="space-y-2">
                    {selected.resources.map((r) => (
                      <li key={r.url}><a href={r.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-[13px] font-medium text-primary hover:underline">
                        {r.kind === "video" ? <PlayCircle className="size-4 shrink-0 text-hard" /> : r.kind === "list" ? <List className="size-4 shrink-0" /> : <Search className="size-4 shrink-0" />}<span className="truncate">{r.title}</span></a></li>
                    ))}
                  </ul>
                </div>
              </section>
            </aside>
          )}
        </div>
      )}
    </>
  );
}

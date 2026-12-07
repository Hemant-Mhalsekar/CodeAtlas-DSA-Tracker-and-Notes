import { clsx } from "clsx";
import { ArrowRight, Brain, CheckCircle2, Eye, LogOut, PartyPopper } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { NoteView } from "../components/NoteView";
import { DifficultyBadge, Logo, Spinner } from "../components/ui";
import { useMe, useProblem, useReview, useRevisionQueue } from "../hooks/queries";
import type { ProblemItem, ReviewRating } from "../lib/api";
import { intervalLabel, problemLabel, relativeDay } from "../lib/format";

type Item = ProblemItem & { intervals: Record<ReviewRating, number> };

const RATINGS: { value: ReviewRating; label: string; hint: string; cls: string; key: string }[] = [
  { value: "HARD", label: "Hard", hint: "Couldn't recall it", cls: "border-hard/30 text-hard hover:bg-hard-soft", key: "1" },
  { value: "OK", label: "OK", hint: "Got there with effort", cls: "border-medium/30 text-medium hover:bg-medium-soft", key: "2" },
  { value: "EASY", label: "Easy", hint: "Recalled it quickly", cls: "border-easy/30 text-easy hover:bg-easy-soft", key: "3" },
];

/** Full-screen, one problem at a time: try to recall, reveal the notes, rate. */
export function RevisionSessionPage() {
  const { data: me, isLoading: meLoading } = useMe();
  const [params] = useSearchParams();
  const single = params.get("id");
  const queue = useRevisionQueue();
  const one = useProblem(single ?? "");
  const review = useReview();
  const navigate = useNavigate();

  // Freeze the list when the session starts, so rating an item doesn't reshuffle it.
  const [items, setItems] = useState<Item[] | null>(null);
  useEffect(() => {
    if (items) return;
    if (single && one.data) setItems([one.data]);
    else if (!single && queue.data) setItems(queue.data.due);
  }, [items, single, one.data, queue.data]);

  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [results, setResults] = useState<ReviewRating[]>([]);
  const current = items?.[index];
  const done = items !== null && index >= items.length;

  const rate = (rating: ReviewRating) => {
    if (!current || review.isPending) return;
    review.mutate({ id: current.id, rating }, {
      onSuccess: () => {
        setResults((r) => [...r, rating]);
        setRevealed(false);
        setIndex((i) => i + 1);
      },
    });
  };

  // Keyboard: Space reveals, 1/2/3 rate.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!current || e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (!revealed && (e.key === " " || e.key === "Enter")) {
        e.preventDefault();
        setRevealed(true);
      } else if (revealed) {
        const r = RATINGS.find((x) => x.key === e.key);
        if (r) rate(r.value);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const summary = useMemo(() => ({ HARD: results.filter((r) => r === "HARD").length, OK: results.filter((r) => r === "OK").length, EASY: results.filter((r) => r === "EASY").length }), [results]);

  if (meLoading) return null;
  if (!me) return <Navigate to="/login" replace />;

  const total = items?.length ?? 0;
  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <header className="flex h-16 items-center gap-4 border-b border-line bg-surface px-4 sm:px-7">
        <Link to="/dashboard" className="flex items-center gap-3"><Logo compact /><span className="font-display font-semibold">Revision Session</span></Link>
        {total > 0 && !done && (
          <div className="mx-auto hidden items-center gap-3 text-xs text-ink-2 sm:flex">
            <span>Problem {index + 1} of {total}</span>
            <span className="h-1.5 w-48 overflow-hidden rounded-full bg-line"><span className="block h-full rounded-full bg-brand transition-all" style={{ width: `${(index / total) * 100}%` }} /></span>
            <span>{total - index - 1} remaining</span>
          </div>
        )}
        <button className="btn-secondary ml-auto h-9 text-xs" onClick={() => navigate(single ? `/problems/${single}` : "/revision")}><LogOut className="size-3.5" /> Exit session</button>
      </header>

      <main className="flex flex-1 items-start justify-center px-4 py-10 sm:items-center">
        {items === null ? (
          <Spinner className="size-6 text-primary" />
        ) : total === 0 ? (
          <div className="card max-w-md p-8 text-center">
            <CheckCircle2 className="mx-auto size-10 text-easy" />
            <h1 className="mt-3 text-xl font-bold">Nothing to revise right now</h1>
            <p className="mt-1 text-ink-2">You're all caught up. Problems come back here when they're due.</p>
            <Link to="/dashboard" className="btn-primary mt-6">Back to dashboard</Link>
          </div>
        ) : done ? (
          <div className="card w-full max-w-md animate-scale-in p-8 text-center">
            <PartyPopper className="mx-auto size-10 animate-pop text-brand" />
            <h1 className="mt-3 text-xl font-bold">Session complete</h1>
            <p className="mt-1 text-ink-2">You revised {results.length} problem{results.length === 1 ? "" : "s"}.</p>
            <div className="mt-6 grid grid-cols-3 gap-3">
              {RATINGS.map((r) => (
                <div key={r.value} className="rounded-xl border border-line p-3"><p className="font-display text-2xl font-bold">{summary[r.value]}</p><p className="text-xs text-ink-2">{r.label}</p></div>
              ))}
            </div>
            <div className="mt-6 flex justify-center gap-2">
              <Link to="/revision" className="btn-secondary">Revision queue</Link>
              <Link to="/dashboard" className="btn-primary">Dashboard <ArrowRight className="size-4" /></Link>
            </div>
          </div>
        ) : current ? (
          <article key={current.id} className="card w-full max-w-2xl animate-scale-in p-6 sm:p-8">
            <div className="flex flex-wrap items-center gap-2">
              <DifficultyBadge value={current.problem.difficulty} />
              {[...current.patterns, ...current.problem.tags].slice(0, 3).map((t) => <span key={t} className="rounded-full bg-primary-container px-2.5 py-0.5 text-xs text-on-primary-container">{t}</span>)}
              <span className="ml-auto text-xs text-ink-2">{current.lastReviewedAt ? `Last revised ${relativeDay(current.lastReviewedAt)}` : "First revision"}</span>
            </div>
            <h1 className="mt-3 text-[26px] font-bold leading-tight tracking-tight">{problemLabel(current.problem)}</h1>
            {current.problem.url && <a href={current.problem.url} target="_blank" rel="noreferrer" className="mt-1 inline-block text-[13px] text-primary hover:underline">Open problem</a>}

            {!revealed ? (
              <div className="mt-6 rounded-2xl border border-line bg-canvas px-6 py-10 text-center">
                <span className="mx-auto grid size-12 place-items-center rounded-full bg-primary-container text-primary"><Brain className="size-6" /></span>
                <h2 className="mt-4 text-lg font-semibold">Can you recall how you solved this?</h2>
                <p className="mx-auto mt-1 max-w-sm text-ink-2">Talk through the data structure, time complexity and edge cases before revealing your notes.</p>
                <button className="btn-primary mt-6" onClick={() => setRevealed(true)}><Eye className="size-4" /> Reveal notes</button>
                <p className="mt-3 text-xs text-muted">or press Space</p>
              </div>
            ) : (
              <>
                <div className="mt-6 max-h-[50vh] overflow-y-auto rounded-2xl border border-line p-5"><NoteView p={current} /></div>
                <p className="mt-6 text-center text-[13px] font-medium text-ink-2">How well did you remember it?</p>
                <div className="mt-3 grid grid-cols-3 gap-3">
                  {RATINGS.map((r) => (
                    <button key={r.value} onClick={() => rate(r.value)} disabled={review.isPending}
                      className={clsx("rounded-2xl border bg-surface px-3 py-3 text-center transition-colors disabled:opacity-60", r.cls)}>
                      <span className="block font-display text-base font-bold">{r.label}</span>
                      <span className="block text-[11px] text-ink-2">{r.hint}</span>
                      <span className="mt-1 block text-xs font-medium">Next in {intervalLabel(current.intervals[r.value])} · {r.key}</span>
                    </button>
                  ))}
                </div>
                {review.error && <p className="mt-3 text-center text-[13px] text-hard">Couldn't save that rating. Try again.</p>}
              </>
            )}
          </article>
        ) : null}
      </main>
    </div>
  );
}

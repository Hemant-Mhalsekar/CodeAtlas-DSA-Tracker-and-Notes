import { useQueryClient } from "@tanstack/react-query";
import { clsx } from "clsx";
import { ArrowLeft, Check, ExternalLink, PartyPopper, RotateCcw, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { NoteView } from "../components/NoteView";
import { DifficultyBadge, EmptyState, Skeleton } from "../components/ui";
import { useCards, useDecks } from "../hooks/queries";
import type { Flashcard, ReviewRating } from "../lib/api";
import { submitReview } from "../lib/offline";

const RATINGS: { rating: ReviewRating; label: string; cls: string }[] = [
  { rating: "HARD", label: "Again", cls: "bg-hard-soft text-hard border-hard/20" },
  { rating: "OK", label: "OK", cls: "bg-medium-soft text-medium border-medium/20" },
  { rating: "EASY", label: "Easy", cls: "bg-easy-soft text-easy border-easy/20" },
];
const when = (days: number) => (days <= 1 ? "tomorrow" : days < 30 ? `${days} days` : `${Math.round(days / 30)} mo`);

function CardFront({ c }: { c: Flashcard }) {
  const pattern = c.patterns[0] ?? c.problem.tags[0];
  return (
    <div className="flex h-full flex-col items-center justify-center p-6 text-center">
      <div className="flex items-center gap-2"><DifficultyBadge value={c.problem.difficulty} />{pattern && <span className="rounded-full bg-canvas px-2.5 py-0.5 text-[12px] text-ink-2">{pattern}</span>}</div>
      <h2 className="mt-4 font-display text-[24px] font-bold leading-tight">{c.problem.frontendId ? `${c.problem.frontendId}. ` : ""}{c.problem.title}</h2>
      <p className="mt-4 max-w-xs text-[14px] text-ink-2">{c.hasNote ? "How would you solve it? Think it through, then tap to check your notes." : "No notes yet. Recall the approach and the tricky part, then tap."}</p>
      {c.mistakes.length > 0 && <p className="mt-3 text-[12px] text-hard">Watch out: you've slipped here before</p>}
      <p className="mt-8 text-[12px] font-medium uppercase tracking-wider text-muted">Tap to flip</p>
    </div>
  );
}

export function MobileReviseSession() {
  const { deck = "due" } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data, isLoading, isError } = useCards(deck);
  const { data: decks } = useDecks();
  const [i, setI] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [tally, setTally] = useState<Record<ReviewRating, number>>({ HARD: 0, OK: 0, EASY: 0 });
  const [queued, setQueued] = useState(0);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(0);
  const start = useRef<number | null>(null);
  const backRef = useRef<HTMLDivElement>(null);

  const cards = data?.cards ?? [];
  const card = cards[i];
  const deckName = useMemo(() => {
    const all = decks ? [...decks.main, ...decks.topics, ...decks.companies, ...decks.mistakes] : [];
    return all.find((d) => d.id === deck)?.name ?? (deck === "due" ? "Due now" : "Revise");
  }, [decks, deck]);
  const finished = data && i >= cards.length;

  useEffect(() => {
    if (finished) for (const k of ["revision", "dashboard", "achievements", "decks"]) qc.invalidateQueries({ queryKey: [k] });
  }, [finished, qc]);
  useEffect(() => backRef.current?.scrollTo({ top: 0 }), [i]);

  const rate = async (rating: ReviewRating) => {
    if (!card || busy) return;
    setBusy(true);
    try {
      const sent = await submitReview(card.id, rating);
      if (!sent) setQueued((n) => n + 1);
      setTally((t) => ({ ...t, [rating]: t[rating] + 1 }));
      setFlipped(false);
      setDrag(0);
      setI((n) => n + 1);
    } finally {
      setBusy(false);
    }
  };

  // Swipe the flipped card: left = Again, right = Easy.
  const onDown = (e: PointerEvent) => { if (flipped) start.current = e.clientX; };
  const onMove = (e: PointerEvent) => { if (start.current !== null) setDrag(e.clientX - start.current); };
  const onUp = () => {
    if (start.current === null) return;
    start.current = null;
    if (drag < -90) void rate("HARD");
    else if (drag > 90) void rate("EASY");
    else setDrag(0);
  };

  if (isLoading) return <div className="space-y-4"><Skeleton className="h-10" /><Skeleton className="h-[60vh]" /></div>;
  if (isError) return <EmptyState icon={<X className="size-5" />} title="Couldn't load this deck" body="You may be offline and haven't saved it yet. Try again when you're connected." action={<Link to="/app/revise" className="btn-primary">Back</Link>} />;

  if (finished) {
    const total = tally.HARD + tally.OK + tally.EASY;
    return (
      <div className="flex min-h-[80dvh] flex-col items-center justify-center text-center">
        <span className="grid size-16 animate-pop place-items-center rounded-full bg-primary-container text-primary"><PartyPopper className="size-8" /></span>
        <h1 className="mt-5 text-[26px] font-bold">{total ? "Session done" : "Nothing here"}</h1>
        <p className="mt-1 text-ink-2">{total ? `You revised ${total} problem${total === 1 ? "" : "s"}.` : deck === "due" ? "No problems are due. Try another deck." : "This deck has no cards."}</p>
        {total > 0 && (
          <div className="mt-6 grid w-full max-w-xs grid-cols-3 gap-2">
            {RATINGS.map((r) => <div key={r.rating} className={clsx("rounded-2xl border p-3", r.cls)}><p className="font-display text-2xl font-bold">{tally[r.rating]}</p><p className="text-[12px]">{r.label}</p></div>)}
          </div>
        )}
        {queued > 0 && <p className="mt-4 text-[13px] text-ink-2">{queued} rating{queued === 1 ? "" : "s"} saved on this phone; they'll sync when you're online.</p>}
        <div className="mt-8 flex w-full max-w-xs flex-col gap-2">
          <Link to="/app/revise" className="btn-primary h-12">Revise another deck</Link>
          <Link to="/app" className="btn-secondary h-12">Back to today</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-[calc(100dvh-2rem)] flex-col">
      <div className="flex items-center gap-3">
        <button className="grid size-10 place-items-center rounded-full bg-surface shadow-sm" onClick={() => navigate("/app/revise")} aria-label="End session"><ArrowLeft className="size-5" /></button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-semibold">{deckName}</p>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-brand transition-[width] duration-300" style={{ width: `${(i / Math.max(1, cards.length)) * 100}%` }} /></div>
        </div>
        <span className="text-[13px] tabular-nums text-ink-2">{i + 1}/{cards.length}</span>
      </div>

      <div className="relative mt-4 flex-1 [perspective:1400px]">
        <div
          className={clsx("relative h-full min-h-[58dvh] transition-transform duration-500 [transform-style:preserve-3d] motion-reduce:transition-none", flipped && "[transform:rotateY(180deg)]")}
          style={drag ? { transform: `rotateY(180deg) translateX(${-drag}px) rotate(${-drag / 20}deg)`, transition: "none" } : undefined}
        >
          <button className="card absolute inset-0 w-full [backface-visibility:hidden]" onClick={() => setFlipped(true)} aria-label="Show notes">
            <CardFront c={card} />
          </button>
          <div
            ref={backRef}
            className="card absolute inset-0 overflow-y-auto overscroll-contain p-5 [backface-visibility:hidden] [transform:rotateY(180deg)] touch-pan-y"
            onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-display text-[18px] font-bold leading-tight">{card.problem.title}</p>
                <p className="mt-0.5 text-[12px] text-muted">{card.reviewCount ? `Revised ${card.reviewCount}×` : "First revision"}</p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button className="grid size-9 place-items-center rounded-full bg-canvas" onClick={() => setFlipped(false)} aria-label="Flip back"><RotateCcw className="size-4" /></button>
                {card.problem.source === "LEETCODE" && <a href={`https://leetcode.com/problems/${card.problem.slug}/`} target="_blank" rel="noreferrer" className="grid size-9 place-items-center rounded-full bg-canvas" aria-label="Open on LeetCode"><ExternalLink className="size-4" /></a>}
              </div>
            </div>
            <NoteView p={card} collapseCode />
          </div>
        </div>
        {drag !== 0 && (
          <span className={clsx("pointer-events-none absolute top-4 rounded-full px-3 py-1 text-[13px] font-bold", drag < 0 ? "left-4 bg-hard text-white" : "right-4 bg-easy text-white")} style={{ opacity: Math.min(1, Math.abs(drag) / 90) }}>
            {drag < 0 ? "Again" : "Easy"}
          </span>
        )}
      </div>

      <div className="sticky bottom-0 -mx-4 mt-4 bg-gradient-to-t from-canvas via-canvas to-transparent px-4 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-4">
        {flipped ? (
          <>
            <p className="mb-2 text-center text-[12px] text-muted">How well did you remember it? (swipe left for Again, right for Easy)</p>
            <div className="grid grid-cols-3 gap-2">
              {RATINGS.map((r) => (
                <button key={r.rating} className={clsx("flex flex-col items-center rounded-2xl border py-2.5 font-semibold active:scale-[0.97] disabled:opacity-60", r.cls)} onClick={() => rate(r.rating)} disabled={busy}>
                  {r.label}<span className="text-[11px] font-normal opacity-80">{when(card.intervals[r.rating])}</span>
                </button>
              ))}
            </div>
          </>
        ) : (
          <button className="btn-primary h-12 w-full text-[15px]" onClick={() => setFlipped(true)}><Check className="size-5" /> Show my notes</button>
        )}
      </div>
    </div>
  );
}

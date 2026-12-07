import { clsx } from "clsx";
import { CheckCircle2, ExternalLink, PlayCircle } from "lucide-react";
import { Link } from "react-router";
import type { LearnProblem } from "../lib/api";
import { DifficultyBadge } from "./ui";

/** One problem row used by sheets, the skill map and Discover. */
export function LearnProblemRow({ p, reason, dense }: { p: LearnProblem; reason?: string; dense?: boolean }) {
  return (
    <div className={clsx("flex items-center gap-3", dense ? "py-2" : "py-3")}>
      {p.solved ? <CheckCircle2 className="size-[18px] shrink-0 text-easy" aria-label="Solved" /> : <span className="size-[18px] shrink-0 rounded-full border-2 border-line-strong" aria-label="Not solved" />}
      <div className="min-w-0 flex-1">
        {p.userProblemId ? (
          <Link to={`/problems/${p.userProblemId}`} className="block truncate font-medium hover:text-primary">{p.title}</Link>
        ) : (
          <a href={p.url} target="_blank" rel="noreferrer" className="block truncate font-medium hover:text-primary">{p.title}{p.premium && <span className="ml-1.5 text-[10px] text-medium">Premium</span>}</a>
        )}
        {reason && <p className="truncate text-xs text-muted">{reason}</p>}
      </div>
      {p.hasNotes && <span className="hidden rounded-full bg-primary-container px-2 py-0.5 text-[10px] text-primary sm:inline">Notes</span>}
      <DifficultyBadge value={p.difficulty} />
      {p.video && <a href={p.video} target="_blank" rel="noreferrer" className="text-muted hover:text-hard" aria-label={`Video explanation of ${p.title}`} title="Video explanation (NeetCode)"><PlayCircle className="size-[18px]" /></a>}
      <a href={p.url} target="_blank" rel="noreferrer" className="text-muted hover:text-primary" aria-label={`Open ${p.title} on LeetCode`} title="Open on LeetCode"><ExternalLink className="size-4" /></a>
    </div>
  );
}

export function ProgressBar({ value, total, className }: { value: number; total: number; className?: string }) {
  return (
    <div className={clsx("h-2 overflow-hidden rounded-full bg-line", className)} role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={total}>
      <div className="bar-grow h-full rounded-full bg-brand transition-all" style={{ width: `${total ? Math.min(100, (value / total) * 100) : 0}%` }} />
    </div>
  );
}

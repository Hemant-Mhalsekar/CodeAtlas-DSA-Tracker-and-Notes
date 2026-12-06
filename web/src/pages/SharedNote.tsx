import { ArrowRight, ExternalLink, Globe, Lock, Users } from "lucide-react";
import { Link, useParams } from "react-router";
import { SharedNoteBody } from "../components/SharedNoteBody";
import { Avatar, DifficultyBadge, EmptyState, Skeleton } from "../components/ui";
import { useMe, useSharedNote } from "../hooks/queries";
import { errorMessage } from "../lib/api";
import { formatDate, problemLabel } from "../lib/format";

export function SharedNotePage() {
  const { token = "" } = useParams();
  const { data: me } = useMe();
  const { data: n, isLoading, error } = useSharedNote(token);
  if (isLoading) return <div className="space-y-6"><Skeleton className="h-32" /><Skeleton className="h-64" /></div>;
  if (error || !n) {
    const status = (error as { response?: { status?: number } })?.response?.status;
    return (
      <EmptyState icon={<Lock className="size-5" />} title={status === 404 ? "This note isn't shared" : "You can't read this note"} body={errorMessage(error, "The link may be wrong, or the note was made private.")}
        action={status === 401 ? <Link to="/login" state={{ from: `/n/${token}` }} className="btn-primary">Log in</Link> : <Link to={me ? "/dashboard" : "/signup"} className="btn-primary">{me ? "Back to dashboard" : "Try CodeAtlas"}</Link>} />
    );
  }
  const author = n.author.displayName ?? n.author.username;
  return (
    <div className="mx-auto max-w-[860px] space-y-6">
      <section className="card p-6">
        <div className="flex flex-wrap items-center gap-2">
          <DifficultyBadge value={n.problem.difficulty} />
          {n.problem.tags.slice(0, 4).map((t) => <span key={t} className="rounded-full bg-canvas px-2.5 py-0.5 text-xs text-ink-2">{t}</span>)}
          <span className="ml-auto inline-flex items-center gap-1 text-xs text-ink-2">{n.mode === "PUBLIC" ? <><Globe className="size-3.5" /> Public note</> : <><Users className="size-3.5" /> Shared with friends</>}</span>
        </div>
        <h1 className="mt-3 text-[26px] font-bold leading-tight tracking-tight">{problemLabel(n.problem)}</h1>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Link to={`/u/${n.author.username}`} className="flex items-center gap-2.5 hover:opacity-80">
            <Avatar name={author} src={n.author.avatarUrl} size={34} />
            <div><p className="text-[13px] font-semibold">{n.isOwner ? "Your note" : `${author}'s notes`}</p><p className="text-xs text-muted">Updated {formatDate(n.updatedAt)}</p></div>
          </Link>
          <div className="ml-auto flex flex-wrap gap-2">
            {n.problem.url && <a href={n.problem.url} target="_blank" rel="noreferrer" className="btn-secondary h-9 px-3 text-[13px]">{n.problem.source === "LEETCODE" ? "Solve on LeetCode" : "Open problem"} <ExternalLink className="size-3.5" /></a>}
            {n.myProblemId && <Link to={`/problems/${n.myProblemId}`} className="btn-secondary h-9 px-3 text-[13px]">{n.isOwner ? "Edit notes" : "Your notes"} <ArrowRight className="size-3.5" /></Link>}
          </div>
        </div>
      </section>
      <SharedNoteBody note={n.note} notes={n.notes} patterns={n.patterns} mistakes={n.mistakes} />
      {!me && (
        <section className="card flex flex-wrap items-center gap-4 border-primary/30 bg-primary-container/40 p-6">
          <div className="min-w-0 flex-1"><p className="font-semibold">Keep notes like these for every problem you solve</p><p className="text-[13px] text-ink-2">CodeAtlas syncs your LeetCode progress and brings problems back for revision before you forget them.</p></div>
          <Link to="/signup" className="btn-primary">Sign up free</Link>
        </section>
      )}
    </div>
  );
}

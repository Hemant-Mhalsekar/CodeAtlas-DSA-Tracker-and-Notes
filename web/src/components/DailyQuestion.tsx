import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CalendarCheck, CalendarPlus, CheckCircle2, ExternalLink, PlayCircle, Sparkles } from "lucide-react";
import { Link } from "react-router";
import { useDailyQuestion, useInvalidatePlanning } from "../hooks/queries";
import { api, errorMessage, type DailyQuestion } from "../lib/api";
import { localDay } from "../lib/dates";
import { DifficultyBadge, Spinner } from "./ui";

/** LeetCode's daily challenge, with one click to put it on today's plan. */
export function DailyQuestionCard() {
  const { data: q, isLoading } = useDailyQuestion();
  const qc = useQueryClient();
  const invalidatePlan = useInvalidatePlanning();
  const add = useMutation({
    mutationFn: async () => (await api.post<{ daily: DailyQuestion }>("/daily/plan", { today: localDay() })).data.daily,
    onSuccess: (d) => {
      qc.setQueryData(["daily", localDay()], d);
      invalidatePlan();
    },
  });
  if (isLoading || !q) return null; // LeetCode unreachable: just leave it out
  const done = q.solvedToday;
  return (
    <section className="card relative flex flex-wrap items-center gap-x-5 gap-y-3 overflow-hidden p-5">
      <div aria-hidden className="pointer-events-none absolute -left-10 -top-16 size-48 rounded-full bg-brand/10 blur-2xl" />
      <span className="relative grid size-11 shrink-0 place-items-center rounded-xl bg-primary-container text-primary"><Sparkles className="size-5" /></span>
      <div className="relative min-w-0 flex-1">
        <p className="text-xs font-medium uppercase tracking-wider text-muted">LeetCode daily · {new Date(q.date + "T00:00:00Z").toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" })}</p>
        <div className="mt-0.5 flex flex-wrap items-center gap-2">
          <a href={q.url} target="_blank" rel="noreferrer" className="truncate font-display text-[17px] font-semibold hover:text-primary">{q.frontendId}. {q.title}</a>
          <DifficultyBadge value={q.difficulty} />
          {q.topic && <span className="text-[12px] text-ink-2">{q.topic}</span>}
        </div>
        {done ? (
          <p className="mt-1 flex items-center gap-1.5 text-[13px] font-medium text-easy"><CheckCircle2 className="size-4" /> Solved today. Nice.</p>
        ) : q.solved ? (
          <p className="mt-1 text-[13px] text-ink-2">You've solved this before. {q.userProblemId && <Link to={`/problems/${q.userProblemId}`} className="font-medium text-primary hover:underline">See your note</Link>}</p>
        ) : null}
        {add.error && <p className="mt-1 text-[13px] text-hard">{errorMessage(add.error)}</p>}
      </div>
      <div className="relative flex flex-wrap gap-2">
        {q.videoUrl && <a href={q.videoUrl} target="_blank" rel="noreferrer" className="btn-ghost" title="NeetCode explanation"><PlayCircle className="size-4" /> Video</a>}
        {!done && (q.planned
          ? <span className="btn-secondary pointer-events-none text-easy"><CalendarCheck className="size-4" /> In today's plan</span>
          : <button className="btn-secondary" onClick={() => add.mutate()} disabled={add.isPending}>{add.isPending ? <Spinner /> : <CalendarPlus className="size-4" />} Add to today</button>)}
        <a href={q.url} target="_blank" rel="noreferrer" className="btn-primary">{done ? "Open" : "Solve"} <ExternalLink className="size-4" /></a>
      </div>
    </section>
  );
}

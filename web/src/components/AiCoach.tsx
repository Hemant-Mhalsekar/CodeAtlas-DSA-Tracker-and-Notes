import { clsx } from "clsx";
import { Brain, Lightbulb, Loader2, RefreshCw, Sparkles, Target } from "lucide-react";
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "../lib/api";
import { Markdown } from "../lib/markdown";

export interface AiStatus { enabled: boolean; limit: number; used: number; remaining: number }
interface AiAnswer extends AiStatus { content: string; cached: boolean; shared?: boolean }

export function useAiStatus() {
  return useQuery({ queryKey: ["ai", "status"], queryFn: async () => (await api.get<AiStatus>("/ai/status")).data, staleTime: 60_000 });
}

/** Asks one AI question and shows the answer, with "ask again" and the day's allowance. */
function useAsk(path: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: Record<string, unknown>) => (await api.post<AiAnswer>(path, body)).data,
    onSuccess: (data) => qc.setQueryData<AiStatus>(["ai", "status"], { enabled: data.enabled, limit: data.limit, used: data.used, remaining: data.remaining }),
  });
}

function Answer({ ask, onAgain }: { ask: ReturnType<typeof useAsk>; onAgain: () => void }) {
  if (ask.isPending) return <p className="flex items-center gap-2 py-6 text-[14px] text-ink-2"><Loader2 className="size-4 animate-spin" /> Thinking…</p>;
  if (ask.isError) return <p className="rounded-xl bg-hard-soft px-3 py-2.5 text-[13px] text-hard">{errorMessage(ask.error)}</p>;
  if (!ask.data) return null;
  return (
    <div className="animate-rise space-y-3">
      <div className="rounded-2xl border border-line bg-canvas p-4 text-[14px] leading-relaxed"><Markdown text={ask.data.content} /></div>
      <div className="flex items-center justify-between text-xs text-muted">
        <span>{ask.data.cached ? (ask.data.shared ? "Shared answer (someone asked this already) · free" : "Saved answer · free") : `${ask.data.remaining} of ${ask.data.limit} AI requests left today`}</span>
        <button className="inline-flex items-center gap-1 font-semibold text-primary hover:underline disabled:opacity-50" disabled={ask.data.remaining === 0} onClick={onAgain}>
          <RefreshCw className="size-3.5" /> Ask again
        </button>
      </div>
    </div>
  );
}

const MODES = [
  { id: "hint", label: "Hint", icon: Lightbulb },
  { id: "pattern", label: "Why this pattern?", icon: Target },
  { id: "review", label: "Review my notes", icon: Brain },
] as const;
type Mode = (typeof MODES)[number]["id"];

/** Hints, "why this pattern" and a review of the notes, for one problem. */
export function AiProblemCoach({ problemId }: { problemId: string }) {
  const status = useAiStatus();
  const [mode, setMode] = useState<Mode>("hint");
  const [level, setLevel] = useState<1 | 2 | 3>(1);
  const hint = useAsk(`/ai/problems/${problemId}/hint`);
  const pattern = useAsk(`/ai/problems/${problemId}/pattern`);
  const review = useAsk(`/ai/problems/${problemId}/review`);
  const current = { hint, pattern, review }[mode];

  if (status.data && !status.data.enabled) {
    return <p className="text-[14px] text-ink-2">AI helpers aren't switched on for this server yet.</p>;
  }
  const run = (refresh = false) => {
    if (mode === "hint") hint.mutate({ level, refresh });
    else current.mutate({ refresh });
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {MODES.map(({ id, label, icon: Icon }) => (
          <button key={id} onClick={() => setMode(id)} className={clsx("inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-semibold", mode === id ? "border-ink bg-ink text-canvas" : "border-line bg-surface hover:bg-canvas")}>
            <Icon className="size-4" /> {label}
          </button>
        ))}
      </div>
      <p className="text-[13px] text-ink-2">
        {mode === "hint" && "Stuck? Start with a small nudge; only take a bigger hint if you need it."}
        {mode === "pattern" && "Which pattern solves this, what in the problem gives it away, and how to spot it next time."}
        {mode === "review" && "Checks your approach and complexity, and points out gaps in your notes. Ask again after you edit them."}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {mode === "hint" && (
          <div className="flex rounded-xl bg-canvas p-1">
            {([1, 2, 3] as const).map((l) => (
              <button key={l} onClick={() => setLevel(l)} className={clsx("h-8 rounded-lg px-3 text-[13px] font-semibold", level === l ? "bg-surface text-ink shadow-sm" : "text-ink-2")}>
                {l === 1 ? "Nudge" : l === 2 ? "Bigger hint" : "Approach"}
              </button>
            ))}
          </div>
        )}
        <button className="btn-primary h-9 px-4 text-[13px]" disabled={current.isPending} onClick={() => run(false)}>
          <Sparkles className="size-4" /> {mode === "hint" ? "Get hint" : mode === "pattern" ? "Explain" : "Review"}
        </button>
      </div>
      <Answer ask={current} onAgain={() => run(true)} />
      {status.data && <p className="text-xs text-muted">Saved answers are free. New ones use your daily allowance ({status.data.remaining} of {status.data.limit} left).</p>}
    </div>
  );
}

/** Looks across every mistake you tagged and suggests habits to fix them. */
export function MistakeCoach() {
  const status = useAiStatus();
  const ask = useAsk("/ai/mistakes");
  if (!status.data?.enabled) return null;
  return (
    <section className="card p-6">
      <h2 className="flex items-center gap-2 font-semibold"><Brain className="size-4 text-primary" /> Mistake coach</h2>
      <p className="mt-1 text-[13px] text-ink-2">Looks at the mistakes you've tagged and suggests what to change.</p>
      <div className="mt-4 space-y-3">
        {!ask.data && !ask.isPending && <button className="btn-secondary h-9 w-full text-[13px]" onClick={() => ask.mutate({})}><Sparkles className="size-4" /> Coach me</button>}
        <Answer ask={ask} onAgain={() => ask.mutate({ refresh: true })} />
      </div>
    </section>
  );
}

export type SpokenNote = Partial<Record<"approach" | "timeComplexity" | "timeNote" | "spaceComplexity" | "spaceNote" | "insights" | "pitfalls", string>>;

/** Sends what the user said to the server, which organises it into note fields. */
export function useVoiceToNotes(problemId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (transcript: string) =>
      (await api.post<AiStatus & { note: SpokenNote }>(`/ai/problems/${problemId}/voice-notes`, { transcript })).data,
    onSuccess: (data) => qc.setQueryData<AiStatus>(["ai", "status"], { enabled: data.enabled, limit: data.limit, used: data.used, remaining: data.remaining }),
  });
}

/**
 * Adds generated text to a note field: fills it if empty, otherwise adds it below what's there.
 * Short fields (like a complexity) that already have a value keep it.
 */
export function mergeNoteField(current: string | undefined, added: string, short = false) {
  const now = (current ?? "").trim();
  if (!now) return added.trim();
  if (short || now.includes(added.trim())) return now;
  return `${now}\n\n${added.trim()}`;
}

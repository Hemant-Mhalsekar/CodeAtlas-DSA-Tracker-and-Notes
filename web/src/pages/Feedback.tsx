import { clsx } from "clsx";
import { Bug, CheckCircle2, HelpCircle, Lightbulb, Loader2, MessageSquareReply, Send, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { EmptyState, Skeleton } from "../components/ui";
import { useMe } from "../hooks/queries";
import { api, errorMessage } from "../lib/api";
import { formatDate, timeAgo } from "../lib/format";

export type FeedbackKind = "BUG" | "IDEA" | "QUESTION";
export type FeedbackStatus = "OPEN" | "PLANNED" | "IN_PROGRESS" | "DONE" | "WONT_DO";
interface Report { id: string; kind: FeedbackKind; title: string; body: string; page: string | null; platform: string; status: FeedbackStatus; reply: string | null; repliedAt: string | null; seenByUser: boolean; createdAt: string }

export const KINDS: { id: FeedbackKind; label: string; icon: typeof Bug; hint: string; placeholder: string }[] = [
  { id: "BUG", label: "Something's broken", icon: Bug, hint: "What happened, what you expected, and the steps to make it happen again.", placeholder: "1. Open a problem\n2. Press Voice note\n3. It stops after a few seconds\n\nI expected it to keep listening." },
  { id: "IDEA", label: "An idea", icon: Lightbulb, hint: "What would you like CodeAtlas to do, and what would it help you with?", placeholder: "It would help if the planner could…" },
  { id: "QUESTION", label: "A question", icon: HelpCircle, hint: "Ask anything about using CodeAtlas.", placeholder: "How do I…" },
];
export const STATUS: Record<FeedbackStatus, { label: string; className: string }> = {
  OPEN: { label: "Received", className: "bg-canvas text-ink-2" },
  PLANNED: { label: "Planned", className: "bg-primary-container text-primary" },
  IN_PROGRESS: { label: "Being worked on", className: "bg-medium-soft text-medium" },
  DONE: { label: "Done", className: "bg-easy-soft text-easy" },
  WONT_DO: { label: "Not planned", className: "bg-canvas text-muted" },
};

export function useFeedback() {
  const { data: me } = useMe();
  return useQuery({
    queryKey: ["feedback"],
    queryFn: async () => (await api.get<{ items: Report[]; unread: number }>("/feedback")).data,
    enabled: Boolean(me && !me.isDemo),
    staleTime: 5 * 60_000,
  });
}

/** Report a bug, suggest an idea or ask a question, and follow what happens to it. */
export function FeedbackPage() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const list = useFeedback();
  const [kind, setKind] = useState<FeedbackKind>("BUG");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [sent, setSent] = useState(false);
  const page = new URLSearchParams(location.search).get("from") ?? undefined;

  const send = useMutation({
    mutationFn: () => api.post("/feedback", { kind, title, body, page }),
    onSuccess: () => {
      setTitle("");
      setBody("");
      setSent(true);
      void qc.invalidateQueries({ queryKey: ["feedback"] });
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.delete(`/feedback/${id}`),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["feedback"] }),
  });
  // Opening the page counts as reading the replies.
  const unread = list.data?.unread ?? 0;
  useEffect(() => {
    if (unread > 0) {
      const t = setTimeout(() => void api.post("/feedback/seen").then(() => qc.setQueryData(["feedback"], (d: { items: Report[]; unread: number } | undefined) => d && { ...d, unread: 0 })), 1500);
      return () => clearTimeout(t);
    }
  }, [unread, qc]);

  const current = KINDS.find((k) => k.id === kind)!;
  if (me?.isDemo) {
    return <EmptyState icon={<Send className="size-5" />} title="Feedback needs an account" body="Sign up (it's free) to report bugs or suggest ideas." />;
  }
  return (
    <>
      <div className="mb-7">
        <h1 className="text-[28px] font-bold tracking-tight">Feedback</h1>
        <p className="mt-1 text-ink-2">Found a bug, have an idea, or stuck on something? Tell us here, and you'll see the reply on this page.</p>
      </div>
      <div className="grid gap-6 lg:grid-cols-5">
        <section className="card space-y-5 p-6 lg:col-span-2">
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="What kind of feedback">
            {KINDS.map((k) => (
              <button key={k.id} role="radio" aria-checked={kind === k.id} onClick={() => { setKind(k.id); setSent(false); }}
                className={clsx("flex flex-col items-center gap-1.5 rounded-2xl border px-2 py-3 text-center text-[12.5px] font-medium transition-colors", kind === k.id ? "border-primary bg-primary-container text-primary" : "border-line text-ink-2 hover:border-line-strong")}>
                <k.icon className="size-5" /> {k.label}
              </button>
            ))}
          </div>
          <label className="block">
            <span className="mb-1.5 block text-[13px] font-medium">Title</span>
            <input className="input w-full" maxLength={120} value={title} onChange={(e) => { setTitle(e.target.value); setSent(false); }}
              placeholder={kind === "BUG" ? "Voice note stops after a few seconds" : kind === "IDEA" ? "Remind me about overdue revisions" : "How do streaks work?"} />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-[13px] font-medium">Details</span>
            <span className="mb-1.5 block text-xs text-ink-2">{current.hint}</span>
            <textarea className="input min-h-40 w-full" maxLength={4000} value={body} onChange={(e) => { setBody(e.target.value); setSent(false); }} placeholder={current.placeholder} />
          </label>
          {(title.trim().length < 3 || body.trim().length < 3) && (title || body) && (
            <p className="text-xs text-ink-2">{title.trim().length < 3 ? "Add a title of at least 3 characters." : "Add a few words in Details."}</p>
          )}
          <button className="btn-primary h-11 w-full" disabled={send.isPending || title.trim().length < 3 || body.trim().length < 3} onClick={() => send.mutate()}>
            {send.isPending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Send
          </button>
          {send.isError && <p className="text-[13px] text-hard">{errorMessage(send.error)}</p>}
          {sent && <p className="flex items-center gap-2 rounded-lg bg-easy-soft px-3 py-2 text-[13px] text-easy"><CheckCircle2 className="size-4" /> Thanks! You'll see updates and replies below.</p>}
          <p className="text-xs text-muted">Please don't include passwords or other private details.</p>
        </section>

        <section className="lg:col-span-3">
          <h2 className="mb-3 text-lg font-semibold">Your reports</h2>
          {!list.data ? <Skeleton className="h-40" /> : list.data.items.length === 0 ? (
            <div className="card p-6 text-[13px] text-muted">Nothing sent yet.</div>
          ) : (
            <ul className="space-y-3">
              {list.data.items.map((r) => {
                const k = KINDS.find((x) => x.id === r.kind)!;
                return (
                  <li key={r.id} className={clsx("card p-5", !r.seenByUser && "ring-2 ring-primary/40")}>
                    <div className="flex items-start gap-3">
                      <k.icon className="mt-0.5 size-4 shrink-0 text-ink-2" />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold">{r.title}</p>
                          <span className={clsx("rounded-full px-2 py-0.5 text-[11px] font-medium", STATUS[r.status].className)}>{STATUS[r.status].label}</span>
                          {!r.seenByUser && <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] font-medium text-white">New</span>}
                        </div>
                        <p className="mt-1 line-clamp-3 whitespace-pre-wrap text-[13px] text-ink-2">{r.body}</p>
                        {r.reply && (
                          <div className="mt-3 rounded-xl bg-canvas p-3 text-[13px]">
                            <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-primary"><MessageSquareReply className="size-3.5" /> Reply from CodeAtlas{r.repliedAt && <span className="font-normal text-muted">· {timeAgo(r.repliedAt)}</span>}</p>
                            <p className="whitespace-pre-wrap">{r.reply}</p>
                          </div>
                        )}
                        <p className="mt-2 text-xs text-muted">Sent {formatDate(r.createdAt)}{r.platform !== "web" && ` from the ${r.platform === "android" ? "Android app" : r.platform}`}</p>
                      </div>
                      <button className="text-muted hover:text-hard" aria-label="Delete this report" disabled={remove.isPending}
                        onClick={() => { if (window.confirm("Delete this report?")) remove.mutate(r.id); }}><Trash2 className="size-4" /></button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

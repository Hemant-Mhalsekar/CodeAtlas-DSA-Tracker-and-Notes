import { clsx } from "clsx";
import { AlertTriangle, Building2, ArrowLeft, BookOpenCheck, CalendarClock, Layers, PlayCircle, Search as SearchIcon, Check, ChevronRight, Cloud, CloudOff, ExternalLink, Lightbulb, Loader2, Mic, MicOff, Plus, Sparkles, Star, Timer, CalendarPlus, X, Lock, Users, Globe, Copy } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Avatar, DifficultyBadge, EmptyState, Modal, Skeleton } from "../components/ui";
import { keys, useFriendNotes, useInvalidatePlanning, useInvalidateProgress, useProblem, useProblemLearning, useScheduleRevision } from "../hooks/queries";
import { cleanTranscript, useVoice } from "../hooks/useVoice";
import { api, errorMessage, type ProblemDetail, type ProblemStatus, type ShareMode, type StructuredNote } from "../lib/api";
import { formatDate, intervalLabel, MISTAKE_PRESETS, problemLabel, relativeDay, statusLabel } from "../lib/format";
import { Markdown } from "../lib/markdown";
import { AiProblemCoach, mergeNoteField, useVoiceToNotes, type SpokenNote } from "../components/AiCoach";
import { CodeEditor, guessedLabel } from "../lib/code";
import { localDay } from "../lib/dates";

type FieldKey = keyof StructuredNote | "notes";
type SaveState = "saved" | "dirty" | "saving" | "error";

interface Draft {
  note: StructuredNote;
  notes: string;
  mistakes: string[];
  patterns: string[];
}

const toDraft = (p: ProblemDetail): Draft => ({ note: { ...p.note }, notes: p.notes ?? "", mistakes: [...p.mistakes], patterns: [...p.patterns] });

/** Keeps a local draft and saves changes ~1s after typing stops. */
function useAutosave(problem: ProblemDetail) {
  const qc = useQueryClient();
  const invalidate = useInvalidateProgress();
  const [draft, setDraft] = useState<Draft>(() => toDraft(problem));
  const [state, setState] = useState<SaveState>("saved");
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef<Partial<{ note: StructuredNote; notes: string | null; mistakes: string[]; patterns: string[] }>>({});
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    const body = pending.current;
    if (!Object.keys(body).length) return;
    pending.current = {};
    setState("saving");
    try {
      const { data } = await api.patch<ProblemDetail>(`/problems/${problem.id}`, body);
      qc.setQueryData<ProblemDetail>(keys.problem(problem.id), (old) => (old ? { ...old, ...data } : old));
      setSavedAt(new Date());
      setError(null);
      setState(Object.keys(pending.current).length ? "dirty" : "saved");
      invalidate();
    } catch (e) {
      // Put the failed changes back so the next attempt includes them.
      pending.current = { ...body, ...pending.current, note: { ...body.note, ...pending.current.note } };
      setError(errorMessage(e));
      setState("error");
    }
  }, [problem.id, qc, invalidate]);

  const queue = useCallback((patch: typeof pending.current) => {
    pending.current = { ...pending.current, ...patch, ...(patch.note ? { note: { ...pending.current.note, ...patch.note } } : {}) };
    setState("dirty");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 900);
  }, [flush]);

  // Save on leaving the page (or switching problems). Uses a ref so it runs only on unmount.
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => {
    const onUnload = (e: BeforeUnloadEvent) => {
      if (Object.keys(pending.current).length) {
        void flushRef.current();
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", onUnload);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      void flushRef.current();
    };
  }, []);

  const setField = (key: FieldKey, value: string) => {
    if (key === "notes") {
      setDraft((d) => ({ ...d, notes: value }));
      queue({ notes: value.trim() ? value : null });
    } else {
      setDraft((d) => ({ ...d, note: { ...d.note, [key]: value } }));
      queue({ note: { [key]: value } });
    }
  };
  const setList = (key: "mistakes" | "patterns", value: string[]) => {
    setDraft((d) => ({ ...d, [key]: value }));
    queue({ [key]: value });
  };

  return { draft, setField, setList, state, savedAt, error, flush };
}

function useNow(intervalMs = 15000) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

function SaveIndicator({ state, savedAt, error, onRetry }: { state: SaveState; savedAt: Date | null; error: string | null; onRetry: () => void }) {
  const now = useNow();
  if (state === "saving") return <span className="flex items-center gap-1.5 text-xs text-ink-2"><Loader2 className="size-3.5 animate-spin" /> Saving…</span>;
  if (state === "dirty") return <span className="flex items-center gap-1.5 text-xs text-muted"><Cloud className="size-3.5" /> Unsaved changes</span>;
  if (state === "error") return <button onClick={onRetry} className="flex items-center gap-1.5 text-xs text-hard" title={error ?? ""}><CloudOff className="size-3.5" /> Not saved. Retry</button>;
  if (!savedAt) return <span className="flex items-center gap-1.5 text-xs text-muted"><Check className="size-3.5" /> All changes saved</span>;
  const s = Math.max(1, Math.round((now - savedAt.getTime()) / 1000));
  return <span className="flex items-center gap-1.5 text-xs text-easy"><Check className="size-3.5" /> Saved {s < 60 ? `${s}s` : `${Math.round(s / 60)}m`} ago</span>;
}

/** Shows rendered Markdown; click to edit in place. */
function NoteBlock({ value, placeholder, onChange, onFocus, mono, rows = 3, className, renderAs = "markdown", label }: {
  value: string;
  placeholder: string;
  onChange: (v: string) => void;
  onFocus: () => void;
  mono?: boolean;
  rows?: number;
  className?: string;
  renderAs?: "markdown" | "plain";
  label: string;
}) {
  const [editing, setEditing] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const resize = () => {
    const el = ref.current;
    if (el) {
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight + 2}px`;
    }
  };
  useEffect(() => {
    if (editing) {
      resize();
      ref.current?.focus();
    }
  }, [editing]);
  useEffect(resize, [value]);

  if (editing || !value.trim()) {
    return (
      <textarea
        ref={ref}
        aria-label={label}
        value={value}
        rows={rows}
        placeholder={placeholder}
        onFocus={() => {
          setEditing(true);
          onFocus();
        }}
        onBlur={() => setEditing(false)}
        onChange={(e) => onChange(e.target.value)}
        className={clsx(
          "block w-full resize-none rounded-xl border border-transparent bg-transparent px-3 py-2 -mx-3 leading-relaxed text-ink-2 placeholder:text-muted/80 hover:border-line focus:border-primary focus:bg-surface focus:outline-none focus:ring-2 focus:ring-primary/15",
          mono && "font-mono text-[13px]",
          className,
        )}
      />
    );
  }
  return (
    <div
      role="button"
      tabIndex={0}
      aria-label={`Edit ${label}`}
      onClick={() => setEditing(true)}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setEditing(true))}
      className={clsx("-mx-3 cursor-text rounded-xl border border-transparent px-3 py-2 leading-relaxed text-ink-2 hover:border-line", mono && "font-mono text-[13px]", className)}
    >
      {renderAs === "plain" ? <span className="whitespace-pre-wrap">{value}</span> : <Markdown text={value} />}
    </div>
  );
}

function TagEditor({ values, onChange, placeholder, presets = [], tone = "primary", label }: {
  values: string[];
  onChange: (v: string[]) => void;
  placeholder: string;
  presets?: string[];
  tone?: "primary" | "hard";
  label: string;
}) {
  const [adding, setAdding] = useState("");
  const toggle = (t: string) => onChange(values.includes(t) ? values.filter((v) => v !== t) : [...values, t]);
  const add = () => {
    const t = adding.trim();
    if (t && !values.includes(t)) onChange([...values, t]);
    setAdding("");
  };
  const all = [...new Set([...presets, ...values])];
  const on = tone === "hard" ? "border-hard/30 bg-hard-soft text-hard" : "border-brand-soft bg-primary-container text-on-primary-container";
  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={label}>
      {all.map((t) => (
        <button key={t} type="button" onClick={() => toggle(t)} aria-pressed={values.includes(t)}
          className={clsx("inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium transition-colors", values.includes(t) ? on : "border-line bg-canvas text-ink-2 hover:bg-line/60")}>
          {t}{values.includes(t) && !presets.includes(t) && <X className="size-3" />}
        </button>
      ))}
      <span className="inline-flex items-center rounded-full border border-dashed border-line-strong pl-2.5">
        <Plus className="size-3 text-muted" />
        <input value={adding} onChange={(e) => setAdding(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), add())} onBlur={add}
          placeholder={placeholder} aria-label={placeholder} className="w-28 bg-transparent px-1.5 py-1 text-xs outline-none placeholder:text-muted" />
      </span>
    </div>
  );
}

function Section({ title, icon, children, action }: { title: string; icon?: ReactNode; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-lg font-semibold">{icon}{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

const LANGUAGES = ["Python", "Java", "C++", "JavaScript", "TypeScript", "Go", "C#", "Kotlin", "Swift", "Rust", "C", "SQL"];

function PlanButtons({ p }: { p: ProblemDetail }) {
  const invalidate = useInvalidatePlanning();
  const [state, setState] = useState<"idle" | "busy" | "added" | "error">("idle");
  const label = problemLabel(p.problem);
  const addToday = async () => {
    setState("busy");
    try {
      await api.post("/plan", { date: localDay(), kind: "PROBLEM", title: p.problem.title, ...(/^[a-z0-9-]+$/.test(p.problem.slug) ? { problemSlug: p.problem.slug } : {}) });
      invalidate();
      setState("added");
    } catch {
      setState("error");
    }
  };
  return (
    <>
      <Link to={`/focus?problem=${p.id}&label=${encodeURIComponent(label)}`} className="btn-secondary h-9 px-3 text-[13px]"><Timer className="size-4" /> Focus</Link>
      <button className="btn-secondary h-9 px-3 text-[13px]" disabled={state === "busy" || state === "added"} onClick={() => void addToday()}>
        {state === "added" ? <><Check className="size-4 text-easy" /> In today's plan</> : <><CalendarPlus className="size-4" /> {state === "error" ? "Retry add to plan" : "Add to today"}</>}
      </button>
    </>
  );
}

const SHARE_OPTIONS = [
  { mode: "PRIVATE" as const, icon: Lock, label: "Private", body: "Only you can see these notes." },
  { mode: "FRIENDS" as const, icon: Users, label: "Friends", body: "Your friends can read them, here and from the link." },
  { mode: "PUBLIC" as const, icon: Globe, label: "Anyone with the link", body: "Read-only; also listed on your public profile." },
];

function ShareButton({ p }: { p: ProblemDetail }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const link = p.shareToken ? `${window.location.origin}/n/${p.shareToken}` : "";
  const setMode = async (mode: ShareMode) => {
    setBusy(true);
    setError(null);
    try {
      const { data } = await api.put<ProblemDetail>(`/problems/${p.id}/share`, { mode });
      qc.setQueryData(keys.problem(p.id), (old: ProblemDetail | undefined) => (old ? { ...old, shareMode: data.shareMode, shareToken: data.shareToken } : old));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard blocked; the link is visible to copy by hand
    }
  };
  const Icon = SHARE_OPTIONS.find((o) => o.mode === p.shareMode)!.icon;
  return (
    <>
      <button className={clsx("btn-secondary h-9 px-3 text-[13px]", p.shareMode !== "PRIVATE" && "border-primary/40 text-primary")} onClick={() => setOpen(true)}>
        <Icon className="size-4" /> {p.shareMode === "PRIVATE" ? "Share" : "Shared"}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Share your notes" footer={<button className="btn-primary" onClick={() => setOpen(false)}>Done</button>}>
        <div className="space-y-2" role="radiogroup" aria-label="Who can see these notes">
          {SHARE_OPTIONS.map((o) => (
            <button key={o.mode} role="radio" aria-checked={p.shareMode === o.mode} disabled={busy} onClick={() => void setMode(o.mode)}
              className={clsx("flex w-full items-start gap-3 rounded-xl border p-3 text-left", p.shareMode === o.mode ? "border-primary bg-primary-container/50" : "border-line hover:border-primary/50")}>
              <o.icon className={clsx("mt-0.5 size-4", p.shareMode === o.mode ? "text-primary" : "text-ink-2")} />
              <span className="min-w-0 flex-1"><span className="block text-[13px] font-semibold">{o.label}</span><span className="block text-xs text-ink-2">{o.body}</span></span>
              {p.shareMode === o.mode && <Check className="size-4 text-primary" />}
            </button>
          ))}
        </div>
        {p.shareMode !== "PRIVATE" && link && (
          <div className="mt-4">
            <p className="label">Link</p>
            <div className="flex gap-2">
              <input className="input text-[13px]" readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Share link" />
              <button className="btn-secondary shrink-0" onClick={() => void copy()}>{copied ? <><Check className="size-4 text-easy" /> Copied</> : <><Copy className="size-4" /> Copy</>}</button>
            </div>
            <p className="mt-2 text-xs text-ink-2">{p.shareMode === "FRIENDS" ? "People need to be your friends and logged in to open it." : "Anyone with the link can read it, no account needed."} Your revision history stays private.</p>
          </div>
        )}
        {error && <p className="mt-3 text-[13px] text-hard">{error}</p>}
      </Modal>
    </>
  );
}

function FriendNotesPanel({ id }: { id: string }) {
  const { data } = useFriendNotes(id);
  if (!data?.length) return null;
  return (
    <section className="card p-5">
      <h2 className="flex items-center gap-2 font-semibold"><Users className="size-4 text-primary" /> Friends' notes</h2>
      <ul className="mt-3 space-y-3">
        {data.map((n) => (
          <li key={n.token}>
            <Link to={`/n/${n.token}`} className="block rounded-xl border border-line p-3 hover:border-primary/50">
              <div className="flex items-center gap-2">
                <Avatar name={n.author.displayName ?? n.author.username} src={n.author.avatarUrl} size={24} />
                <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">{n.author.displayName ?? n.author.username}</span>
                {n.complexity && <span className="shrink-0 font-mono text-[11px] text-ink-2">{n.complexity}</span>}
              </div>
              {n.excerpt && <p className="mt-1.5 line-clamp-2 text-xs text-ink-2">{n.excerpt}</p>}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function RevisionPanel({ p }: { p: ProblemDetail }) {
  const navigate = useNavigate();
  const sched = useScheduleRevision();
  const due = p.nextReviewAt && new Date(p.nextReviewAt) <= new Date();
  const pill = !p.nextReviewAt
    ? <span className="rounded-full bg-canvas px-2.5 py-0.5 text-xs font-medium text-muted">Not scheduled</span>
    : due
      ? <span className="rounded-full bg-medium-soft px-2.5 py-0.5 text-xs font-medium text-medium">Due today</span>
      : <span className="rounded-full bg-easy-soft px-2.5 py-0.5 text-xs font-medium text-easy">Scheduled</span>;
  const ratingLabel = { HARD: "Hard", OK: "OK", EASY: "Easy" } as const;
  return (
    <section className="card p-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Revision</h2>
        {pill}
      </div>
      <dl className="mt-4 space-y-2.5 text-[13px]">
        <div className="flex justify-between"><dt className="text-ink-2">Last revised</dt><dd className="font-medium">{p.lastReviewedAt ? formatDate(p.lastReviewedAt) : "Never"}</dd></div>
        <div className="flex justify-between"><dt className="text-ink-2">Next review</dt><dd className={clsx("font-medium", due && "text-primary")}>{p.nextReviewAt ? `${relativeDay(p.nextReviewAt)[0].toUpperCase()}${relativeDay(p.nextReviewAt).slice(1)}` : "—"}</dd></div>
        <div className="flex justify-between"><dt className="text-ink-2">Times revised</dt><dd className="font-medium">{p.reviewCount}</dd></div>
      </dl>
      {p.reviews.length > 0 && (
        <div className="mt-4 border-t border-line pt-4">
          <p className="mb-2 text-xs text-muted">History</p>
          <ul className="space-y-1.5 text-[13px]">
            {p.reviews.slice(0, 5).map((r) => (
              <li key={r.id} className="flex justify-between"><span className="text-ink-2">{formatDate(r.reviewedAt)}</span><span>Rated {ratingLabel[r.rating]} ({intervalLabel(r.intervalDays)})</span></li>
            ))}
          </ul>
        </div>
      )}
      <div className="mt-5 space-y-2">
        {p.nextReviewAt ? (
          <>
            <button className="btn-primary w-full" onClick={() => navigate(`/revision/session?id=${p.id}`)}>Revise now</button>
            <button className="btn-ghost w-full text-[13px]" onClick={() => sched.mutate({ id: p.id, remove: true })} disabled={sched.isPending}>Remove from revision</button>
          </>
        ) : (
          <button className="btn-primary w-full" onClick={() => sched.mutate({ id: p.id })} disabled={sched.isPending}>
            <CalendarClock className="size-4" /> Add to revision
          </button>
        )}
      </div>
    </section>
  );
}

interface VoiceNote { id: string; durationMs: number; createdAt: string }

/** Voice notes recorded in the phone app: play them here, or delete them. */
function VoiceNotesPanel({ id }: { id: string }) {
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ["voice", id],
    queryFn: async () => (await api.get<{ items: VoiceNote[] }>("/voice", { params: { problem: id } })).data.items,
  });
  const remove = useMutation({
    mutationFn: (noteId: string) => api.delete(`/voice/${noteId}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["voice", id] }),
  });
  if (!data?.length) return null;
  const clock = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;
  return (
    <section className="card p-6">
      <h2 className="flex items-center gap-2 text-lg font-semibold"><Mic className="size-[18px] text-primary" /> Voice notes</h2>
      <p className="mt-1 text-xs text-muted">Recorded in the phone app.</p>
      <ul className="mt-4 space-y-3">
        {data.map((v) => (
          <li key={v.id} className="space-y-1.5">
            <div className="flex items-center justify-between text-[13px]">
              <span className="font-medium">{clock(v.durationMs)} · {relativeDay(v.createdAt)}</span>
              <button
                className="text-xs text-muted hover:text-hard"
                disabled={remove.isPending}
                onClick={() => { if (window.confirm("Delete this voice note? It can't be brought back.")) remove.mutate(v.id); }}
              >
                Delete
              </button>
            </div>
            <audio controls preload="none" className="h-9 w-full" src={`/api/voice/${v.id}/audio`} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Hints, "why this pattern" and a review of the notes, powered by the server's AI. */
function AiCoachModal({ open, onClose, problemId }: { open: boolean; onClose: () => void; problemId: string }) {
  return (
    <Modal open={open} onClose={onClose} title="AI coach">
      <AiProblemCoach problemId={problemId} />
    </Modal>
  );
}

function LearnPanel({ p }: { p: ProblemDetail }) {
  const { data } = useProblemLearning(p.id);
  if (!data) return null;
  return (
    <section className="card p-6">
      <h2 className="flex items-center gap-2 text-lg font-semibold"><BookOpenCheck className="size-[18px] text-primary" /> Learn</h2>
      {data.topics.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 text-xs text-ink-2">Pattern{data.topics.length > 1 ? "s" : ""}</p>
          <div className="flex flex-wrap gap-2">{data.topics.map((t) => <Link key={t.id} to="/skill-map" className="rounded-full bg-primary-container px-3 py-1 text-xs font-medium text-on-primary-container hover:bg-surface-2">{t.name}</Link>)}</div>
          {data.topics.some((t) => t.prereqs.length) && (
            <p className="mt-2 text-xs text-ink-2">Builds on: {[...new Set(data.topics.flatMap((t) => t.prereqs.map((x) => x.name)))].join(", ")}</p>
          )}
        </div>
      )}
      <ul className="mt-4 space-y-2 border-t border-line pt-4">
        {data.video && <li><a href={data.video.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-[13px] font-medium text-primary hover:underline"><PlayCircle className="size-4 shrink-0 text-hard" /><span className="truncate">{data.video.title}</span></a></li>}
        {data.links.map((l) => (
          <li key={l.url}><a href={l.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-[13px] font-medium text-primary hover:underline">{l.title.startsWith("Official") ? <BookOpenCheck className="size-4 shrink-0" /> : <SearchIcon className="size-4 shrink-0" />}<span className="truncate">{l.title}</span></a></li>
        ))}
      </ul>
      {data.inSheets.length > 0 && (
        <p className="mt-4 flex items-center gap-2 border-t border-line pt-4 text-xs text-ink-2"><Layers className="size-4" /> In {data.inSheets.map((s, i) => <span key={s.id}>{i > 0 && " and "}<Link to={`/sheets/${s.id}`} className="font-medium text-ink hover:underline">{s.name}</Link></span>)}</p>
      )}
      {Boolean(data.companies?.length) && (
        <div className="mt-4 border-t border-line pt-4">
          <p className="mb-2 flex items-center gap-2 text-xs text-ink-2"><Building2 className="size-4" /> Asked at</p>
          <div className="flex flex-wrap gap-1.5">
            {data.companies!.map((c) => <Link key={c.id} to={`/companies/${c.id}`} className="rounded-full bg-canvas px-2.5 py-1 text-[12px] font-medium text-ink-2 hover:bg-primary-container hover:text-on-primary-container">{c.name}</Link>)}
          </div>
        </div>
      )}
    </section>
  );
}

function Editor({ p }: { p: ProblemDetail }) {
  const { draft, setField, setList, state, savedAt, error, flush } = useAutosave(p);
  const [aiOpen, setAiOpen] = useState(false);
  const invalidate = useInvalidateProgress();
  const [target, setTarget] = useState<FieldKey>("approach");
  const targetRef = useRef(target);
  targetRef.current = target;
  const draftRef = useRef(draft);
  draftRef.current = draft;

  // Speak, then turn what you said into notes (or add it as it is).
  const [spoken, setSpoken] = useState("");
  const voice = useVoice((phrase) => setSpoken((s) => (s ? `${s} ${phrase}` : phrase)));
  const toNotes = useVoiceToNotes(p.id);
  const [filled, setFilled] = useState<string[] | null>(null);

  const applySpoken = (note: SpokenNote) => {
    const names: string[] = [];
    for (const [key, value] of Object.entries(note) as [keyof SpokenNote, string][]) {
      if (!value?.trim()) continue;
      const short = key === "timeComplexity" || key === "spaceComplexity";
      const before = draftRef.current.note[key];
      const after = mergeNoteField(before, value, short);
      if (after !== (before ?? "")) {
        setField(key, after);
        draftRef.current = { ...draftRef.current, note: { ...draftRef.current.note, [key]: after } };
        names.push(targetNames[key]);
      }
    }
    setFilled([...new Set(names)]);
    setSpoken("");
  };
  const addAsIs = () => {
    const key = targetRef.current;
    const current = key === "notes" ? draftRef.current.notes : (draftRef.current.note[key] ?? "");
    setField(key, mergeNoteField(current, spoken.trim()));
    setFilled([targetNames[key]]);
    setSpoken("");
  };

  const n = draft.note;
  const field = (key: FieldKey) => ({
    value: key === "notes" ? draft.notes : (n[key] ?? ""),
    onChange: (v: string) => setField(key, v),
    onFocus: () => setTarget(key),
  });
  const targetNames: Record<FieldKey, string> = {
    approach: "Approach", timeComplexity: "Time complexity", timeNote: "Time complexity", spaceComplexity: "Space complexity", spaceNote: "Space complexity",
    insights: "Key insights", pitfalls: "Pitfalls", code: "Code", codeLanguage: "Code", notes: "Quick notes",
  };

  const patch = async (body: object) => {
    await api.patch(`/problems/${p.id}`, body);
    invalidate();
  };

  return (
    <>
      <div className="sticky top-16 z-10 -mx-4 mb-6 flex items-center gap-3 border-b border-line bg-canvas/90 px-4 py-3 backdrop-blur sm:-mx-7 sm:px-7">
        <Link to="/problems" className="flex items-center gap-1.5 text-[13px] text-ink-2 hover:text-ink"><ArrowLeft className="size-4" /> Problems</Link>
        <ChevronRight className="size-3.5 text-muted" />
        <span className="min-w-0 truncate text-[13px] font-medium">{problemLabel(p.problem)}</span>
        <div className="ml-auto shrink-0 whitespace-nowrap"><SaveIndicator state={state} savedAt={savedAt} error={error} onRetry={() => void flush()} /></div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="min-w-0 space-y-6 lg:col-span-8">
          <section className="card p-6">
            <div className="flex flex-wrap items-center gap-2">
              <DifficultyBadge value={p.problem.difficulty} />
              {p.problem.tags.map((t) => <span key={t} className="rounded-full bg-canvas px-2.5 py-0.5 text-xs text-ink-2">{t}</span>)}
            </div>
            <h1 className="mt-3 text-[26px] font-bold leading-tight tracking-tight">{problemLabel(p.problem)}</h1>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button className="btn-secondary h-9 px-3" aria-pressed={p.favorite} aria-label={p.favorite ? "Remove from favorites" : "Add to favorites"} onClick={() => void patch({ favorite: !p.favorite })}>
                <Star className={clsx("size-4", p.favorite ? "fill-brand text-brand" : "text-muted")} />
              </button>
              {p.problem.url && <a href={p.problem.url} target="_blank" rel="noreferrer" className="btn-secondary h-9 px-3 text-[13px]">{p.problem.source === "LEETCODE" ? "LeetCode" : "Open"} <ExternalLink className="size-3.5" /></a>}
              <select className="input h-9 w-auto pr-8 text-[13px]" value={p.status} aria-label="Status" onChange={(e) => void patch({ status: e.target.value as ProblemStatus })}>
                {(Object.keys(statusLabel) as ProblemStatus[]).map((s) => <option key={s} value={s}>{statusLabel[s]}</option>)}
              </select>
              <PlanButtons p={p} />
              <ShareButton p={p} />
              <span className="ml-auto text-xs text-muted">{p.solvedAt ? `Solved ${formatDate(p.solvedAt)}` : "Solve date unknown"}</span>
            </div>
            <div className="mt-5 border-t border-line pt-4">
              <p className="mb-2 text-xs font-medium text-ink-2">Patterns</p>
              <TagEditor label="Patterns" values={draft.patterns} onChange={(v) => setList("patterns", v)} placeholder="Add pattern" />
            </div>
          </section>

          <section className="card space-y-7 p-6">
            <div className="flex flex-wrap items-center gap-2 border-b border-line pb-4">
              {voice.supported ? (
                <button
                  className={clsx("btn h-9 px-3 text-[13px]", voice.listening ? "bg-hard text-white hover:bg-hard/90" : "bg-primary-container text-on-primary-container hover:bg-surface-2")}
                  onClick={() => (voice.listening ? voice.stop() : (setFilled(null), void voice.start()))}
                  aria-pressed={voice.listening}
                  disabled={toNotes.isPending}
                >
                  {voice.listening ? <MicOff className="size-4" /> : <Mic className="size-4" />}
                  {voice.listening ? "Stop" : "Voice note"}
                </button>
              ) : (
                <span className="btn h-9 cursor-not-allowed bg-canvas px-3 text-[13px] text-muted" title="Voice notes need Chrome or Edge"><MicOff className="size-4" /> Voice note</span>
              )}
              <button className="btn h-9 bg-primary-container px-3 text-[13px] text-on-primary-container hover:bg-surface-2" onClick={() => setAiOpen(true)}>
                <Sparkles className="size-4" /> AI coach
              </button>
              <span className="text-xs text-ink-2">
                {voice.listening ? "Listening… explain your approach, complexity and edge cases. Press Stop when you're done." : "Explain your solution out loud and CodeAtlas writes the notes."}
              </span>
              <span className="ml-auto text-xs text-muted">Markdown supported</span>
              {voice.error && <p className="w-full rounded-lg bg-hard-soft px-3 py-2 text-[13px] text-hard">{voice.error}</p>}
              {(voice.listening || spoken) && (
                <div className="w-full space-y-3 rounded-2xl border border-line bg-canvas p-4">
                  {voice.listening ? (
                    <p className="min-h-6 text-[14px] leading-relaxed">
                      {spoken || (!voice.interim && <span className="text-muted">Start talking…</span>)}{" "}
                      {voice.interim && <span className="italic text-ink-2">{cleanTranscript(voice.interim)}…</span>}
                    </p>
                  ) : (
                    <textarea
                      aria-label="What you said"
                      className="input min-h-24 w-full text-[14px] leading-relaxed"
                      value={spoken}
                      onChange={(e) => setSpoken(e.target.value)}
                    />
                  )}
                  {!voice.listening && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button className="btn-primary h-9 px-3 text-[13px]" disabled={toNotes.isPending || spoken.trim().length < 15} onClick={() => toNotes.mutate(spoken, { onSuccess: (d) => applySpoken(d.note) })}>
                        {toNotes.isPending ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} {toNotes.isPending ? "Writing notes…" : "Turn into notes"}
                      </button>
                      <button className="btn-secondary h-9 px-3 text-[13px]" disabled={toNotes.isPending || !spoken.trim()} onClick={addAsIs}>Add to {targetNames[target]} as is</button>
                      <button className="h-9 px-2 text-[13px] text-ink-2 hover:text-ink" disabled={toNotes.isPending} onClick={() => { setSpoken(""); toNotes.reset(); }}>Discard</button>
                    </div>
                  )}
                  {toNotes.isError && <p className="text-[13px] text-hard">{errorMessage(toNotes.error)} You can still add it as is.</p>}
                </div>
              )}
              {filled && (
                <p className="w-full rounded-lg bg-easy-soft px-3 py-2 text-[13px] text-easy">
                  <Check className="mr-1 inline size-4" />
                  {filled.length ? <>Added to {filled.join(", ")}. Check it below and edit anything that's off.</> : "Nothing new to add: your notes already say that."}
                </p>
              )}
            </div>

            <div>
              <p className="mb-2 text-xs font-medium text-ink-2">Mistake log</p>
              <TagEditor label="Mistakes" values={draft.mistakes} onChange={(v) => setList("mistakes", v)} presets={MISTAKE_PRESETS} tone="hard" placeholder="Other mistake" />
            </div>

            <Section title="Approach">
              <NoteBlock label="Approach" {...field("approach")} rows={4} placeholder="How did you solve it? The idea, the data structure, the steps…" />
            </Section>

            <div className="grid gap-4 sm:grid-cols-2">
              {(["time", "space"] as const).map((k) => (
                <div key={k} className="rounded-2xl border border-line bg-canvas p-4">
                  <p className="text-xs text-ink-2">{k === "time" ? "Time complexity" : "Space complexity"}</p>
                  <input
                    aria-label={k === "time" ? "Time complexity" : "Space complexity"}
                    value={n[`${k}Complexity`] ?? ""}
                    onChange={(e) => setField(`${k}Complexity`, e.target.value)}
                    onFocus={() => setTarget(`${k}Note`)}
                    placeholder={k === "time" ? "O(n)" : "O(1)"}
                    className="mt-1 w-full bg-transparent font-mono text-[15px] font-semibold text-ink outline-none placeholder:text-line-strong"
                  />
                  <NoteBlock label={`${k} complexity explanation`} {...field(`${k}Note`)} rows={1} renderAs="plain" className="mt-1 text-[13px]" placeholder="Why?" />
                </div>
              ))}
            </div>

            <Section title="Key insights" icon={<Lightbulb className="size-[18px] text-medium" />}>
              <NoteBlock label="Key insights" {...field("insights")} rows={3} placeholder={"- The trick that makes it work\n- What to remember next time"} />
            </Section>

            <section className="rounded-2xl border border-medium/25 bg-medium-soft/50 p-4">
              <h3 className="mb-1 flex items-center gap-2 font-display font-semibold"><AlertTriangle className="size-[18px] text-medium" /> Pitfalls & edge cases</h3>
              <NoteBlock label="Pitfalls" {...field("pitfalls")} rows={2} placeholder="Empty input, duplicates, overflow, off-by-one…" />
            </section>

            <Section
              title="Code snippet"
              action={
                <select className="input h-8 w-auto pr-8 text-xs" aria-label="Code language" value={n.codeLanguage ?? ""} onChange={(e) => setField("codeLanguage", e.target.value)}>
                  <option value="">{n.code?.trim() && guessedLabel(n.code) ? `Auto (${guessedLabel(n.code)})` : "Language"}</option>
                  {LANGUAGES.map((l) => <option key={l}>{l}</option>)}
                </select>
              }
            >
              <CodeEditor
                label="Code snippet"
                value={n.code ?? ""}
                onChange={(v) => setField("code", v)}
                onFocus={() => setTarget("code")}
                language={n.codeLanguage}
                placeholder="// Paste your solution"
              />
            </Section>

            <Section title="Quick notes">
              <p className="-mt-1 text-xs text-muted">Notes saved from the Chrome extension's Accepted popup show up here.</p>
              <NoteBlock label="Quick notes" {...field("notes")} rows={2} placeholder="Anything else worth remembering…" />
            </Section>
          </section>
        </div>

        <aside className="space-y-6 lg:col-span-4">
          <div className="space-y-6 lg:sticky lg:top-32"><RevisionPanel p={p} /><VoiceNotesPanel id={p.id} /><FriendNotesPanel id={p.id} /><LearnPanel p={p} /></div>
        </aside>
      </div>
      <AiCoachModal open={aiOpen} onClose={() => setAiOpen(false)} problemId={p.id} />
    </>
  );
}

export function ProblemDetailPage() {
  const { id = "" } = useParams();
  const { data, isLoading, error } = useProblem(id);
  if (isLoading) {
    return (
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-8"><Skeleton className="h-48" /><Skeleton className="h-96" /></div>
        <Skeleton className="h-72 lg:col-span-4" />
      </div>
    );
  }
  if (error || !data) {
    return <div className="card"><EmptyState icon={<X className="size-5" />} title="Problem not found" body="It may have been removed from your list." action={<Link to="/problems" className="btn-primary">Back to problems</Link>} /></div>;
  }
  // Remount the editor when switching problems so drafts never leak between them.
  return <Editor key={data.id} p={data} />;
}

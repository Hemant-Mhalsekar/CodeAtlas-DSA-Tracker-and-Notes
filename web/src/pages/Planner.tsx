import { useMutation } from "@tanstack/react-query";
import { clsx } from "clsx";
import { CalendarClock, Check, ChevronLeft, ChevronRight, ExternalLink, Plus, Sparkles, Target, Timer, Trash2, Wand2 } from "lucide-react";
import { useMemo, useState, type DragEvent } from "react";
import { Link } from "react-router";
import { Alert, DifficultyBadge, Field, Modal, Skeleton } from "../components/ui";
import { useGoals, useInvalidatePlanning, useMe, usePlan, usePlanSuggestions, useSkillMap } from "../hooks/queries";
import { api, type Goal, type GoalKind, type PlanItem, type PlanKind } from "../lib/api";
import { addDays, daysBetween, fmtDay, localDay, monthKey, parseDay, weekStart } from "../lib/dates";

const errMsg = (e: unknown) => (e as { response?: { data?: { error?: string } } })?.response?.data?.error ?? "Something went wrong";

function usePlanMutations() {
  const invalidate = useInvalidatePlanning();
  const opts = { onSuccess: invalidate };
  return {
    add: useMutation({ mutationFn: (b: { date: string; kind: PlanKind; title?: string; problemSlug?: string; topic?: string; note?: string }) => api.post("/plan", b), ...opts }),
    patch: useMutation({ mutationFn: ({ id, ...b }: { id: string; date?: string; done?: boolean }) => api.patch(`/plan/${id}`, b), ...opts }),
    remove: useMutation({ mutationFn: (id: string) => api.delete(`/plan/${id}`), ...opts }),
    auto: useMutation({ mutationFn: (b: { from: string; days: number; perDay: number }) => api.post<{ added: number }>("/plan/auto", b), ...opts }),
  };
}

export function PlannerPage() {
  const today = localDay();
  const [view, setView] = useState<"week" | "month">("week");
  const [anchor, setAnchor] = useState(today);
  const [addFor, setAddFor] = useState<string | null>(null);
  const range = useMemo(() => {
    if (view === "week") { const from = weekStart(anchor); return { from, to: addDays(from, 6) }; }
    const first = `${anchor.slice(0, 7)}-01`;
    const from = weekStart(first);
    const last = addDays(`${monthKey(addDays(first, 32))}-01`, -1);
    return { from, to: addDays(weekStart(last), 6) };
  }, [view, anchor]);
  const plan = usePlan(range.from, range.to);
  const m = usePlanMutations();
  const byDay = useMemo(() => {
    const map = new Map<string, PlanItem[]>();
    for (const i of plan.data ?? []) map.set(i.date, [...(map.get(i.date) ?? []), i]);
    return map;
  }, [plan.data]);

  const shift = (dir: 1 | -1) => {
    if (view === "week") setAnchor(addDays(anchor, 7 * dir));
    else { const d = parseDay(anchor); d.setDate(1); d.setMonth(d.getMonth() + dir); setAnchor(localDay(d)); }
  };
  const title = view === "week"
    ? `Week of ${fmtDay(range.from, { month: "short", day: "numeric" })} – ${fmtDay(range.to, { month: "short", day: "numeric" })}`
    : parseDay(anchor).toLocaleDateString(undefined, { month: "long", year: "numeric" });

  return (
    <>
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight">Planner</h1>
          <p className="mt-1 text-ink-2">Plan what to solve, keep monthly goals honest and count down to the interview.</p>
        </div>
        <button className="btn-primary" onClick={() => setAddFor(today)}><Plus className="size-4" /> Add task</button>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <InterviewCard today={today} />
        <GoalCard today={today} />
      </div>

      <div className="mt-6 grid grid-cols-1 gap-6 2xl:grid-cols-12">
        <section className="card min-w-0 p-5 2xl:col-span-9">
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1">
              <button className="btn-ghost h-9 px-2" onClick={() => shift(-1)} aria-label="Previous"><ChevronLeft className="size-4" /></button>
              <button className="btn-ghost h-9 px-2" onClick={() => shift(1)} aria-label="Next"><ChevronRight className="size-4" /></button>
            </div>
            <h2 className="text-lg font-semibold">{title}</h2>
            {anchor !== today && <button className="text-[13px] font-medium text-primary hover:underline" onClick={() => setAnchor(today)}>Today</button>}
            <div className="ml-auto flex rounded-xl bg-canvas p-1" role="tablist">
              {(["week", "month"] as const).map((v) => (
                <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)} className={clsx("h-8 rounded-lg px-3 text-[13px] font-medium capitalize", view === v ? "bg-surface text-primary shadow-sm" : "text-ink-2")}>{v === "week" ? "Weekly" : "Monthly"}</button>
              ))}
            </div>
          </div>
          {plan.isLoading ? <Skeleton className="h-80" /> : view === "week"
            ? <WeekGrid from={range.from} today={today} byDay={byDay} onAdd={setAddFor} m={m} />
            : <MonthGrid from={range.from} to={range.to} month={anchor.slice(0, 7)} today={today} byDay={byDay} onPick={(d) => { setAnchor(d); setView("week"); }} />}
        </section>
        <div className="min-w-0 2xl:col-span-3"><Suggestions today={today} date={view === "week" && range.from > today ? range.from : today} /></div>
      </div>
      <AddTaskModal date={addFor} onClose={() => setAddFor(null)} />
    </>
  );
}

// ---- Week & month grids ----

function WeekGrid({ from, today, byDay, onAdd, m }: { from: string; today: string; byDay: Map<string, PlanItem[]>; onAdd: (d: string) => void; m: ReturnType<typeof usePlanMutations> }) {
  const [over, setOver] = useState<string | null>(null);
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i));
  const drop = (date: string) => (e: DragEvent) => {
    e.preventDefault();
    setOver(null);
    const id = e.dataTransfer.getData("text/plan-item");
    const item = [...byDay.values()].flat().find((i) => i.id === id);
    if (item && item.date !== date) m.patch.mutate({ id, date });
  };
  return (
    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 md:grid-cols-4 xl:grid-cols-7">
      {days.map((d) => {
        const items = byDay.get(d) ?? [];
        const isToday = d === today;
        return (
          <div key={d} onDragOver={(e) => { e.preventDefault(); setOver(d); }} onDragLeave={() => setOver(null)} onDrop={drop(d)}
            className={clsx("flex min-h-40 min-w-0 flex-col rounded-2xl border p-2.5 transition-colors", isToday ? "border-primary/40 bg-primary-container/30" : "border-line bg-canvas", over === d && "ring-2 ring-primary/40", d < today && "opacity-80")}>
            <div className="mb-2 flex items-baseline justify-between px-1">
              <p className={clsx("text-xs font-semibold uppercase tracking-wide", isToday ? "text-primary" : "text-ink-2")}>{fmtDay(d, { weekday: "short" })}</p>
              <p className={clsx("text-[13px] font-semibold", isToday && "text-primary")}>{parseDay(d).getDate()}</p>
            </div>
            <div className="flex flex-1 flex-col gap-2">
              {items.map((i) => <TaskCard key={i.id} item={i} m={m} />)}
            </div>
            <button className="mt-2 flex h-8 items-center justify-center gap-1 rounded-lg text-xs text-ink-2 hover:bg-surface hover:text-primary" onClick={() => onAdd(d)} aria-label={`Add task on ${fmtDay(d)}`}><Plus className="size-3.5" /> Add</button>
          </div>
        );
      })}
    </div>
  );
}

function TaskCard({ item, m }: { item: PlanItem; m: ReturnType<typeof usePlanMutations> }) {
  const done = item.done || item.autoDone;
  const href = item.kind === "REVISION" ? "/revision" : item.userProblemId ? `/problems/${item.userProblemId}` : null;
  return (
    <div draggable onDragStart={(e) => e.dataTransfer.setData("text/plan-item", item.id)}
      className={clsx("group relative cursor-grab rounded-xl border border-line bg-surface p-2.5 shadow-sm active:cursor-grabbing", done && "opacity-60")}>
      <div className="flex items-start gap-2">
        <button className={clsx("mt-0.5 grid size-4 shrink-0 place-items-center rounded border", done ? "border-easy bg-easy text-white" : "border-line-strong hover:border-primary")}
          onClick={() => m.patch.mutate({ id: item.id, done: !item.done })} disabled={item.autoDone && !item.done}
          aria-label={done ? "Mark not done" : "Mark done"} title={item.autoDone ? "Done automatically from your activity" : undefined}>
          {done && <Check className="size-3 animate-pop" />}
        </button>
        <div className="min-w-0 flex-1">
          {href ? <Link to={href} className={clsx("block text-[13px] font-medium leading-snug hover:text-primary", done && "line-through")}>{item.title}</Link>
            : <p className={clsx("text-[13px] font-medium leading-snug", done && "line-through")}>{item.title}</p>}
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
            {item.difficulty && <DifficultyBadge value={item.difficulty} />}
            {item.kind !== "PROBLEM" && <span className="rounded-md bg-canvas px-1.5 py-0.5 text-[10px] font-semibold uppercase text-ink-2">{item.kind === "REVISION" ? "Revision" : item.kind === "TOPIC" ? "Topic" : "Task"}</span>}
            {item.topic && item.kind === "PROBLEM" && <span className="truncate text-[11px] text-muted">{item.topic}</span>}
          </div>
        </div>
      </div>
      <div className="mt-1.5 flex justify-end gap-1 sm:absolute sm:right-1 sm:top-1 sm:mt-0 sm:rounded-lg sm:bg-surface sm:p-0.5 sm:opacity-0 sm:shadow-sm sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
        {item.url && <a href={item.url} target="_blank" rel="noreferrer" className="grid size-6 place-items-center rounded text-muted hover:bg-canvas hover:text-ink" aria-label="Open on LeetCode"><ExternalLink className="size-3.5" /></a>}
        {item.userProblemId && <Link to={`/focus?problem=${item.userProblemId}&label=${encodeURIComponent(item.title)}`} className="grid size-6 place-items-center rounded text-muted hover:bg-canvas hover:text-ink" aria-label="Focus on this"><Timer className="size-3.5" /></Link>}
        <button className="grid size-6 place-items-center rounded text-muted hover:bg-canvas hover:text-hard" onClick={() => m.remove.mutate(item.id)} aria-label="Delete task"><Trash2 className="size-3.5" /></button>
      </div>
    </div>
  );
}

function MonthGrid({ from, to, month, today, byDay, onPick }: { from: string; to: string; month: string; today: string; byDay: Map<string, PlanItem[]>; onPick: (d: string) => void }) {
  const days = Array.from({ length: daysBetween(from, to) + 1 }, (_, i) => addDays(from, i));
  return (
    <div className="overflow-x-auto">
      <div className="grid min-w-[560px] grid-cols-7 gap-1.5">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <p key={d} className="pb-1 text-center text-xs font-semibold uppercase text-ink-2">{d}</p>)}
        {days.map((d) => {
          const items = byDay.get(d) ?? [];
          const done = items.filter((i) => i.done || i.autoDone).length;
          return (
            <button key={d} onClick={() => onPick(d)} className={clsx("min-h-20 rounded-xl border p-1.5 text-left hover:border-primary", d.startsWith(month) ? "bg-surface" : "bg-canvas text-muted", d === today ? "border-primary" : "border-line")}>
              <p className={clsx("text-xs font-semibold", d === today && "text-primary")}>{parseDay(d).getDate()}</p>
              {items.slice(0, 2).map((i) => <p key={i.id} className={clsx("mt-1 truncate rounded bg-primary-container/60 px-1 text-[10px] text-primary", (i.done || i.autoDone) && "line-through opacity-60")}>{i.title}</p>)}
              {items.length > 2 && <p className="mt-1 text-[10px] text-ink-2">+{items.length - 2} more</p>}
              {items.length > 0 && <p className="mt-1 text-[10px] text-ink-2">{done}/{items.length} done</p>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ---- Suggestions ----

function Suggestions({ today, date }: { today: string; date: string }) {
  const { data, isLoading } = usePlanSuggestions(today);
  const m = usePlanMutations();
  const [added, setAdded] = useState<Set<string>>(new Set());
  return (
    <section className="card p-5">
      <h2 className="flex items-center gap-2 font-semibold"><Sparkles className="size-4 text-primary" /> Suggested tasks</h2>
      <p className="mt-1 text-xs text-ink-2">Adds to {date === today ? "today" : fmtDay(date)}.</p>
      {isLoading ? <Skeleton className="mt-4 h-40" /> : data?.length ? (
        <ul className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4 2xl:grid-cols-1">
          {data.slice(0, 8).map((s) => (
            <li key={s.slug} className="rounded-xl border border-line p-3">
              <div className="flex items-start justify-between gap-2">
                <p className="min-w-0 text-[13px] font-medium leading-snug">{s.title}</p>
                <button className="btn-secondary h-7 shrink-0 px-2 text-xs" disabled={added.has(s.slug) || m.add.isPending}
                  onClick={() => m.add.mutate({ date, kind: "PROBLEM", problemSlug: s.slug }, { onSuccess: () => setAdded(new Set(added).add(s.slug)) })}>
                  {added.has(s.slug) ? <Check className="size-3.5" /> : "Add"}
                </button>
              </div>
              <div className="mt-1.5 flex items-center gap-2"><DifficultyBadge value={s.difficulty} /><span className="truncate text-[11px] text-muted">{s.reason}</span></div>
            </li>
          ))}
        </ul>
      ) : <p className="mt-4 text-[13px] text-ink-2">No suggestions right now. Sync LeetCode or set interview focus topics.</p>}
    </section>
  );
}

// ---- Add task ----

function AddTaskModal({ date, onClose }: { date: string | null; onClose: () => void }) {
  const [kind, setKind] = useState<PlanKind>("PROBLEM");
  const [day, setDay] = useState(date ?? "");
  const [value, setValue] = useState("");
  const [note, setNote] = useState("");
  const skills = useSkillMap();
  const m = usePlanMutations();
  const [lastDate, setLastDate] = useState(date);
  if (date !== lastDate) { setLastDate(date); setDay(date ?? ""); setValue(""); setNote(""); m.add.reset(); }

  const slug = value.trim().match(/leetcode\.com\/problems\/([a-z0-9-]+)/)?.[1] ?? value.trim().toLowerCase().replace(/\s+/g, "-");
  const valid = kind === "REVISION" || value.trim().length > 0;
  const submit = () => {
    const body = kind === "PROBLEM" ? { problemSlug: slug } : kind === "TOPIC" ? { topic: value, title: `Study ${skills.data?.topics.find((t) => t.id === value)?.name ?? value}` } : kind === "CUSTOM" ? { title: value.trim() } : { title: "Revision queue" };
    m.add.mutate({ date: day, kind, ...body, ...(note.trim() ? { note: note.trim() } : {}) }, { onSuccess: onClose });
  };
  return (
    <Modal open={Boolean(date)} onClose={onClose} title="Add a task" footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!valid || m.add.isPending} onClick={submit}>Add to plan</button></>}>
      <div className="space-y-4">
        <div className="grid grid-cols-4 gap-1 rounded-xl bg-canvas p-1">
          {(["PROBLEM", "TOPIC", "REVISION", "CUSTOM"] as const).map((k) => (
            <button key={k} onClick={() => { setKind(k); setValue(""); }} className={clsx("h-8 rounded-lg text-xs font-medium", kind === k ? "bg-surface text-primary shadow-sm" : "text-ink-2")}>{k === "PROBLEM" ? "Problem" : k === "TOPIC" ? "Topic" : k === "REVISION" ? "Revision" : "Custom"}</button>
          ))}
        </div>
        <Field label="Date"><input type="date" className="input" value={day} onChange={(e) => setDay(e.target.value)} /></Field>
        {kind === "PROBLEM" && <Field label="LeetCode problem" hint="Paste the URL or type the slug, e.g. two-sum"><input className="input" value={value} onChange={(e) => setValue(e.target.value)} placeholder="https://leetcode.com/problems/two-sum/" autoFocus /></Field>}
        {kind === "TOPIC" && <Field label="Topic"><select className="input" value={value} onChange={(e) => setValue(e.target.value)}><option value="">Choose a topic</option>{skills.data?.topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>}
        {kind === "CUSTOM" && <Field label="Task"><input className="input" value={value} onChange={(e) => setValue(e.target.value)} placeholder="Watch the sliding window video" maxLength={200} autoFocus /></Field>}
        {kind === "REVISION" && <p className="text-[13px] text-ink-2">Adds a "Revision queue" task. It ticks itself when you review a problem that day.</p>}
        <Field label="Note (optional)"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} /></Field>
        {m.add.isError && <Alert>{errMsg(m.add.error)}</Alert>}
      </div>
    </Modal>
  );
}

// ---- Interview countdown ----

function InterviewCard({ today }: { today: string }) {
  const { data: me } = useMe();
  const skills = useSkillMap();
  const [editing, setEditing] = useState(false);
  const m = usePlanMutations();
  const iv = me?.interview;
  const left = iv ? daysBetween(today, iv.date) : null;
  const names = (ids: string[]) => ids.map((id) => skills.data?.topics.find((t) => t.id === id)?.name ?? id);
  return (
    <section className="card p-6">
      <div className="flex items-start justify-between gap-3">
        <h2 className="flex items-center gap-2 font-semibold"><CalendarClock className="size-4 text-primary" /> Interview countdown</h2>
        <button className="text-[13px] font-medium text-primary hover:underline" onClick={() => setEditing(true)}>{iv ? "Edit" : "Set date"}</button>
      </div>
      {iv && left !== null ? (
        <div className="mt-5 flex flex-wrap items-center gap-6">
          <div>
            <p className="font-display text-5xl font-bold text-primary">{Math.max(0, left)}</p>
            <p className="text-[13px] text-ink-2">{left > 0 ? `day${left === 1 ? "" : "s"} left` : left === 0 ? "It's today. Good luck!" : "Interview passed"}</p>
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{iv.title} · {fmtDay(iv.date, { month: "short", day: "numeric" })}</p>
            {iv.focus.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5">{names(iv.focus).map((n) => <span key={n} className="rounded-full bg-primary-container px-2.5 py-0.5 text-xs font-medium text-primary">{n}</span>)}</div>}
            {left > 0 && (
              <button className="btn-secondary mt-3 h-8 text-xs" disabled={m.auto.isPending} onClick={() => m.auto.mutate({ from: today, days: Math.min(7, left), perDay: 2 })}>
                <Wand2 className="size-3.5" /> {m.auto.isSuccess ? `Added ${m.auto.data.data.added} tasks` : `Auto-plan next ${Math.min(7, left)} days`}
              </button>
            )}
          </div>
        </div>
      ) : <p className="mt-4 text-[13px] text-ink-2">Got an interview coming up? Set the date and focus topics, and CodeAtlas will plan the days in between.</p>}
      <InterviewModal open={editing} onClose={() => setEditing(false)} today={today} />
    </section>
  );
}

function InterviewModal({ open, onClose, today }: { open: boolean; onClose: () => void; today: string }) {
  const { data: me } = useMe();
  const skills = useSkillMap();
  const invalidate = useInvalidatePlanning();
  const [form, setForm] = useState({ date: "", title: "", focus: [] as string[] });
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setForm({ date: me?.interview?.date ?? addDays(today, 30), title: me?.interview?.title ?? "Technical interview", focus: me?.interview?.focus ?? [] });
  }
  const save = useMutation({ mutationFn: () => api.put("/me/interview", form), onSuccess: () => { invalidate(); onClose(); } });
  const clear = useMutation({ mutationFn: () => api.delete("/me/interview"), onSuccess: () => { invalidate(); onClose(); } });
  const toggle = (id: string) => setForm((f) => ({ ...f, focus: f.focus.includes(id) ? f.focus.filter((x) => x !== id) : f.focus.length < 6 ? [...f.focus, id] : f.focus }));
  return (
    <Modal open={open} onClose={onClose} title="Interview countdown"
      footer={<>{me?.interview && <button className="btn-ghost mr-auto text-hard" onClick={() => clear.mutate()}>Remove</button>}<button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!form.date || !form.title.trim() || save.isPending} onClick={() => save.mutate()}>Save</button></>}>
      <div className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Title"><input className="input" value={form.title} maxLength={80} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Google onsite" /></Field>
          <Field label="Date"><input type="date" className="input" min={today} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></Field>
        </div>
        <div>
          <p className="label">Focus topics (up to 6)</p>
          <div className="flex max-h-56 flex-wrap gap-1.5 overflow-y-auto">
            {skills.data?.topics.map((t) => (
              <button key={t.id} onClick={() => toggle(t.id)} aria-pressed={form.focus.includes(t.id)} className={clsx("rounded-full border px-2.5 py-1 text-xs font-medium", form.focus.includes(t.id) ? "border-primary bg-primary-container text-primary" : "border-line text-ink-2 hover:border-primary")}>{t.name}</button>
            ))}
          </div>
        </div>
        {save.isError && <Alert>{errMsg(save.error)}</Alert>}
      </div>
    </Modal>
  );
}

// ---- Monthly goals ----

const STATUS: Record<Goal["status"], { label: string; cls: string }> = {
  done: { label: "Done", cls: "bg-easy/15 text-easy" },
  ahead: { label: "Ahead", cls: "bg-easy/15 text-easy" },
  on_track: { label: "On track", cls: "bg-primary-container text-primary" },
  behind: { label: "Behind", cls: "bg-medium/15 text-medium" },
};

export function GoalCard({ today, compact = false }: { today: string; compact?: boolean }) {
  const month = monthKey(today);
  const { data, isLoading } = useGoals(month, today);
  const [editing, setEditing] = useState(false);
  const monthName = parseDay(today).toLocaleDateString(undefined, { month: "long" });
  return (
    <section className="card p-6">
      <div className="flex items-start justify-between gap-3">
        <h2 className="flex items-center gap-2 font-semibold"><Target className="size-4 text-primary" /> {monthName} goals</h2>
        <button className="text-[13px] font-medium text-primary hover:underline" onClick={() => setEditing(true)}>{data?.length ? "Edit" : "Set goals"}</button>
      </div>
      {isLoading ? <Skeleton className="mt-4 h-20" /> : data?.length ? (
        <ul className="mt-4 space-y-4">
          {data.slice(0, compact ? 2 : 6).map((g) => (
            <li key={g.id}>
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-[13px] font-medium">{g.label}</p>
                <p className="text-[13px]"><span className="font-semibold">{g.current}</span><span className="text-ink-2"> / {g.target}</span></p>
              </div>
              <div className="relative mt-1.5 h-2 overflow-hidden rounded-full bg-canvas">
                <div className={clsx("bar-grow h-full rounded-full", g.status === "behind" ? "bg-medium" : "bg-primary")} style={{ width: `${Math.min(100, (g.current / g.target) * 100)}%` }} />
                <div className="absolute inset-y-0 w-0.5 bg-ink/30" style={{ left: `${Math.min(100, (g.expected / g.target) * 100)}%` }} title={`Expected by today: ${g.expected}`} />
              </div>
              <div className="mt-1 flex items-center justify-between text-[11px] text-ink-2">
                <span className={clsx("rounded-full px-2 py-0.5 font-semibold", STATUS[g.status].cls)}>{STATUS[g.status].label}</span>
                {g.status !== "done" && <span>~{g.perDayNeeded}/day to finish</span>}
              </div>
            </li>
          ))}
        </ul>
      ) : <p className="mt-4 text-[13px] text-ink-2">Set a target for {monthName}, like 40 problems or 10 graph problems, and track your pace.</p>}
      <GoalsModal open={editing} onClose={() => setEditing(false)} month={month} today={today} goals={data ?? []} />
    </section>
  );
}

function GoalsModal({ open, onClose, month, today, goals }: { open: boolean; onClose: () => void; month: string; today: string; goals: Goal[] }) {
  const skills = useSkillMap();
  const invalidate = useInvalidatePlanning();
  const [kind, setKind] = useState<GoalKind>("TOTAL");
  const [topicId, setTopicId] = useState("");
  const [target, setTarget] = useState(30);
  const upsert = useMutation({ mutationFn: (b: { kind: GoalKind; target: number; topicId?: string }) => api.put("/goals", { month, ...b }), onSuccess: invalidate });
  const remove = useMutation({ mutationFn: (id: string) => api.delete(`/goals/${id}`), onSuccess: invalidate });
  void today;
  return (
    <Modal open={open} onClose={onClose} title="Monthly goals" footer={<button className="btn-primary" onClick={onClose}>Done</button>}>
      <div className="space-y-4">
        {goals.length > 0 && (
          <ul className="divide-y divide-line rounded-xl border border-line">
            {goals.map((g) => (
              <li key={g.id} className="flex items-center gap-3 px-3 py-2 text-[13px]">
                <span className="flex-1">{g.label}</span>
                <input type="number" min={1} max={1000} defaultValue={g.target} className="input h-8 w-20" aria-label={`Target for ${g.label}`}
                  onBlur={(e) => { const t = Number(e.target.value); if (t >= 1 && t !== g.target) upsert.mutate({ kind: g.kind, target: t, ...(g.topicId ? { topicId: g.topicId } : {}) }); }} />
                <button className="text-muted hover:text-hard" onClick={() => remove.mutate(g.id)} aria-label={`Remove ${g.label}`}><Trash2 className="size-4" /></button>
              </li>
            ))}
          </ul>
        )}
        <div className="rounded-xl bg-canvas p-3">
          <p className="label">Add a goal</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_1fr_90px_auto]">
            <select className="input" value={kind} onChange={(e) => setKind(e.target.value as GoalKind)} aria-label="Goal type">
              <option value="TOTAL">Problems solved</option><option value="EASY">Easy problems</option><option value="MEDIUM">Medium problems</option><option value="HARD">Hard problems</option><option value="TOPIC">Topic problems</option>
            </select>
            {kind === "TOPIC" ? (
              <select className="input" value={topicId} onChange={(e) => setTopicId(e.target.value)} aria-label="Topic"><option value="">Choose topic</option>{skills.data?.topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
            ) : <div className="hidden sm:block" />}
            <input type="number" className="input" min={1} max={1000} value={target} onChange={(e) => setTarget(Number(e.target.value))} aria-label="Target" />
            <button className="btn-primary" disabled={target < 1 || (kind === "TOPIC" && !topicId) || upsert.isPending} onClick={() => upsert.mutate({ kind, target, ...(kind === "TOPIC" ? { topicId } : {}) })}>Add</button>
          </div>
          <p className="mt-2 text-xs text-ink-2">Counts problems first solved this month.</p>
        </div>
        {(upsert.isError || remove.isError) && <Alert>{errMsg(upsert.error ?? remove.error)}</Alert>}
      </div>
    </Modal>
  );
}

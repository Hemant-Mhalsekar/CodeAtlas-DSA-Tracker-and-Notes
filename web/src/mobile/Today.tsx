import { useMutation, useQueryClient } from "@tanstack/react-query";
import { clsx } from "clsx";
import { ArrowRight, CalendarPlus, Check, CheckCircle2, ExternalLink, Flame, Layers, MoreHorizontal, Plus, Sparkles, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { useDailyQuestion, useDashboard, useInvalidatePlanning, useMe, usePlan } from "../hooks/queries";
import { api, type DailyQuestion, type PlanItem } from "../lib/api";
import { addDays, daysBetween, fmtDay, localDay } from "../lib/dates";
import { greeting } from "../lib/format";
import { DifficultyBadge, Spinner } from "../components/ui";
import { MobileHeader } from "./MobileLayout";

function DailyCard() {
  const { data: q } = useDailyQuestion();
  const qc = useQueryClient();
  const invalidate = useInvalidatePlanning();
  const add = useMutation({
    mutationFn: async () => (await api.post<{ daily: DailyQuestion }>("/daily/plan", { today: localDay() })).data.daily,
    onSuccess: (d) => {
      qc.setQueryData(["daily", localDay()], d);
      invalidate();
    },
  });
  if (!q) return null;
  return (
    <section className="card flex items-center gap-3 p-4">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary-container text-primary"><Sparkles className="size-5" /></span>
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-medium uppercase tracking-wider text-muted">LeetCode daily</p>
        <a href={q.url} target="_blank" rel="noreferrer" className="block truncate font-semibold">{q.frontendId}. {q.title}</a>
        <div className="mt-0.5 flex items-center gap-2"><DifficultyBadge value={q.difficulty} />{q.solvedToday && <span className="text-[12px] font-medium text-easy">Solved today</span>}</div>
      </div>
      {!q.solvedToday && (q.planned
        ? <span className="text-[12px] font-medium text-easy">Planned</span>
        : <button className="btn-secondary h-9 px-3 text-[13px]" onClick={() => add.mutate()} disabled={add.isPending} aria-label="Add the daily question to today's plan">{add.isPending ? <Spinner /> : <CalendarPlus className="size-4" />} Add</button>)}
    </section>
  );
}

function PlanRow({ item, onChanged }: { item: PlanItem; onChanged: () => void }) {
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const done = item.done || item.autoDone;
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      onChanged();
    } finally {
      setBusy(false);
      setMenu(false);
    }
  };
  return (
    <li className="relative flex items-center gap-3 px-4 py-3">
      <button
        className={clsx("grid size-6 shrink-0 place-items-center rounded-lg border-2 transition-colors", done ? "border-easy bg-easy text-white" : "border-line-strong")}
        onClick={() => !item.autoDone && run(() => api.patch(`/plan/${item.id}`, { done: !item.done }))}
        disabled={busy || item.autoDone}
        aria-label={done ? `Mark ${item.title} not done` : `Mark ${item.title} done`}
        title={item.autoDone ? "Done automatically: you solved it" : undefined}
      >
        {done && <Check className="size-3.5 animate-pop" strokeWidth={3} />}
      </button>
      <div className="min-w-0 flex-1">
        {item.url
          ? <a href={item.url} target="_blank" rel="noreferrer" className={clsx("block truncate font-medium", done && "text-muted line-through")}>{item.title}</a>
          : <p className={clsx("truncate font-medium", done && "text-muted line-through")}>{item.title}</p>}
        {(item.topic || item.note) && <p className="truncate text-[12px] text-muted">{[item.topic, item.note].filter(Boolean).join(" · ")}</p>}
      </div>
      {item.difficulty && <DifficultyBadge value={item.difficulty} />}
      <button className="grid size-8 place-items-center rounded-lg text-muted active:bg-canvas" onClick={() => setMenu((m) => !m)} aria-label={`More for ${item.title}`}><MoreHorizontal className="size-4" /></button>
      {menu && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setMenu(false)} />
          <div className="card absolute right-3 top-11 z-20 w-48 animate-scale-in p-1.5" role="menu">
            {item.url && <a role="menuitem" href={item.url} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-[14px] active:bg-canvas"><ExternalLink className="size-4" /> Open on LeetCode</a>}
            <button role="menuitem" className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-[14px] active:bg-canvas" onClick={() => run(() => api.patch(`/plan/${item.id}`, { date: addDays(item.date, 1) }))}><ArrowRight className="size-4" /> Move to tomorrow</button>
            <button role="menuitem" className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-[14px] text-hard active:bg-hard-soft" onClick={() => run(() => api.delete(`/plan/${item.id}`))}><Trash2 className="size-4" /> Remove</button>
          </div>
        </>
      )}
    </li>
  );
}

function DayPlan({ day }: { day: string }) {
  const { data, isLoading } = usePlan(day, day);
  const invalidate = useInvalidatePlanning();
  const [title, setTitle] = useState("");
  const add = useMutation({
    mutationFn: async () => api.post("/plan", { date: day, kind: "CUSTOM", title: title.trim() }),
    onSuccess: () => {
      setTitle("");
      invalidate();
    },
  });
  const items = data ?? [];
  const done = items.filter((i) => i.done || i.autoDone).length;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (title.trim()) add.mutate();
  };
  return (
    <section className="card overflow-hidden">
      <div className="flex items-baseline justify-between px-4 pt-4">
        <h2 className="font-semibold">{day === localDay() ? "Today's plan" : fmtDay(day)}</h2>
        {items.length > 0 && <span className="text-[12px] text-ink-2">{done}/{items.length} done</span>}
      </div>
      {items.length > 0 && <div className="mx-4 mt-2 h-1.5 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-easy transition-[width] duration-500" style={{ width: `${(done / items.length) * 100}%` }} /></div>}
      {isLoading ? <div className="p-6 text-center text-primary"><Spinner /></div> : items.length === 0 ? (
        <p className="px-4 py-5 text-[14px] text-ink-2">Nothing planned{day === localDay() ? " for today" : ""}. Add a task below, or plan problems from the website's Planner or Companies pages.</p>
      ) : (
        <ul className="mt-1 divide-y divide-line">{items.map((i) => <PlanRow key={i.id} item={i} onChanged={invalidate} />)}</ul>
      )}
      <form onSubmit={submit} className="flex gap-2 border-t border-line p-3">
        <input className="input h-10 flex-1" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add a task" maxLength={200} aria-label="New task" />
        <button className="btn-primary h-10 px-3" disabled={!title.trim() || add.isPending} aria-label="Add task">{add.isPending ? <Spinner /> : <Plus className="size-4" />}</button>
      </form>
    </section>
  );
}

export function MobileToday() {
  const { data: me } = useMe();
  const { data: d } = useDashboard();
  const today = localDay();
  const [day, setDay] = useState(today);
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const { data: weekPlan } = usePlan(week[0], week[6]);
  const solvedToday = d?.week.find((w) => w.date === today)?.count ?? 0;
  const interviewIn = me?.interview?.date ? daysBetween(today, me.interview.date) : null;

  return (
    <div className="space-y-4">
      <MobileHeader subtitle={fmtDay(today, { weekday: "long", month: "long", day: "numeric" })} title={`${greeting()}, ${(me?.displayName || me?.username || "").split(" ")[0]}`} />

      {interviewIn !== null && interviewIn >= 0 && (
        <div className="flex items-center justify-between rounded-2xl bg-gradient-to-r from-primary to-brand px-4 py-3 text-white">
          <span className="text-[13px] font-medium">{me!.interview!.title || "Interview"}</span>
          <span className="font-display text-lg font-bold">{interviewIn === 0 ? "Today!" : `${interviewIn} day${interviewIn === 1 ? "" : "s"}`}</span>
        </div>
      )}

      <div className="grid grid-cols-3 gap-2.5">
        <div className="card p-3"><p className="font-display text-2xl font-bold">{solvedToday}</p><p className="text-[11px] text-ink-2">solved today</p></div>
        <div className="card p-3"><p className="flex items-center gap-1 font-display text-2xl font-bold">{d?.streaks.current ?? "–"}<Flame className="size-4 text-medium" /></p><p className="text-[11px] text-ink-2">day streak</p></div>
        <Link to="/app/revise/due" className={clsx("card p-3 active:scale-[0.98]", (d?.revision.dueCount ?? 0) > 0 && "border-primary/30 bg-primary-container/40")}>
          <p className="flex items-center gap-1 font-display text-2xl font-bold text-primary">{d?.revision.dueCount ?? "–"}<Layers className="size-4" /></p><p className="text-[11px] text-ink-2">to revise →</p>
        </Link>
      </div>

      <DailyCard />

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none]" role="tablist" aria-label="Day">
        {week.map((w) => {
          const items = (weekPlan ?? []).filter((i) => i.date === w);
          const left = items.filter((i) => !(i.done || i.autoDone)).length;
          return (
            <button key={w} role="tab" aria-selected={day === w} onClick={() => setDay(w)}
              className={clsx("flex w-14 shrink-0 flex-col items-center rounded-2xl border py-2 transition-colors", day === w ? "border-primary bg-primary text-white" : "border-line bg-surface")}>
              <span className={clsx("text-[11px]", day === w ? "text-white/80" : "text-muted")}>{w === today ? "Today" : fmtDay(w, { weekday: "short" })}</span>
              <span className="font-display text-lg font-bold">{Number(w.slice(8))}</span>
              <span className={clsx("mt-0.5 h-1.5 w-1.5 rounded-full", items.length === 0 ? "bg-transparent" : left === 0 ? "bg-easy" : day === w ? "bg-white" : "bg-primary")} />
            </button>
          );
        })}
      </div>

      <DayPlan day={day} />

      {(d?.revision.dueCount ?? 0) > 0 && day === today && (
        <Link to="/app/revise/due" className="btn-primary h-12 w-full text-[15px]"><CheckCircle2 className="size-5" /> Revise {d!.revision.dueCount} due problem{d!.revision.dueCount === 1 ? "" : "s"}</Link>
      )}
    </div>
  );
}

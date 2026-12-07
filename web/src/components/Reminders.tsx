import { clsx } from "clsx";
import { Bell, X } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { useReminders } from "../hooks/queries";
import { localDay, startOfLocalDayIso } from "../lib/dates";

const KEY = "codeatlas.dismissed.v1";
const readDismissed = (): Record<string, number> => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "{}");
  } catch {
    return {};
  }
};

/** Bell in the top bar with today's reminders (computed by the server, dismissed per browser). */
export function RemindersBell() {
  const today = localDay();
  const { data } = useReminders(today, new Date().getHours(), startOfLocalDayIso(today));
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(readDismissed);
  const items = (data ?? []).filter((r) => !dismissed[r.id]);
  const dismiss = (ids: string[]) => {
    const next = { ...dismissed };
    const weekAgo = Date.now() - 7 * 864e5;
    for (const [k, v] of Object.entries(next)) if (v < weekAgo) delete next[k];
    for (const id of ids) next[id] = Date.now();
    setDismissed(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  return (
    <div className="relative">
      <button className="relative grid size-9 place-items-center rounded-full border border-line bg-surface hover:bg-canvas" onClick={() => setOpen((o) => !o)} aria-label={`Reminders${items.length ? ` (${items.length})` : ""}`} aria-haspopup="menu" aria-expanded={open}>
        <Bell className="size-4 text-ink-2" />
        {items.length > 0 && <span key={items.length} className="animate-pop absolute -right-0.5 -top-0.5 grid size-4 place-items-center rounded-full bg-hard text-[10px] font-bold text-white">{items.length}</span>}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div role="menu" className="card absolute right-0 z-20 mt-2 w-80 origin-top-right animate-scale-in overflow-hidden">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <p className="font-semibold">Reminders</p>
              {items.length > 0 && <button className="text-xs font-medium text-primary hover:underline" onClick={() => dismiss(items.map((i) => i.id))}>Clear all</button>}
            </div>
            {items.length ? (
              <ul className="max-h-96 divide-y divide-line overflow-y-auto">
                {items.map((r) => (
                  <li key={r.id} className="flex gap-3 px-4 py-3">
                    <span className={clsx("mt-1.5 size-2 shrink-0 rounded-full", r.tone === "warning" ? "bg-medium" : r.tone === "success" ? "bg-easy" : "bg-brand")} />
                    <Link role="menuitem" to={r.href} onClick={() => setOpen(false)} className="min-w-0 flex-1">
                      <p className="text-[13px] font-semibold">{r.title}</p>
                      <p className="text-xs text-ink-2">{r.body}</p>
                    </Link>
                    <button className="self-start text-muted hover:text-ink" onClick={() => dismiss([r.id])} aria-label="Dismiss"><X className="size-3.5" /></button>
                  </li>
                ))}
              </ul>
            ) : <p className="px-4 py-6 text-center text-[13px] text-ink-2">You're all caught up.</p>}
          </div>
        </>
      )}
    </div>
  );
}

// ⌘K / Ctrl+K: jump to any page or problem, or run a quick action, from anywhere in the app.
import { useQuery } from "@tanstack/react-query";
import { clsx } from "clsx";
import {
  Award, CalendarPlus, CornerDownLeft, Download, FileText, History, Moon, Plus, Search, Sparkles, Sun, Timer, UserRound, type LucideIcon,
} from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { useDailyQuestion, useMe } from "../hooks/queries";
import { api, type ProblemList } from "../lib/api";
import { localDay } from "../lib/dates";
import { problemLabel } from "../lib/format";
import { useTheme } from "../lib/theme";
import { AddProblemModal } from "./AddProblemModal";
import { NAV } from "../lib/nav";
import { DifficultyBadge, Spinner } from "./ui";

interface Item {
  id: string;
  group: "Problems" | "Actions" | "Pages";
  label: string;
  hint?: string;
  icon?: LucideIcon;
  right?: ReactNode;
  keywords?: string;
  run: () => void;
}

const PaletteContext = createContext<{ open: () => void }>({ open: () => undefined });
export const useCommandPalette = () => useContext(PaletteContext);

export const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
export const shortcutLabel = isMac ? "⌘K" : "Ctrl K";

/** Scores how well `query` matches `text`: substring beats in-order letters; 0 means no match. */
export function matchScore(query: string, text: string): number {
  const q = query.trim().toLowerCase();
  if (!q) return 1;
  const t = text.toLowerCase();
  const at = t.indexOf(q);
  if (at === 0) return 100;
  if (at > 0) return 80 - Math.min(at, 30) + (/\s/.test(t[at - 1]) ? 10 : 0);
  let i = 0;
  let gaps = 0;
  for (const ch of t) {
    if (ch === q[i]) i++;
    else if (i > 0) gaps++;
    if (i === q.length) return Math.max(1, 40 - gaps);
  }
  return 0;
}

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function CommandPaletteProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const value = useMemo(() => ({ open: () => setOpen(true) }), []);
  return (
    <PaletteContext.Provider value={value}>
      {children}
      {open && <Palette onClose={() => setOpen(false)} onAddProblem={() => setAdding(true)} />}
      <AddProblemModal open={adding} onClose={() => setAdding(false)} />
    </PaletteContext.Provider>
  );
}

function Palette({ onClose, onAddProblem }: { onClose: () => void; onAddProblem: () => void }) {
  const navigate = useNavigate();
  const { data: me } = useMe();
  const { resolved, setPref } = useTheme();
  const { data: daily } = useDailyQuestion();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();
  const q = useDebounced(query.trim(), 150);

  const problems = useQuery({
    queryKey: ["palette-problems", q],
    queryFn: async () => (await api.get<ProblemList>("/problems", { params: { q, pageSize: 7, sort: "updated" } })).data.items,
    enabled: q.length >= 2,
    staleTime: 30_000,
  });

  const go = useCallback((to: string) => {
    onClose();
    navigate(to);
  }, [navigate, onClose]);

  const items = useMemo<Item[]>(() => {
    const actions: Item[] = [
      { id: "a-add", group: "Actions", label: "Log a problem", icon: Plus, keywords: "add new solve", run: () => { onClose(); onAddProblem(); } },
      { id: "a-rev", group: "Actions", label: "Start revision", icon: History, keywords: "review due", run: () => go("/revision/session") },
      { id: "a-focus", group: "Actions", label: "Start a focus session", icon: Timer, keywords: "pomodoro timer", run: () => go("/focus") },
      ...(daily ? [{
        id: "a-daily", group: "Actions" as const, label: `Open today's daily: ${daily.title}`, icon: Sparkles, keywords: "leetcode daily question challenge",
        run: () => { onClose(); window.open(daily.url, "_blank", "noopener"); },
      }, ...(!daily.planned && !daily.solvedToday ? [{
        id: "a-daily-plan", group: "Actions" as const, label: "Add today's daily to my plan", icon: CalendarPlus, keywords: "leetcode daily planner",
        run: async () => { onClose(); await api.post("/daily/plan", { today: localDay() }).catch(() => undefined); navigate("/planner"); },
      }] : [])] : []),
      { id: "a-theme", group: "Actions", label: `Switch to ${resolved === "dark" ? "light" : "dark"} theme`, icon: resolved === "dark" ? Sun : Moon, keywords: "dark mode light mode appearance", run: () => { setPref(resolved === "dark" ? "light" : "dark"); onClose(); } },
      { id: "a-export", group: "Actions", label: "Export my notes as Markdown", icon: Download, keywords: "download backup obsidian", run: () => { onClose(); window.location.href = "/api/export/notes.zip"; } },
    ];
    const pages: Item[] = [
      ...NAV.flatMap((g) => g.items.filter((n) => !n.soon).map((n) => ({ id: `p-${n.to}`, group: "Pages" as const, label: n.label, hint: g.group, icon: n.icon, run: () => go(n.to) }))),
      ...(me ? [
        { id: "p-profile", group: "Pages" as const, label: "Your profile", icon: UserRound, run: () => go(`/u/${me.username}`) },
        { id: "p-ach", group: "Pages" as const, label: "Achievements", icon: Award, keywords: "badges", run: () => go(`/u/${me.username}#achievements`) },
      ] : []),
      { id: "p-settings", group: "Pages", label: "Settings", icon: FileText, keywords: "account theme export stats card", run: () => go("/settings") },
    ];
    const rank = (list: Item[]) => list
      .map((it) => ({ it, s: Math.max(matchScore(query, it.label), matchScore(query, it.keywords ?? "") * 0.8) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s);
    if (!query.trim()) return [...actions, ...pages];
    // Server search results count as a good match; groups are ordered by their best match.
    const probs = (q.length >= 2 ? problems.data ?? [] : []).map((p) => ({
      s: 75,
      it: {
        id: `x-${p.id}`, group: "Problems" as const, label: problemLabel(p.problem), hint: p.patterns[0] ?? p.problem.tags[0],
        right: <DifficultyBadge value={p.problem.difficulty} />, run: () => go(`/problems/${p.id}`),
      } satisfies Item,
    }));
    const groups = [probs, rank(actions), rank(pages)].filter((g) => g.length).sort((a, b) => b[0].s - a[0].s);
    const out = groups.flatMap((g) => g.map((x) => x.it));
    if (q.length >= 2) out.push({ id: "x-all", group: "Problems", label: `Search all problems and notes for “${q}”`, icon: Search, run: () => go(`/problems?q=${encodeURIComponent(q)}`) });
    return out;
  }, [query, q, problems.data, daily, me, resolved, setPref, go, navigate, onClose, onAddProblem]);

  useEffect(() => setActive(0), [query]);
  useEffect(() => inputRef.current?.focus(), []);
  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(items.length - 1, a + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === "Enter") { e.preventDefault(); items[active]?.run(); }
    else if (e.key === "Escape") { e.preventDefault(); onClose(); }
  };

  let lastGroup = "";
  return (
    <div className="fixed inset-0 z-50 flex animate-fade-in items-start justify-center bg-black/45 p-4 pt-[12vh]" onMouseDown={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Command palette" className="card w-full max-w-xl animate-scale-in overflow-hidden p-0 shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search className="size-4 shrink-0 text-muted" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Search problems, notes, pages and actions…"
            className="h-14 min-w-0 flex-1 bg-transparent text-[15px] text-ink outline-none placeholder:text-muted"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={items[active] ? `${listId}-${active}` : undefined}
          />
          {problems.isFetching && <Spinner className="text-muted" />}
          <kbd className="rounded-md border border-line px-1.5 py-0.5 text-[11px] text-muted">Esc</kbd>
        </div>
        <ul ref={listRef} id={listId} role="listbox" className="max-h-[min(60vh,440px)] overflow-y-auto p-2">
          {items.length === 0 && <li className="px-3 py-8 text-center text-ink-2">{q.length < 2 ? "No matches." : problems.isFetching ? "Searching…" : "Nothing matches that."}</li>}
          {items.map((it, i) => {
            const header = it.group !== lastGroup ? it.group : null;
            lastGroup = it.group;
            const Icon = it.icon;
            return (
              <li key={it.id} role="presentation">
                {header && <p className="px-3 pb-1 pt-2.5 text-[11px] font-medium uppercase tracking-wider text-muted">{header}</p>}
                <div
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  data-index={i}
                  onMouseMove={() => setActive(i)}
                  onClick={() => it.run()}
                  className={clsx("flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5", i === active ? "bg-primary-container text-on-primary-container" : "text-ink")}
                >
                  {Icon ? <Icon className={clsx("size-4 shrink-0", i === active ? "text-primary" : "text-muted")} /> : <span className="size-4 shrink-0" />}
                  <span className="min-w-0 flex-1 truncate">{it.label}</span>
                  {it.hint && <span className="hidden shrink-0 text-[12px] text-muted sm:inline">{it.hint}</span>}
                  {it.right}
                  {i === active && <CornerDownLeft className="size-3.5 shrink-0 text-muted" />}
                </div>
              </li>
            );
          })}
        </ul>
        <div className="flex items-center gap-4 border-t border-line px-4 py-2 text-[11px] text-muted">
          <span><kbd className="font-sans">↑↓</kbd> to move</span>
          <span><kbd className="font-sans">↵</kbd> to open</span>
          <span className="ml-auto">{shortcutLabel} anywhere</span>
        </div>
      </div>
    </div>
  );
}

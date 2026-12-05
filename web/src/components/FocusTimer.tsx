// The Pomodoro engine. Lives above the router so the timer keeps running while you move between
// pages; state is kept in localStorage so a refresh doesn't lose a session in progress.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { api } from "../lib/api";

export type Mode = "focus" | "short" | "long";
export interface Linked { userProblemId?: string; label: string }

interface Saved {
  mode: Mode;
  durations: Record<Mode, number>; // minutes
  endAt: number | null; // running when set
  remainingMs: number; // when paused
  startedAt: number | null; // first start of the current focus block
  linked: Linked | null;
  completedFocus: number; // in a row, for long breaks
}

const KEY = "codeatlas.focus.v1";
const DEFAULTS: Saved = { mode: "focus", durations: { focus: 25, short: 5, long: 15 }, endAt: null, remainingMs: 25 * 60e3, startedAt: null, linked: null, completedFocus: 0 };

function load(): Saved {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULTS, ...JSON.parse(raw) } : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

function beep() {
  try {
    const ctx = new AudioContext();
    [0, 0.25, 0.5].forEach((t) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.2, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + t + 0.2);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.2);
    });
  } catch {
    // no audio available
  }
}

function notify(title: string, body: string) {
  try {
    if ("Notification" in window && Notification.permission === "granted") new Notification(title, { body, icon: "/favicon.svg" });
  } catch {
    // ignore
  }
}

interface FocusApi {
  mode: Mode;
  durations: Record<Mode, number>;
  remainingMs: number;
  running: boolean;
  active: boolean; // a session is in progress (running or paused part-way)
  linked: Linked | null;
  setMode: (m: Mode) => void;
  setDuration: (m: Mode, minutes: number) => void;
  setLinked: (l: Linked | null) => void;
  start: () => void;
  pause: () => void;
  reset: () => void;
  skip: () => void;
}

const Ctx = createContext<FocusApi | null>(null);

export function FocusProvider({ children }: { children: ReactNode }) {
  const [s, setS] = useState<Saved>(load);
  const [now, setNow] = useState(Date.now());
  const qc = useQueryClient();
  const sRef = useRef(s);
  sRef.current = s;

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch {
      // storage unavailable
    }
  }, [s]);

  useEffect(() => {
    if (!s.endAt) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [s.endAt]);

  const remainingMs = s.endAt ? Math.max(0, s.endAt - now) : s.remainingMs;

  const finish = useCallback(async () => {
    const cur = sRef.current;
    if (cur.mode === "focus") {
      const minutes = cur.durations.focus;
      try {
        await api.post("/focus/sessions", { minutes, startedAt: new Date(cur.startedAt ?? Date.now() - minutes * 60e3).toISOString(), userProblemId: cur.linked?.userProblemId, label: cur.linked?.label });
        qc.invalidateQueries({ queryKey: ["focus-stats"] });
      } catch {
        // offline: the session just isn't recorded
      }
      const n = cur.completedFocus + 1;
      const next: Mode = n % 4 === 0 ? "long" : "short";
      beep();
      notify("Focus session done", `Nice work${cur.linked ? ` on ${cur.linked.label}` : ""}. Take a ${cur.durations[next]}-minute break.`);
      setS({ ...cur, mode: next, endAt: null, remainingMs: cur.durations[next] * 60e3, startedAt: null, completedFocus: n });
    } else {
      beep();
      notify("Break's over", "Ready for another focus session?");
      setS({ ...cur, mode: "focus", endAt: null, remainingMs: cur.durations.focus * 60e3, startedAt: null });
    }
  }, [qc]);

  useEffect(() => {
    if (s.endAt && remainingMs <= 0) void finish();
  }, [s.endAt, remainingMs, finish]);

  // Countdown in the tab title while running.
  useEffect(() => {
    const base = "CodeAtlas";
    if (!s.endAt) {
      document.title = base;
      return;
    }
    const sec = Math.ceil(remainingMs / 1000);
    document.title = `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")} · ${s.mode === "focus" ? "Focus" : "Break"} · ${base}`;
  }, [remainingMs, s.endAt, s.mode]);

  const api_ = useMemo<FocusApi>(() => ({
    mode: s.mode,
    durations: s.durations,
    remainingMs,
    running: Boolean(s.endAt),
    active: Boolean(s.endAt) || s.remainingMs < s.durations[s.mode] * 60e3,
    linked: s.linked,
    setMode: (m) => setS((c) => ({ ...c, mode: m, endAt: null, remainingMs: c.durations[m] * 60e3, startedAt: null })),
    setDuration: (m, minutes) => setS((c) => ({ ...c, durations: { ...c.durations, [m]: minutes }, ...(c.mode === m && !c.endAt ? { remainingMs: minutes * 60e3 } : {}) })),
    setLinked: (l) => setS((c) => ({ ...c, linked: l })),
    start: () => setS((c) => ({ ...c, endAt: Date.now() + c.remainingMs, startedAt: c.startedAt ?? Date.now() })),
    pause: () => setS((c) => (c.endAt ? { ...c, endAt: null, remainingMs: Math.max(0, c.endAt - Date.now()) } : c)),
    reset: () => setS((c) => ({ ...c, endAt: null, remainingMs: c.durations[c.mode] * 60e3, startedAt: null })),
    skip: () => setS((c) => {
      const next: Mode = c.mode === "focus" ? "short" : "focus";
      return { ...c, mode: next, endAt: null, remainingMs: c.durations[next] * 60e3, startedAt: null };
    }),
  }), [s, remainingMs]);

  return <Ctx.Provider value={api_}>{children}</Ctx.Provider>;
}

export function useFocus() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useFocus must be used inside FocusProvider");
  return v;
}

export const mmss = (ms: number) => {
  const sec = Math.ceil(ms / 1000);
  return `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
};

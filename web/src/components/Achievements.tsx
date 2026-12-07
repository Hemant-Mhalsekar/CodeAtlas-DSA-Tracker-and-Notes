// Achievement badges: the medal itself, the grid on profiles, and the celebration that pops up
// when something new is earned.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { clsx } from "clsx";
import {
  Award, BookOpen, Brain, Check, Compass, Flag, Flame, Hourglass, Library, Lock, Map as MapIcon, Mountain, PenLine, RotateCcw, Share2,
  Swords, Target, Timer, Trophy, Users, type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo } from "react";
import { Link } from "react-router";
import { useAchievements, useMe } from "../hooks/queries";
import { api, type Achievement, type AchievementTier, type EarnedAchievement } from "../lib/api";
import { formatDate } from "../lib/format";

const ICONS: Record<string, LucideIcon> = {
  check: Check, trophy: Trophy, mountain: Mountain, flame: Flame, pen: PenLine, notebook: BookOpen, library: Library, rotate: RotateCcw,
  brain: Brain, compass: Compass, target: Target, map: MapIcon, timer: Timer, award: Award, hourglass: Hourglass, swords: Swords,
  users: Users, flag: Flag, share: Share2,
};

const TIERS: Record<AchievementTier, { ring: string; label: string }> = {
  bronze: { ring: "from-[#f0b27a] via-[#c7743e] to-[#8a4a20]", label: "Bronze" },
  silver: { ring: "from-[#eef1f6] via-[#a9b1c1] to-[#6d7587]", label: "Silver" },
  gold: { ring: "from-[#ffe08a] via-[#e0a82e] to-[#a8700a]", label: "Gold" },
};

export function Medal({ icon, tier, locked = false, size = 56 }: { icon: string; tier: AchievementTier; locked?: boolean; size?: number }) {
  const Icon = ICONS[icon] ?? Award;
  return (
    <span className={clsx("relative grid shrink-0 place-items-center rounded-full bg-gradient-to-br p-[3px]", locked ? "from-line-strong to-line" : TIERS[tier].ring)} style={{ width: size, height: size }}>
      <span className={clsx("grid size-full place-items-center rounded-full", locked ? "bg-canvas text-muted" : "bg-gradient-to-br from-[#7c5cf0] to-[#4b2bb8] text-white shadow-[inset_0_2px_6px_rgba(255,255,255,0.25)]")}>
        {locked ? <Lock style={{ width: size * 0.32, height: size * 0.32 }} /> : <Icon style={{ width: size * 0.42, height: size * 0.42 }} strokeWidth={2.2} />}
      </span>
    </span>
  );
}

/** Scrolls to the section when the page was opened with #achievements. */
function useScrollToHash(ready: boolean) {
  useEffect(() => {
    if (ready && window.location.hash === "#achievements") setTimeout(() => document.getElementById("achievements")?.scrollIntoView({ behavior: "smooth" }), 150);
  }, [ready]);
}

/** Everything, with progress, for your own profile. */
export function MyAchievements() {
  const { data } = useAchievements();
  useScrollToHash(Boolean(data));
  const groups = useMemo(() => {
    const m = new Map<string, Achievement[]>();
    for (const a of data?.achievements ?? []) m.set(a.group, [...(m.get(a.group) ?? []), a]);
    return [...m];
  }, [data]);
  if (!data) return null;
  return (
    <section id="achievements" className="card scroll-mt-24 p-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-lg font-semibold">Achievements</h2>
        <span className="text-[13px] text-ink-2"><b className="font-semibold text-ink">{data.earned}</b> of {data.total} earned</span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line"><div className="bar-grow h-full rounded-full bg-brand" style={{ width: `${(data.earned / data.total) * 100}%` }} /></div>
      <div className="mt-6 space-y-6">
        {groups.map(([group, list]) => (
          <div key={group}>
            <p className="mb-3 text-xs font-medium uppercase tracking-wider text-muted">{group}</p>
            <ul className="stagger grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {list.map((a) => (
                <li key={a.id} className={clsx("flex items-center gap-3 rounded-2xl border p-3", a.earned ? "border-line bg-surface" : "border-dashed border-line bg-canvas/60")}>
                  <Medal icon={a.icon} tier={a.tier} locked={!a.earned} size={48} />
                  <div className="min-w-0 flex-1">
                    <p className={clsx("truncate font-semibold", !a.earned && "text-ink-2")}>{a.name}</p>
                    <p className="truncate text-[12px] text-ink-2">{a.description}</p>
                    {a.earned ? (
                      <p className="mt-0.5 text-[11px] text-muted">{TIERS[a.tier].label} · {a.earnedAt ? formatDate(a.earnedAt) : ""}</p>
                    ) : (
                      <div className="mt-1.5 flex items-center gap-2">
                        <div className="h-1 flex-1 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-primary/70" style={{ width: `${Math.min(100, (a.progress.current / Math.max(1, a.progress.target)) * 100)}%` }} /></div>
                        <span className="text-[11px] tabular-nums text-muted">{a.progress.current}/{a.progress.target}</span>
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Earned badges only, for someone else's profile. */
export function EarnedBadges({ list }: { list: EarnedAchievement[] }) {
  useScrollToHash(list.length > 0);
  if (!list.length) return null;
  return (
    <section id="achievements" className="card p-6">
      <div className="flex items-baseline justify-between"><h2 className="text-lg font-semibold">Achievements</h2><span className="text-[13px] text-ink-2">{list.length} earned</span></div>
      <ul className="stagger mt-4 flex flex-wrap gap-4">
        {list.map((a) => (
          <li key={a.id} className="group flex w-24 flex-col items-center text-center" title={`${a.name}: ${a.description} (${formatDate(a.earnedAt)})`}>
            <span className="transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:scale-105"><Medal icon={a.icon} tier={a.tier} /></span>
            <span className="mt-2 text-[12px] font-medium leading-tight">{a.name}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

const CONFETTI = ["#7655e9", "#a78bfa", "#e0a82e", "#3ecf7a", "#ff6b6b", "#38bdf8"];

/** Pops up once for anything newly earned, then marks it seen. */
export function AchievementCelebration() {
  const { data: me } = useMe();
  const { data } = useAchievements(Boolean(me));
  const qc = useQueryClient();
  const fresh = (data?.achievements ?? []).filter((a) => a.earned && !a.seen);
  const seen = useMutation({
    mutationFn: async () => api.post("/achievements/seen"),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["achievements"] }),
  });
  const open = fresh.length > 0;
  const close = () => {
    // Hide straight away; the server catches up in the background.
    qc.setQueryData<{ achievements: Achievement[] }>(["achievements"], (d) => d && { ...d, achievements: d.achievements.map((a) => ({ ...a, seen: true })) });
    seen.mutate();
  };
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  // Confetti pieces: fixed positions per render so they don't jump while open.
  const pieces = useMemo(() => Array.from({ length: 36 }, (_, i) => ({
    left: 50 + (Math.cos(i * 2.4) * (20 + (i % 5) * 9)), delay: (i % 9) * 40, color: CONFETTI[i % CONFETTI.length],
    rotate: (i * 47) % 360, drift: ((i % 7) - 3) * 22, size: 6 + (i % 3) * 2,
  })), []);
  if (!open || !me) return null;
  const top = [...fresh].sort((a, b) => ["bronze", "silver", "gold"].indexOf(b.tier) - ["bronze", "silver", "gold"].indexOf(a.tier))[0];
  const rest = fresh.filter((a) => a !== top);
  return (
    <div className="fixed inset-0 z-50 grid animate-fade-in place-items-center bg-black/50 p-4" onMouseDown={close} role="dialog" aria-modal="true" aria-label="Achievement unlocked">
      <div className="card relative w-full max-w-sm animate-scale-in overflow-hidden p-7 text-center" onMouseDown={(e) => e.stopPropagation()}>
        <div aria-hidden className="pointer-events-none absolute inset-0 motion-reduce:hidden">
          {pieces.map((p, i) => (
            <span key={i} className="confetti absolute top-[38%] block rounded-[2px]"
              style={{ left: `${p.left}%`, width: p.size, height: p.size * 0.5, background: p.color, animationDelay: `${p.delay}ms`, ["--drift" as string]: `${p.drift}px`, ["--rot" as string]: `${p.rotate}deg` }} />
          ))}
        </div>
        <div aria-hidden className="absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-primary-container to-transparent" />
        <div className="relative">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">{fresh.length > 1 ? `${fresh.length} achievements unlocked` : "Achievement unlocked"}</p>
          <div className="mx-auto mt-5 w-fit animate-pop"><Medal icon={top.icon} tier={top.tier} size={96} /></div>
          <h2 className="mt-4 text-xl font-bold tracking-tight">{top.name}</h2>
          <p className="mt-1 text-ink-2">{top.description}</p>
          {rest.length > 0 && (
            <ul className="mt-5 flex flex-wrap justify-center gap-2">
              {rest.slice(0, 8).map((a) => <li key={a.id} title={a.name}><Medal icon={a.icon} tier={a.tier} size={36} /></li>)}
              {rest.length > 8 && <li className="grid size-9 place-items-center rounded-full bg-canvas text-[11px] font-semibold text-ink-2">+{rest.length - 8}</li>}
            </ul>
          )}
          <div className="mt-6 flex gap-2">
            <Link to={`/u/${me.username}#achievements`} onClick={close} className="btn-secondary flex-1">See all</Link>
            <button className="btn-primary flex-1" onClick={close} autoFocus>Nice!</button>
          </div>
        </div>
      </div>
    </div>
  );
}

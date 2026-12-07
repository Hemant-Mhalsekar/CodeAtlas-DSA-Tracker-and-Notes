import { clsx } from "clsx";
import { X } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import type { Difficulty, ProblemStatus } from "../lib/api";
import { difficultyLabel, statusLabel } from "../lib/format";

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg viewBox="0 0 32 32" className="size-8 shrink-0" aria-hidden>
        <rect width="32" height="32" rx="9" fill="var(--color-brand)" />
        <path d="M9 16a7 7 0 1 1 7 7" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
        <circle cx="16" cy="16" r="2.5" fill="#fff" />
      </svg>
      {!compact && <span className="font-display text-lg font-bold tracking-tight">CodeAtlas</span>}
    </span>
  );
}

const diffStyles: Record<Difficulty, string> = {
  EASY: "bg-easy-soft text-easy",
  MEDIUM: "bg-medium-soft text-medium",
  HARD: "bg-hard-soft text-hard",
};

export function DifficultyBadge({ value }: { value: Difficulty }) {
  return <span className={clsx("inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium", diffStyles[value])}>{difficultyLabel[value]}</span>;
}

const statusStyles: Record<ProblemStatus, string> = {
  SOLVED: "bg-easy-soft text-easy",
  NEED_REVISION: "bg-medium-soft text-medium",
  HARD_CONCEPT: "bg-hard-soft text-hard",
};

export function StatusBadge({ value }: { value: ProblemStatus }) {
  return <span className={clsx("inline-flex whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium", statusStyles[value])}>{statusLabel[value]}</span>;
}

export function Spinner({ className }: { className?: string }) {
  return <span className={clsx("inline-block size-4 animate-spin rounded-full border-2 border-current border-r-transparent", className)} aria-label="Loading" />;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx("animate-shimmer rounded-lg bg-[linear-gradient(90deg,var(--color-line)_25%,#f4f4f8_50%,var(--color-line)_75%)] bg-[length:200%_100%]", className)} />;
}

export function Alert({ tone = "error", children }: { tone?: "error" | "info" | "success"; children: ReactNode }) {
  const styles = { error: "bg-hard-soft text-hard", info: "bg-primary-container text-on-primary-container", success: "bg-easy-soft text-easy" }[tone];
  return <div role={tone === "error" ? "alert" : "status"} className={clsx("rounded-xl px-3.5 py-2.5 text-[13px]", styles)}>{children}</div>;
}

export function Field({ label, error, children, hint }: { label: string; error?: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-xs text-hard">{error}</span> : hint ? <span className="mt-1 block text-xs text-muted">{hint}</span> : null}
    </label>
  );
}

export function Modal({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex animate-fade-in items-start justify-center overflow-y-auto bg-black/45 p-4 pt-[10vh]" onMouseDown={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className="card w-full max-w-lg animate-scale-in" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-line px-6 py-4">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button className="btn-ghost h-8 px-2" onClick={onClose} aria-label="Close"><X className="size-4" /></button>
        </div>
        <div className="px-6 py-5">{children}</div>
        {footer && <div className="flex justify-end gap-2 border-t border-line px-6 py-4">{footer}</div>}
      </div>
    </div>
  );
}

export function EmptyState({ icon, title, body, action }: { icon: ReactNode; title: string; body: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex animate-rise flex-col items-center px-6 py-14 text-center">
      <div className="mb-4 grid size-12 place-items-center rounded-2xl bg-primary-container text-primary">{icon}</div>
      <h3 className="text-base font-semibold">{title}</h3>
      <p className="mt-1 max-w-sm text-ink-2">{body}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Avatar({ name, src, size = 32 }: { name: string; src?: string | null; size?: number }) {
  const initials = name.split(/[\s_]+/).map((p) => p[0]).join("").slice(0, 2).toUpperCase();
  return src ? (
    <img src={src} alt="" className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} referrerPolicy="no-referrer" />
  ) : (
    <span className="grid shrink-0 place-items-center rounded-full bg-primary-container font-semibold text-primary" style={{ width: size, height: size, fontSize: size * 0.38 }}>
      {initials}
    </span>
  );
}

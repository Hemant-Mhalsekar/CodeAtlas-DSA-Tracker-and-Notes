import { clsx } from "clsx";
import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme, type ThemePref } from "../lib/theme";

/** One-click light/dark switch for headers. */
export function ThemeToggle({ className }: { className?: string }) {
  const { resolved, setPref } = useTheme();
  const next = resolved === "dark" ? "light" : "dark";
  return (
    <button
      className={clsx("relative grid size-9 place-items-center rounded-full border border-line bg-surface text-ink-2 hover:bg-canvas hover:text-ink", className)}
      onClick={() => setPref(next)}
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
    >
      <Sun className={clsx("absolute size-4 transition-all duration-300", resolved === "dark" ? "rotate-90 scale-0 opacity-0" : "rotate-0 scale-100 opacity-100")} />
      <Moon className={clsx("absolute size-4 transition-all duration-300", resolved === "dark" ? "rotate-0 scale-100 opacity-100" : "-rotate-90 scale-0 opacity-0")} />
    </button>
  );
}

const OPTIONS: { value: ThemePref; label: string; icon: typeof Sun }[] = [
  { value: "system", label: "System", icon: Monitor },
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
];

/** System / Light / Dark picker for Settings. */
export function ThemeSelect() {
  const { pref, setPref } = useTheme();
  return (
    <div role="radiogroup" aria-label="Theme" className="inline-grid grid-cols-3 gap-1 rounded-xl bg-canvas p-1">
      {OPTIONS.map(({ value, label, icon: Icon }) => (
        <button key={value} role="radio" aria-checked={pref === value} onClick={() => setPref(value)}
          className={clsx("flex h-9 items-center justify-center gap-1.5 rounded-lg px-4 text-[13px] font-medium transition-colors", pref === value ? "bg-surface text-ink shadow-sm" : "text-ink-2 hover:text-ink")}>
          <Icon className="size-4" /> {label}
        </button>
      ))}
    </div>
  );
}

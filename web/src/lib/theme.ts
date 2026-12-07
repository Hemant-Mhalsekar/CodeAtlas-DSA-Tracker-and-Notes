// Light / dark / follow-the-system theme. public/theme-init.js applies it before first paint;
// this module keeps it in sync afterwards.
import { useSyncExternalStore } from "react";

export type ThemePref = "system" | "light" | "dark";
const KEY = "ca-theme";
const media = typeof window !== "undefined" ? window.matchMedia("(prefers-color-scheme: dark)") : null;
const listeners = new Set<() => void>();

export function getThemePref(): ThemePref {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

export const resolveTheme = (pref: ThemePref): "light" | "dark" => (pref === "system" ? (media?.matches ? "dark" : "light") : pref);

function apply(animate: boolean) {
  const root = document.documentElement;
  const next = resolveTheme(getThemePref());
  if (root.dataset.theme === next) return;
  if (animate && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    root.classList.add("theme-anim");
    setTimeout(() => root.classList.remove("theme-anim"), 300);
  }
  root.dataset.theme = next;
}

export function setThemePref(pref: ThemePref) {
  try {
    if (pref === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, pref);
  } catch {
    // Storage blocked: still switch for this visit.
  }
  apply(true);
  listeners.forEach((l) => l());
}

media?.addEventListener("change", () => {
  if (getThemePref() === "system") {
    apply(true);
    listeners.forEach((l) => l());
  }
});
// Another tab changed it.
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === KEY) {
      apply(true);
      listeners.forEach((l) => l());
    }
  });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Current preference and the theme actually showing. */
export function useTheme() {
  const pref = useSyncExternalStore(subscribe, getThemePref, () => "system" as ThemePref);
  const resolved = useSyncExternalStore(subscribe, () => resolveTheme(getThemePref()), () => "light" as const);
  return { pref, resolved, setPref: setThemePref };
}

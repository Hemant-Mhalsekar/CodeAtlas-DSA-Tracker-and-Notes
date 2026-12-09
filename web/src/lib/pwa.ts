// Installable app (PWA): service worker registration and the install prompt.
import { useSyncExternalStore } from "react";

export const isStandalone = () =>
  typeof window !== "undefined" && (window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);

export const isIOS = () => typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent);

/** Registers the service worker (production only: in dev it would cache Vite's files). */
export function registerServiceWorker() {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js", { scope: "/" })
      .then(() => navigator.serviceWorker.ready)
      // Keep the offline copy in step with the build that's running now.
      .then((reg) => reg.active?.postMessage({ type: "precache" }))
      .catch(() => undefined);
  });
}

/** Asks the service worker to save the whole app for offline use; resolves when it's done. */
export async function saveAppOffline(): Promise<boolean> {
  if (!("serviceWorker" in navigator)) return false;
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sw = reg?.active;
  if (!sw) return false;
  return new Promise((resolve) => {
    const ch = new MessageChannel();
    const timer = setTimeout(() => resolve(false), 30_000);
    ch.port1.onmessage = (e) => {
      clearTimeout(timer);
      resolve(Boolean((e.data as { ok?: boolean }).ok));
    };
    sw.postMessage({ type: "precache" }, [ch.port2]);
  });
}

/** Clears cached API data (on log out, so the next person on this phone sees nothing). */
export function clearOfflineData() {
  navigator.serviceWorker?.controller?.postMessage({ type: "clear-api-cache" });
  try {
    localStorage.removeItem("ca-pending-reviews");
  } catch {
    // ignore
  }
}

// ---- "Install app" (Chrome/Edge/Android give us a prompt event; iPhone needs Share → Add to Home Screen) ----

interface InstallPrompt extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> }
let deferred: InstallPrompt | null = null;
const listeners = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as InstallPrompt;
    listeners.forEach((l) => l());
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    listeners.forEach((l) => l());
  });
}

export function useInstallPrompt() {
  const canPrompt = useSyncExternalStore((l) => (listeners.add(l), () => listeners.delete(l)), () => Boolean(deferred), () => false);
  return {
    installed: isStandalone(),
    canPrompt,
    ios: isIOS(),
    async install() {
      if (!deferred) return false;
      await deferred.prompt();
      const { outcome } = await deferred.userChoice;
      deferred = null;
      listeners.forEach((l) => l());
      return outcome === "accepted";
    },
  };
}

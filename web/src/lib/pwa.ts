// Service worker: offline copy of the website and push notifications. (The installable web app
// was retired in favour of the Android app.)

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

/** Clears cached API data (on log out, so the next person on this phone sees nothing). */
export function clearOfflineData() {
  navigator.serviceWorker?.controller?.postMessage({ type: "clear-api-cache" });
  try {
    localStorage.removeItem("ca-pending-reviews");
  } catch {
    // ignore
  }
}

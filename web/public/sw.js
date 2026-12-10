// CodeAtlas service worker: offline support for the app, push notifications, and opening the app
// when a notification is clicked.
const VERSION = "v2"; // v2: the installable web app (/app) was retired
const STATIC = `ca-static-${VERSION}`; // hashed build files: never change once published
const PAGES = `ca-pages-${VERSION}`; // the app's HTML (one page for every route)
const API = `ca-api-${VERSION}`; // last-seen copies of the data the phone app reads

// Data the phone app can show offline (network first, saved copy when offline).
const OFFLINE_API = [/^\/api\/me$/, /^\/api\/auth\/me$/, /^\/api\/stats\/dashboard$/, /^\/api\/plan$/, /^\/api\/daily$/, /^\/api\/revision\/(queue|decks|cards)$/, /^\/api\/problems(\/[^/]+)?$/, /^\/api\/achievements$/];

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(Promise.all([
    caches.open(PAGES).then((c) => c.addAll(["/", "/theme-init.js", "/favicon.svg"])),
    precacheBuild(),
  ]).catch(() => undefined));
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keep = new Set([STATIC, PAGES, API]);
    for (const key of await caches.keys()) if (key.startsWith("ca-") && !keep.has(key)) await caches.delete(key);
    await self.clients.claim();
  })());
});

/** Saves every file of the current build (listed in /asset-manifest.json) and drops old ones. */
async function precacheBuild() {
  const res = await fetch("/asset-manifest.json", { cache: "no-store" });
  if (!res.ok) return;
  const { files } = await res.json();
  const cache = await caches.open(STATIC);
  const have = new Set((await cache.keys()).map((r) => new URL(r.url).pathname));
  const want = new Set(files);
  for (const f of files) if (!have.has(f)) await cache.add(f).catch(() => undefined);
  for (const f of have) if (!want.has(f)) await cache.delete(f);
}

self.addEventListener("message", (event) => {
  if (event.data?.type === "clear-api-cache") event.waitUntil(caches.delete(API));
  // Sent by the app on every start, so a new deploy gets saved for offline use too.
  // A reply port (if given) hears back once everything is saved.
  if (event.data?.type === "precache") {
    event.waitUntil(precacheBuild().then(() => true, () => false).then((ok) => event.ports[0]?.postMessage({ ok })));
  }
});

async function networkFirst(request, cacheName, cacheKey = request) {
  const cache = await caches.open(cacheName);
  try {
    const res = await fetch(request);
    if (res.ok) await cache.put(cacheKey, res.clone());
    return res;
  } catch (err) {
    const saved = await cache.match(cacheKey, { ignoreVary: true });
    if (saved) return saved;
    throw err;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(STATIC);
  const saved = await cache.match(request, { ignoreVary: true });
  if (saved) return saved;
  const res = await fetch(request);
  if (res.ok) await cache.put(request, res.clone());
  return res;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    // Every route serves the same index.html; keep the latest copy for offline starts.
    event.respondWith(networkFirst(req, PAGES, "/"));
  } else if (url.pathname.startsWith("/assets/")) {
    event.respondWith(cacheFirst(req));
  } else if (url.pathname.startsWith("/api/")) {
    if (OFFLINE_API.some((re) => re.test(url.pathname))) event.respondWith(networkFirst(req, API));
  } else if (/^\/(icons\/|favicon\.svg|theme-init\.js)/.test(url.pathname)) {
    event.respondWith(networkFirst(req, PAGES));
  }
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: "CodeAtlas", body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "CodeAtlas", {
      body: data.body || "",
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: data.tag || "codeatlas",
      data: { url: data.url || "/dashboard" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/dashboard", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (c.url.startsWith(self.location.origin) && "focus" in c) {
          c.navigate(url);
          return c.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});

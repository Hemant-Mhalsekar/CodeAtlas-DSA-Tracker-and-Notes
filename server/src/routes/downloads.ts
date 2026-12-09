import { Router } from "express";

/**
 * Download links for the phone app. GitHub's "latest release" can be an extension release, so the
 * website and the app ask here instead: we look up the newest `app-v*` release and redirect to its APK.
 */
export const downloadsRouter = Router();

const REPO = "Hemant-Mhalsekar/CodeAtlas-DSA-Tracker-and-Notes";
const RELEASES_PAGE = `https://github.com/${REPO}/releases`;
const CACHE_MS = 10 * 60_000;

type Release = { tag_name?: string; draft?: boolean; prerelease?: boolean; html_url?: string; assets?: { name?: string; browser_download_url?: string }[] };
export type AppRelease = { version: string; downloadUrl: string; notesUrl: string | null };

const parts = (v: string) => v.split(".").map(Number);
function newer(a: string, b: string) {
  const x = parts(a), y = parts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d > 0;
  }
  return false;
}

/** The newest published app release that has an APK attached. */
export function latestAppRelease(releases: Release[]): AppRelease | null {
  let best: AppRelease | null = null;
  for (const r of releases) {
    const m = /^app-v(\d+(?:\.\d+){0,3})$/.exec(r.tag_name ?? "");
    if (!m || r.draft || r.prerelease) continue;
    const apk = r.assets?.find((a) => a.name === "codeatlas.apk")?.browser_download_url;
    if (!apk || (best && !newer(m[1], best.version))) continue;
    best = { version: m[1], downloadUrl: apk, notesUrl: r.html_url ?? null };
  }
  return best;
}

/** app-v* versions in a git refs listing, newest first. */
export function appVersionsFromRefs(refs: string): string[] {
  const found = new Set<string>();
  for (const m of refs.matchAll(/refs\/tags\/app-v(\d+(?:\.\d+){0,3})(?=\s|$)/g)) found.add(m[1]);
  return [...found].sort((a, b) => (newer(a, b) ? -1 : newer(b, a) ? 1 : 0));
}

const UA = { "User-Agent": "CodeAtlas" };

/**
 * Reads tags over plain git HTTPS (no API rate limit, which shared hosting IPs often hit) and
 * returns the newest one whose release already has the APK (the build takes a few minutes).
 */
async function fromGitRefs(): Promise<AppRelease | null> {
  const res = await fetch(`https://github.com/${REPO}.git/info/refs?service=git-upload-pack`, { headers: UA, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`git refs ${res.status}`);
  for (const version of appVersionsFromRefs(await res.text()).slice(0, 3)) {
    const downloadUrl = `https://github.com/${REPO}/releases/download/app-v${version}/codeatlas.apk`;
    const head = await fetch(downloadUrl, { method: "HEAD", redirect: "manual", headers: UA, signal: AbortSignal.timeout(8000) });
    if (head.status >= 200 && head.status < 400) return { version, downloadUrl, notesUrl: `https://github.com/${REPO}/releases/tag/app-v${version}` };
  }
  return null;
}

async function fromApi(): Promise<AppRelease | null> {
  const res = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=50`, {
    headers: { Accept: "application/vnd.github+json", ...UA },
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`GitHub API ${res.status}`);
  return latestAppRelease((await res.json()) as Release[]);
}

let cache: { at: number; value: AppRelease | null } | null = null;

async function lookup(): Promise<AppRelease | null> {
  // A found release is kept for 10 minutes; "nothing yet" only for 2, so a new release shows up soon.
  if (cache && Date.now() - cache.at < (cache.value ? CACHE_MS : 2 * 60_000)) return cache.value;
  let value: AppRelease | null = null;
  for (const source of [fromGitRefs, fromApi]) {
    try {
      value = await source();
      if (value) break;
    } catch {
      // try the next source
    }
  }
  if (value || !cache?.value) cache = { at: Date.now(), value };
  return value ?? cache?.value ?? null; // keep serving the last good answer if GitHub is unreachable
}

/** Redirects to the newest APK (or the releases page if there isn't one yet). */
downloadsRouter.get("/app", async (_req, res) => {
  const latest = await lookup();
  res.redirect(302, latest?.downloadUrl ?? RELEASES_PAGE);
});

/** The newest app version, so the app can offer an update. */
downloadsRouter.get("/app/latest", async (_req, res) => {
  res.json({ latest: await lookup(), releasesUrl: RELEASES_PAGE });
});

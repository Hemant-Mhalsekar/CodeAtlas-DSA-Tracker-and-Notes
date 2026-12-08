// Builds the extension into dist/ (load that folder in chrome://extensions with "Load unpacked").
//   npm run build -w extension            production build
//   npm run watch -w extension            rebuild on change
//   npm run zip -w extension              build + codeatlas-extension.zip (the GitHub release)
//   npm run zip:store -w extension        build + codeatlas-extension-store.zip for the Chrome Web Store
// GitHub builds carry a fixed public key (public-key.txt) so every version has the same extension
// ID: loading a new version replaces the old one and keeps the connection. The Web Store assigns
// its own key, so store builds leave it out.
// Set CODEATLAS_URL to point the extension at another CodeAtlas site (default: the live site).
// localhost is only trusted in watch mode or with CODEATLAS_DEV=1, never in a release build.
import * as esbuild from "esbuild";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";

const watch = process.argv.includes("--watch");
const zip = process.argv.includes("--zip");
const forStore = process.argv.includes("--store");
const pkg = JSON.parse(await readFile(new URL("./package.json", import.meta.url), "utf8"));

const SITE_URL = (process.env.CODEATLAS_URL ?? "https://codeatlas-dsa-tracker-and-notes.vercel.app").replace(/\/+$/, "");
const DEV_URL = "http://localhost:5173";
const dev = watch || process.env.CODEATLAS_DEV === "1";
const sites = [...new Set(dev ? [SITE_URL, DEV_URL] : [SITE_URL])];

await rm("dist", { recursive: true, force: true });
await mkdir("dist", { recursive: true });
await cp("static", "dist", { recursive: true });

const manifest = {
  manifest_version: 3,
  name: "CodeAtlas — LeetCode Tracker & Notes",
  short_name: "CodeAtlas",
  version: pkg.version,
  description: "Track LeetCode progress in CodeAtlas: import your history, note every Accepted solve, and see your notes on problem pages.",
  icons: { 16: "icons/icon16.png", 32: "icons/icon32.png", 48: "icons/icon48.png", 128: "icons/icon128.png" },
  action: { default_popup: "popup.html", default_title: "CodeAtlas", default_icon: { 16: "icons/icon16.png", 32: "icons/icon32.png" } },
  background: { service_worker: "background.js", type: "module" },
  ...(forStore ? {} : { key: (await readFile(new URL("./public-key.txt", import.meta.url), "utf8")).trim() }),
  permissions: ["storage"],
  host_permissions: ["https://leetcode.com/*", ...sites.map((s) => `${s}/*`)],
  content_scripts: [
    { matches: ["https://leetcode.com/*"], js: ["leetcode.js"], run_at: "document_idle" },
    { matches: sites.map((s) => `${s}/*`), js: ["bridge.js"], run_at: "document_start" },
  ],
};
await writeFile("dist/manifest.json", JSON.stringify(manifest, null, 2));

const options = {
  entryPoints: { background: "src/background.ts", leetcode: "src/leetcode.ts", bridge: "src/bridge.ts", popup: "src/popup.ts" },
  outdir: "dist",
  bundle: true,
  format: "esm",
  target: "chrome114",
  minify: !watch,
  sourcemap: watch ? "inline" : false,
  define: {
    __SITE_URL__: JSON.stringify(SITE_URL),
    __ALLOWED_SITES__: JSON.stringify(sites),
    __VERSION__: JSON.stringify(pkg.version),
    // Automated UI tests need to reach into the note box; real builds keep its shadow root closed.
    // Store builds have no fixed key; if one is loaded unpacked, the popup says to use the GitHub zip.
    __STORE_BUILD__: JSON.stringify(forStore),
    __OPEN_SHADOW__: JSON.stringify(process.env.CODEATLAS_TEST === "1"),
  },
  logLevel: "info",
};

if (watch) {
  const ctx = await esbuild.context(options);
  await ctx.watch();
  console.log("Watching for changes… reload the extension in chrome://extensions after edits.");
} else {
  // Content scripts can't be ES modules; build them as IIFE.
  await esbuild.build({ ...options, entryPoints: { background: "src/background.ts", popup: "src/popup.ts" } });
  await esbuild.build({ ...options, format: "iife", entryPoints: { leetcode: "src/leetcode.ts", bridge: "src/bridge.ts" } });
  console.log(`Built CodeAtlas extension v${pkg.version} → dist/  (sites: ${sites.join(", ")})`);
  if (zip) {
    const name = forStore ? "codeatlas-extension-store.zip" : "codeatlas-extension.zip";
    await rm(name, { force: true });
    execFileSync("zip", ["-qr", `../${name}`, "."], { cwd: "dist" });
    console.log(`Packed ${name}`);
  }
}

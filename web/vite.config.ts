import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

/** Writes dist/asset-manifest.json (every built JS/CSS/font file) so the service worker can save
 *  the whole app for offline use, including pages that haven't been opened yet. */
function assetManifest(): Plugin {
  return {
    name: "codeatlas-asset-manifest",
    apply: "build",
    generateBundle(_options, bundle) {
      const files = Object.keys(bundle).filter((f) => f.startsWith("assets/")).map((f) => `/${f}`).sort();
      this.emitFile({ type: "asset", fileName: "asset-manifest.json", source: JSON.stringify({ files }) });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), assetManifest()],
  server: {
    port: 5173,
    // The API is served from the same origin in dev (and via a rewrite in production),
    // so the login cookie stays first-party.
    proxy: { "/api": { target: "http://localhost:4000", changeOrigin: false } },
  },
  build: {
    rollupOptions: {
      output: {
        // Framework code changes rarely: keep it in its own file so browsers keep it cached across
        // CodeAtlas updates. Charts get their own file too (only chart pages load it).
        advancedChunks: {
          groups: [
            { name: "react", test: /node_modules[\\/](react|react-dom|react-router|scheduler)[\\/]/ },
            // All icons in one small file instead of a dozen tiny ones.
            { name: "icons", test: /node_modules[\\/]lucide-react[\\/]/ },
            { name: "data", test: /node_modules[\\/](@tanstack|axios)[\\/]/ },
            { name: "charts", test: /node_modules[\\/](recharts|d3-[^\\/]+|victory-vendor|es-toolkit|decimal\.js-light|eventemitter3|immer|reselect|redux|@reduxjs|react-redux|use-sync-external-store)[\\/]/ },
          ],
        },
      },
    },
  },
  // `vite preview` serves the production build the same way (used to test the security headers).
  preview: { port: 4173, proxy: { "/api": { target: "http://localhost:4000", changeOrigin: false } } },
});

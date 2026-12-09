import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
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

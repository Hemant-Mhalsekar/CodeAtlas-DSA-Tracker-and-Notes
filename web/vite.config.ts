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
  // `vite preview` serves the production build the same way (used to test the security headers).
  preview: { port: 4173, proxy: { "/api": { target: "http://localhost:4000", changeOrigin: false } } },
});

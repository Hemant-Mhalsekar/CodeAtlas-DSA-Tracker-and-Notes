import { defineConfig } from "vitest/config";

export default defineConfig({
  define: {
    __SITE_URL__: JSON.stringify("https://codeatlas.test"),
    __ALLOWED_SITES__: JSON.stringify(["https://codeatlas.test"]),
    __VERSION__: JSON.stringify("0.0.0-test"),
    __STORE_BUILD__: "false",
  },
});

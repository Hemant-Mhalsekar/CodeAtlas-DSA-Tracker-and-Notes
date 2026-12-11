import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    env: {
      NODE_ENV: "test",
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@localhost:5432/codeatlas_test",
      JWT_SECRET: "test-secret-test-secret-test-secret",
      CRON_SECRET: "test-cron-secret",
      ADMIN_USERNAMES: "boss",
    },
    globalSetup: ["./test/globalSetup.ts"],
    fileParallelism: false,
  },
});

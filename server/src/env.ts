import { z } from "zod";

// Accept "https://x.app/" as well as "https://x.app": we append paths like "/api/..." to these.
const baseUrl = (fallback: string) =>
  z.string().trim().url().default(fallback).transform((u) => u.replace(/\/+$/, ""));

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  JWT_SECRET: z.string().min(16, "JWT_SECRET must be at least 16 characters"),
  CLIENT_URL: baseUrl("http://localhost:5173"),
  SERVER_URL: baseUrl("http://localhost:5173"),
  PORT: z.coerce.number().default(4000),
  GOOGLE_CLIENT_ID: z.string().trim().optional().default(""),
  GOOGLE_CLIENT_SECRET: z.string().trim().optional().default(""),
  SYNC_CRON: z.string().default("0 */6 * * *"),
  // Shared secret for the scheduled GitHub Action that wakes the server and runs the sync.
  CRON_SECRET: z.string().optional().default(""),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment variables:\n" + z.prettifyError(parsed.error));
  process.exit(1);
}

export const env = parsed.data;
export const googleEnabled = Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
export const isProd = env.NODE_ENV === "production";

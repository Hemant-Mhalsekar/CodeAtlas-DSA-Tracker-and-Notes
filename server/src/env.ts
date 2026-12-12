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
  // Email via Brevo (https://brevo.com, preferred) or Resend. Without a key, email is switched off.
  BREVO_API_KEY: z.string().trim().optional().default(""),
  RESEND_API_KEY: z.string().trim().optional().default(""),
  EMAIL_FROM: z.string().trim().default("CodeAtlas <onboarding@resend.dev>"),
  // Browser push (Web Push / VAPID). Generate with: npx web-push generate-vapid-keys
  VAPID_PUBLIC_KEY: z.string().trim().optional().default(""),
  VAPID_PRIVATE_KEY: z.string().trim().optional().default(""),
  VAPID_SUBJECT: z.string().trim().default("mailto:codeatlas@example.com"),
  // AI helpers via any OpenAI-compatible API; NVIDIA's API catalog by default. No key = AI off.
  NVIDIA_API_KEY: z.string().trim().optional().default(""),
  AI_BASE_URL: baseUrl("https://integrate.api.nvidia.com/v1"),
  // Comma-separated: the first model that answers is used (catalogs retire models now and then).
  AI_MODEL: z.string().trim().default("z-ai/glm-5.3-flash,nvidia/nemotron-3.5-lightning-30b-a3b,minimaxai/minimax-m3.1-flash,mistralai/mistral-large-4-1t-a52b"),
  AI_DAILY_LIMIT: z.coerce.number().int().min(1).max(500).default(20),
  // Calls per minute we allow ourselves to the AI provider (NVIDIA's free tier allows about 40).
  AI_RATE_LIMIT: z.coerce.number().int().min(1).max(1000).default(36),
  // Who can open /admin on the website: account IDs (preferred: they can never be taken over),
  // or usernames (older setting, still accepted). Comma-separated.
  ADMIN_USER_IDS: z.string().default("").transform((v) => v.split(",").map((u) => u.trim()).filter(Boolean)),
  ADMIN_USERNAMES: z.string().default("").transform((v) => v.split(",").map((u) => u.trim().toLowerCase()).filter(Boolean)),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment variables:\n" + z.prettifyError(parsed.error));
  process.exit(1);
}

export const env = parsed.data;
export const googleEnabled = Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
export const emailProvider: "brevo" | "resend" | null = env.BREVO_API_KEY ? "brevo" : env.RESEND_API_KEY ? "resend" : null;
export const emailEnabled = Boolean(emailProvider);
/** A setup mistake that stops email working, shown on the admin page and logged at start-up. */
export const emailWarning =
  emailProvider === "brevo" && /resend\.dev/i.test(env.EMAIL_FROM)
    ? "EMAIL_FROM still points at Resend's test sender. Set it to your Brevo sender, e.g. CodeAtlas <you@gmail.com>."
    : emailProvider && !/@/.test(env.EMAIL_FROM)
      ? "EMAIL_FROM has no email address in it."
      : null;
if (emailWarning) console.warn(`[email] ${emailWarning}`);
export const aiEnabled = Boolean(env.NVIDIA_API_KEY);
export const pushEnabled = Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY);
export const isProd = env.NODE_ENV === "production";

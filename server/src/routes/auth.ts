import { Router } from "express";
import bcrypt from "bcryptjs";
import passport from "passport";
import { Strategy as GoogleStrategy } from "passport-google-oauth20";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/index.js";
import { users, type User } from "../db/schema.js";
import { env, googleEnabled } from "../env.js";
import { clearSessionCookie, setSessionCookie } from "../lib/auth.js";
import { conflict, HttpError } from "../lib/http.js";
import { publicUser, slugifyUsername } from "../lib/users.js";
import { cleanupDemoUsers, createDemoSandbox, liveDemoCount, MAX_LIVE_DEMOS } from "../services/demo.js";
import { currentUser, requireAuth } from "../middleware/requireAuth.js";

export const authRouter = Router();

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skip: () => env.NODE_ENV === "test",
  // In production every request reaches us through Vercel's proxy, so IPs aren't reliable.
  // Limit per email address instead (falls back to IP when there's no email).
  keyGenerator: (req) => {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    return email ? `email:${email}` : ipKeyGenerator(req.ip ?? "unknown");
  },
  message: { error: "Too many attempts. Try again in a few minutes.", code: "rate_limited" },
});

const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{3,24}$/, "3–24 characters: letters, numbers and underscores");

const signupSchema = z.object({
  email: z.email("Enter a valid email").trim().toLowerCase(),
  password: z.string().min(8, "At least 8 characters").max(200),
  username: usernameSchema,
  displayName: z.string().trim().max(60).optional(),
});

authRouter.get("/config", (_req, res) => {
  res.json({ google: googleEnabled });
});

authRouter.post("/signup", limiter, async (req, res) => {
  const input = signupSchema.parse(req.body);
  const emailTaken = await db.query.users.findFirst({ where: eq(users.email, input.email) });
  if (emailTaken) throw conflict("An account with this email already exists.", "email_taken");
  const nameTaken = await db.query.users.findFirst({ where: eq(users.username, input.username) });
  if (nameTaken) throw conflict("That username is taken.", "username_taken");

  const [user] = await db
    .insert(users)
    .values({
      email: input.email,
      username: input.username,
      displayName: input.displayName || input.username,
      passwordHash: await bcrypt.hash(input.password, 12),
    })
    .returning();
  setSessionCookie(res, user.id);
  res.status(201).json({ user: publicUser(user) });
});

const loginSchema = z.object({ email: z.string().trim().toLowerCase(), password: z.string() });

authRouter.post("/login", limiter, async (req, res) => {
  const input = loginSchema.parse(req.body);
  const user = await db.query.users.findFirst({ where: eq(users.email, input.email) });
  const ok = user?.passwordHash ? await bcrypt.compare(input.password, user.passwordHash) : false;
  if (!user || !ok) {
    throw new HttpError(
      401,
      user && !user.passwordHash ? "This account uses Google sign-in." : "Wrong email or password.",
      "invalid_credentials",
    );
  }
  setSessionCookie(res, user.id);
  res.json({ user: publicUser(user) });
});

// "Try the demo": a private sample account for this visitor, deleted after 24 hours.
const demoLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 6,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skip: () => env.NODE_ENV === "test",
  // Behind Vercel's proxy, the visitor's address is the first entry of X-Forwarded-For.
  keyGenerator: (req) => ipKeyGenerator(String(req.headers["x-forwarded-for"] ?? req.ip ?? "unknown").split(",")[0].trim()),
  message: { error: "You've started a few demos already. Try again in an hour, or create a free account.", code: "rate_limited" },
});

authRouter.post("/demo", demoLimiter, async (_req, res) => {
  await cleanupDemoUsers();
  if ((await liveDemoCount()) >= MAX_LIVE_DEMOS) throw new HttpError(503, "The demo is busy right now. Please try again in a little while.", "demo_busy");
  const id = await createDemoSandbox();
  const user = (await db.query.users.findFirst({ where: eq(users.id, id) }))!;
  setSessionCookie(res, user.id);
  res.status(201).json({ user: publicUser(user) });
});

authRouter.post("/logout", (_req, res) => {
  clearSessionCookie(res);
  res.status(204).end();
});

authRouter.get("/me", requireAuth, (req, res) => {
  res.json({ user: publicUser(currentUser(req)) });
});

// ---- Google OAuth (enabled only when GOOGLE_CLIENT_ID / SECRET are set) ----

async function uniqueUsername(base: string): Promise<string> {
  const root = slugifyUsername(base).slice(0, 18);
  for (let i = 0; i < 20; i++) {
    const candidate = i === 0 ? root : `${root}_${Math.floor(Math.random() * 9000 + 1000)}`;
    const taken = await db.query.users.findFirst({ where: eq(users.username, candidate) });
    if (!taken && candidate.length >= 3) return candidate;
  }
  return `coder_${Date.now().toString(36)}`;
}

if (googleEnabled) {
  passport.use(
    new GoogleStrategy(
      {
        clientID: env.GOOGLE_CLIENT_ID,
        clientSecret: env.GOOGLE_CLIENT_SECRET,
        callbackURL: `${env.SERVER_URL}/api/auth/google/callback`,
      },
      async (_at, _rt, profile, done) => {
        try {
          const email = profile.emails?.find((e) => e.verified)?.value?.toLowerCase() ?? profile.emails?.[0]?.value?.toLowerCase();
          if (!email) return done(null, false);
          let user: User | undefined = await db.query.users.findFirst({ where: eq(users.googleId, profile.id) });
          if (!user) {
            const byEmail = await db.query.users.findFirst({ where: eq(users.email, email) });
            if (byEmail) {
              [user] = await db.update(users).set({ googleId: profile.id }).where(eq(users.id, byEmail.id)).returning();
            } else {
              [user] = await db
                .insert(users)
                .values({
                  email,
                  googleId: profile.id,
                  username: await uniqueUsername(email.split("@")[0]),
                  displayName: profile.displayName || null,
                  avatarUrl: profile.photos?.[0]?.value ?? null,
                })
                .returning();
            }
          }
          done(null, user);
        } catch (e) {
          done(e as Error);
        }
      },
    ),
  );

  authRouter.get("/google", passport.authenticate("google", { scope: ["profile", "email"], session: false }));
  authRouter.get(
    "/google/callback",
    passport.authenticate("google", { session: false, failureRedirect: `${env.CLIENT_URL}/login?error=google` }),
    (req, res) => {
      const user = req.user as User;
      setSessionCookie(res, user.id);
      res.redirect(`${env.CLIENT_URL}${user.leetcodeUsername ? "/dashboard" : "/connect"}`);
    },
  );
} else {
  authRouter.get("/google", (_req, res) => res.redirect(`${env.CLIENT_URL}/login?error=google_disabled`));
}

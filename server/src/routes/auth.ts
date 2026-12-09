import { Router } from "express";
import bcrypt from "bcryptjs";
import passport from "passport";
import { Strategy as GoogleStrategy } from "passport-google-oauth20";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db/index.js";
import { users, type User } from "../db/schema.js";
import { env, googleEnabled, isProd } from "../env.js";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { clearSessionCookie, setSessionCookie, signAppSession } from "../lib/auth.js";
import { conflict, HttpError } from "../lib/http.js";
import { publicUser, slugifyUsername } from "../lib/users.js";
import { clientKey } from "../middleware/security.js";
import { cleanupDemoUsers, createDemoSandbox, liveDemoCount, MAX_LIVE_DEMOS } from "../services/demo.js";
import { currentUser, requireAuth, requireCookieSession } from "../middleware/requireAuth.js";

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
  setSessionCookie(res, user);
  res.status(201).json({ user: publicUser(user) });
});

const loginSchema = z.object({ email: z.string().trim().toLowerCase(), password: z.string() });

// Compared against when the email is unknown, so failed logins take the same time either way.
const DUMMY_HASH = bcrypt.hashSync("codeatlas-timing-guard", 12);

authRouter.post("/login", limiter, async (req, res) => {
  const input = loginSchema.parse(req.body);
  const user = await db.query.users.findFirst({ where: eq(users.email, input.email) });
  const ok = await bcrypt.compare(input.password, user?.passwordHash ?? DUMMY_HASH) && Boolean(user?.passwordHash);
  if (!user || !ok) {
    throw new HttpError(
      401,
      user && !user.passwordHash ? "This account uses Google sign-in." : "Wrong email or password.",
      "invalid_credentials",
    );
  }
  setSessionCookie(res, user);
  res.json({ user: publicUser(user) });
});

// ---- Phone app sign-in ----
// The app gets a bearer token instead of a cookie: by email and password, or with a short code
// shown on the website (for accounts that sign in with Google).

authRouter.post("/app/login", limiter, async (req, res) => {
  const input = loginSchema.parse(req.body);
  const user = await db.query.users.findFirst({ where: eq(users.email, input.email) });
  const ok = await bcrypt.compare(input.password, user?.passwordHash ?? DUMMY_HASH) && Boolean(user?.passwordHash);
  if (!user || !ok) {
    throw new HttpError(401, user && !user.passwordHash ? "This account uses Google sign-in. Use a code from the website instead." : "Wrong email or password.", "invalid_credentials");
  }
  res.json({ token: signAppSession(user.id, user.sessionVersion), user: publicUser(user) });
});

const CODE_TTL_MS = 10 * 60 * 1000;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O or 1/I
const appCodes = new Map<string, { userId: string; expires: number }>();
const newCode = () => Array.from(randomBytes(8), (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");

/** From the website: a one-time code to type into the phone app. */
authRouter.post("/app/code", requireAuth, requireCookieSession, (req, res) => {
  const user = currentUser(req);
  const now = Date.now();
  for (const [c, v] of appCodes) if (v.expires < now || v.userId === user.id) appCodes.delete(c);
  const code = newCode();
  appCodes.set(code, { userId: user.id, expires: now + CODE_TTL_MS });
  res.status(201).json({ code, expiresAt: new Date(now + CODE_TTL_MS).toISOString() });
});

const exchangeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skip: () => env.NODE_ENV === "test",
  keyGenerator: clientKey,
  message: { error: "Too many tries. Wait a few minutes and get a new code.", code: "rate_limited" },
});

/** From the app: trade the code for a session. Each code works once. */
authRouter.post("/app/exchange", exchangeLimiter, async (req, res) => {
  const { code } = z.object({ code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{8}$/, "Codes are 8 letters and numbers.") })
    .parse({ code: String(req.body?.code ?? "").replace(/[\s-]/g, "") });
  const entry = appCodes.get(code);
  appCodes.delete(code);
  if (!entry || entry.expires < Date.now()) throw new HttpError(401, "That code is wrong or has expired. Get a new one in Settings on the website.", "invalid_code");
  const user = await db.query.users.findFirst({ where: eq(users.id, entry.userId) });
  if (!user) throw new HttpError(401, "That account no longer exists.", "invalid_code");
  res.json({ token: signAppSession(user.id, user.sessionVersion), user: publicUser(user) });
});

// "Try the demo": a private sample account for this visitor, deleted after 24 hours.
const demoLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 6,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skip: () => env.NODE_ENV === "test",
  // Behind Vercel's proxy, the visitor's address is the first entry of X-Forwarded-For.
  keyGenerator: clientKey,
  message: { error: "You've started a few demos already. Try again in an hour, or create a free account.", code: "rate_limited" },
});

authRouter.post("/demo", demoLimiter, async (_req, res) => {
  await cleanupDemoUsers();
  if ((await liveDemoCount()) >= MAX_LIVE_DEMOS) throw new HttpError(503, "The demo is busy right now. Please try again in a little while.", "demo_busy");
  const id = await createDemoSandbox();
  const user = (await db.query.users.findFirst({ where: eq(users.id, id) }))!;
  setSessionCookie(res, user);
  res.status(201).json({ user: publicUser(user) });
});

authRouter.post("/logout", (_req, res) => {
  clearSessionCookie(res);
  res.status(204).end();
});

/** Signs out every browser and device (including this one) by invalidating all existing sessions. */
authRouter.post("/logout-all", requireAuth, async (req, res) => {
  const user = currentUser(req);
  await db.update(users).set({ sessionVersion: sql`${users.sessionVersion} + 1` }).where(eq(users.id, user.id));
  clearSessionCookie(res);
  res.status(204).end();
});

/** Permanently deletes the account and everything in it. The username must be typed to confirm. */
authRouter.delete("/account", requireAuth, async (req, res) => {
  const user = currentUser(req);
  const { confirm } = z.object({ confirm: z.string().trim() }).parse(req.body);
  if (confirm.toLowerCase() !== user.username.toLowerCase()) throw new HttpError(400, "Type your username exactly to confirm.", "confirm_mismatch");
  await db.delete(users).where(eq(users.id, user.id));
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
          // Only a Google-verified email may create an account or attach to an existing one.
          const email = profile.emails?.find((e) => (e as { verified?: boolean | string }).verified === true || (e as { verified?: boolean | string }).verified === "true")?.value?.toLowerCase();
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

  // OAuth `state`: a random value kept in a short-lived cookie and checked on the way back, so another
  // site can't complete a Google login in your browser (login CSRF).
  const STATE_COOKIE = "ca_oauth_state";
  const stateCookie = { httpOnly: true, secure: isProd, sameSite: "lax" as const, path: "/api/auth/google", maxAge: 10 * 60 * 1000 };
  authRouter.get("/google", (req, res, next) => {
    const state = randomBytes(24).toString("base64url");
    res.cookie(STATE_COOKIE, state, stateCookie);
    passport.authenticate("google", { scope: ["profile", "email"], session: false, state })(req, res, next);
  });
  authRouter.get(
    "/google/callback",
    (req, res, next) => {
      const expected = req.cookies?.[STATE_COOKIE];
      const given = typeof req.query.state === "string" ? req.query.state : "";
      res.clearCookie(STATE_COOKIE, { ...stateCookie, maxAge: undefined });
      const ok = expected && given && expected.length === given.length && timingSafeEqual(Buffer.from(expected), Buffer.from(given));
      if (!ok) return res.redirect(`${env.CLIENT_URL}/login?error=google`);
      next();
    },
    passport.authenticate("google", { session: false, failureRedirect: `${env.CLIENT_URL}/login?error=google` }),
    (req, res) => {
      const user = req.user as User;
      setSessionCookie(res, user);
      res.redirect(`${env.CLIENT_URL}${user.leetcodeUsername ? "/dashboard" : "/connect"}`);
    },
  );
} else {
  authRouter.get("/google", (_req, res) => res.redirect(`${env.CLIENT_URL}/login?error=google_disabled`));
}

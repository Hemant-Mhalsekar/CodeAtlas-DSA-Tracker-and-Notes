import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import passport from "passport";
import { env } from "./env.js";
import { errorHandler, notFoundHandler } from "./middleware/error.js";
import { apiLimiter, securityHeaders } from "./middleware/security.js";
import { authRouter } from "./routes/auth.js";
import { leetcodeRouter } from "./routes/leetcode.js";
import { problemsRouter } from "./routes/problems.js";
import { statsRouter } from "./routes/stats.js";
import { internalRouter } from "./routes/internal.js";
import { extensionRouter } from "./routes/extension.js";
import { revisionRouter } from "./routes/revision.js";
import { socialRouter } from "./routes/social.js";
import { learnRouter } from "./routes/learn.js";
import { planningRouter } from "./routes/planning.js";
import { insightsRouter } from "./routes/insights.js";
import { challengesRouter } from "./routes/challenges.js";
import { sharedRouter } from "./routes/shared.js";
import { mocksRouter } from "./routes/mocks.js";
import { notificationsRouter } from "./routes/notifications.js";
import { achievementsRouter } from "./routes/achievements.js";
import { cardRouter } from "./routes/card.js";
import { dailyRouter } from "./routes/daily.js";
import { exportRouter } from "./routes/export.js";
import { companiesRouter } from "./routes/companies.js";
import { downloadsRouter } from "./routes/downloads.js";
import { voiceRouter } from "./routes/voice.js";
import { adminRouter } from "./routes/admin.js";
import { aiRouter } from "./routes/ai.js";

export function createApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(securityHeaders);
  app.use(apiLimiter);
  app.use(cors({ origin: env.CLIENT_URL, credentials: true }));
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());
  app.use(passport.initialize());

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });
  app.use("/api/auth", authRouter);
  app.use("/api/leetcode", leetcodeRouter);
  app.use("/api/problems", problemsRouter);
  app.use("/api/stats", statsRouter);
  app.use("/api/internal", internalRouter);
  app.use("/api/extension", extensionRouter);
  app.use("/api/revision", revisionRouter);
  app.use("/api/learn", learnRouter);
  app.use("/api/challenges", challengesRouter);
  app.use("/api/shared", sharedRouter);
  app.use("/api/mocks", mocksRouter);
  app.use("/api/notifications", notificationsRouter);
  app.use("/api/achievements", achievementsRouter);
  app.use("/api/card", cardRouter);
  app.use("/api/daily", dailyRouter);
  app.use("/api/export", exportRouter);
  app.use("/api/companies", companiesRouter);
  app.use("/api/downloads", downloadsRouter);
  app.use("/api/voice", voiceRouter);
  app.use("/api/ai", aiRouter);
  app.use("/api/admin", adminRouter);
  app.use("/api", insightsRouter);
  // socialRouter first: it serves public profiles to logged-out visitors before requiring auth.
  app.use("/api", socialRouter);
  app.use("/api", planningRouter);

  app.use("/api", notFoundHandler);
  app.use(errorHandler);
  return app;
}

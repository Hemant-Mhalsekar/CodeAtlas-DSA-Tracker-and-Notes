import type { NextFunction, Request, Response } from "express";
import rateLimit, { ipKeyGenerator } from "express-rate-limit";
import { env } from "../env.js";

/** Headers for every API response. The website itself gets its headers from web/vercel.json. */
export function securityHeaders(_req: Request, res: Response, next: NextFunction) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin");
  res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()");
  // API responses are JSON (plus one tiny unsubscribe page that only needs inline styles).
  res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  if (env.NODE_ENV === "production") res.setHeader("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  next();
}

/** Behind Vercel's proxy, the visitor's address is the first entry of X-Forwarded-For. */
export const clientKey = (req: Request) => ipKeyGenerator(String(req.headers["x-forwarded-for"] ?? req.ip ?? "unknown").split(",")[0].trim());

/** A generous per-visitor ceiling for the whole API, against scripted abuse. */
export const apiLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: 1000,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skip: (req) => env.NODE_ENV === "test" || req.path === "/api/health" || req.path.startsWith("/api/internal/"),
  keyGenerator: clientKey,
  message: { error: "Too many requests. Slow down and try again in a few minutes.", code: "rate_limited" },
});

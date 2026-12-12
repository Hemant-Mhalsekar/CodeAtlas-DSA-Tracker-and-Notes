import type { NextFunction, Request, Response } from "express";
import { ZodError, z } from "zod";
import { HttpError } from "../lib/http.js";

export function notFoundHandler(_req: Request, res: Response) {
  res.status(404).json({ error: "Route not found.", code: "not_found" });
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    const fields = z.flattenError(err).fieldErrors;
    // Pages without per-field messages still show the first problem in plain words.
    const first = Object.values(fields).flat().find((m): m is string => typeof m === "string" && !m.startsWith("Invalid") && !m.startsWith("Too "));
    res.status(400).json({ error: first ?? "Please check the highlighted fields.", code: "validation", fields });
    return;
  }
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message, code: err.code });
    return;
  }
  // Malformed or oversized request bodies (from express.json) are the client's mistake, not a server error.
  const type = (err as { type?: string })?.type;
  if (type === "entity.parse.failed") return void res.status(400).json({ error: "That request couldn't be read.", code: "bad_json" });
  if (type === "entity.too.large") return void res.status(413).json({ error: "That request is too large.", code: "too_large" });
  console.error(err);
  res.status(500).json({ error: "Something went wrong on our side.", code: "internal" });
}

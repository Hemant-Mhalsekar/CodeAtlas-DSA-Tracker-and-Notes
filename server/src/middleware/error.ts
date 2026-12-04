import type { NextFunction, Request, Response } from "express";
import { ZodError, z } from "zod";
import { HttpError } from "../lib/http.js";

export function notFoundHandler(_req: Request, res: Response) {
  res.status(404).json({ error: "Route not found.", code: "not_found" });
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    const fields = z.flattenError(err).fieldErrors;
    res.status(400).json({ error: "Please check the highlighted fields.", code: "validation", fields });
    return;
  }
  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message, code: err.code });
    return;
  }
  console.error(err);
  res.status(500).json({ error: "Something went wrong on our side.", code: "internal" });
}

import { randomBytes } from "node:crypto";

/** Short, URL-safe, sortable-enough ids (time prefix + random). */
export function createId(): string {
  return Date.now().toString(36) + randomBytes(8).toString("base64url");
}

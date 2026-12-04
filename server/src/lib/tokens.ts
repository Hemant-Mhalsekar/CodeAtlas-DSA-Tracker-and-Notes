import { createHash, randomBytes } from "node:crypto";

export const EXTENSION_TOKEN_PREFIX = "cae_";

export function newExtensionToken(): string {
  return EXTENSION_TOKEN_PREFIX + randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

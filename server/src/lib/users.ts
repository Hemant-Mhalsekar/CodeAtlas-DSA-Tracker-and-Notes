import type { User } from "../db/schema.js";
import { isAdmin } from "./admin.js";

/** The shape of a user the API is allowed to send to the browser. */
export function publicUser(u: User) {
  return {
    id: u.id,
    email: u.email,
    username: u.username,
    displayName: u.displayName,
    avatarUrl: u.avatarUrl,
    leetcodeUsername: u.leetcodeUsername,
    leetcodeVerified: u.leetcodeVerified,
    hasPassword: Boolean(u.passwordHash),
    profilePublic: u.profilePublic,
    shareActivity: u.shareActivity,
    interview: u.interviewDate ? { date: u.interviewDate, title: u.interviewTitle ?? "Interview", focus: u.interviewFocus } : null,
    isDemo: u.isDemo,
    demoExpiresAt: u.demoExpiresAt,
    createdAt: u.createdAt,
    ...(isAdmin(u) ? { isAdmin: true } : {}),
  };
}

export function slugifyUsername(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 24) || "coder";
}

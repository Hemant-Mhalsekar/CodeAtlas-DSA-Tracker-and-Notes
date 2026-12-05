import request from "supertest";
import { sql } from "drizzle-orm";
import { createApp } from "../src/app.js";
import { db } from "../src/db/index.js";
import { setLeetCodeClient, type LeetCodeClient, type LeetCodeProfile, type LeetCodeQuestion } from "../src/services/leetcode.js";

export const app = createApp();

export async function resetDb() {
  await db.execute(sql`truncate users, problems, user_problems, friendships, leetcode_snapshots, reviews, plan_items, goals, focus_sessions cascade`);
}

/** Signs up and returns a supertest agent that keeps the session cookie. */
export async function signedInAgent(username = "hemant") {
  const agent = request.agent(app);
  await agent
    .post("/api/auth/signup")
    .send({ email: `${username}@example.com`, password: "password123", username })
    .expect(201);
  return agent;
}

export const day = (iso: string) => Math.floor(Date.parse(iso + "T00:00:00Z") / 1000);

export interface FakeLeetCode extends LeetCodeClient {
  profiles: Record<string, LeetCodeProfile>;
  recent: Record<string, { title: string; slug: string; timestamp: number }[]>;
  questions: Record<string, LeetCodeQuestion>;
  calls: string[];
}

export function installFakeLeetCode(): FakeLeetCode {
  const fake: FakeLeetCode = {
    profiles: {},
    recent: {},
    questions: {},
    calls: [],
    async getProfile(username) {
      fake.calls.push(`profile:${username}`);
      const p = Object.values(fake.profiles).find((x) => x.username.toLowerCase() === username.toLowerCase());
      if (!p) {
        const { LeetCodeError } = await import("../src/services/leetcode.js");
        throw new LeetCodeError("No LeetCode user with that username.", "not_found");
      }
      return structuredClone(p);
    },
    async getRecentAccepted(username) {
      fake.calls.push(`recent:${username}`);
      return fake.recent[username.toLowerCase()] ?? [];
    },
    async getQuestion(slug) {
      fake.calls.push(`question:${slug}`);
      return fake.questions[slug] ?? null;
    },
  };
  setLeetCodeClient(fake);
  return fake;
}

export function profile(username: string, over: Partial<LeetCodeProfile> = {}): LeetCodeProfile {
  return {
    username,
    realName: null,
    aboutMe: "",
    avatarUrl: null,
    ranking: 12345,
    solved: { total: 10, easy: 5, medium: 4, hard: 1 },
    calendar: {},
    ...over,
  };
}

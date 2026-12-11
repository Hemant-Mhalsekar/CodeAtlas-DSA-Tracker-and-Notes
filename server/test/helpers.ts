import { _resetDailyCache } from "../src/services/daily.js";
import request from "supertest";
import { sql } from "drizzle-orm";
import { createApp } from "../src/app.js";
import { db } from "../src/db/index.js";
import { setLeetCodeClient, type LeetCodeClient, type LeetCodeContests, type LeetCodeProfile, type LeetCodeQuestion, type UpcomingContest } from "../src/services/leetcode.js";

export const app = createApp();

export async function resetDb() {
  await db.execute(sql`truncate users, problems, user_problems, friendships, leetcode_snapshots, reviews, plan_items, goals, focus_sessions, challenges, challenge_members, mock_interviews, push_subscriptions, ai_shared, job_runs, admin_audit cascade`);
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
  contests: Record<string, LeetCodeContests>;
  upcoming: UpcomingContest[] | Error;
  daily: { date: string; question: LeetCodeQuestion } | null | Error;
  calls: string[];
}

export function installFakeLeetCode(): FakeLeetCode {
  const fake: FakeLeetCode = {
    profiles: {},
    recent: {},
    questions: {},
    contests: {},
    upcoming: [],
    daily: null,
    calls: [],
    async getDailyQuestion() {
      fake.calls.push("daily");
      if (fake.daily instanceof Error) throw fake.daily;
      return fake.daily;
    },
    async getContests(username) {
      fake.calls.push(`contests:${username}`);
      const c = fake.contests[username.toLowerCase()];
      if (!c) throw new Error("contest lookup failed");
      return structuredClone(c);
    },
    async getUpcomingContests() {
      fake.calls.push("upcoming");
      if (fake.upcoming instanceof Error) throw fake.upcoming;
      return fake.upcoming;
    },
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
  _resetDailyCache();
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

// ---- Admin ----

import { codeAt as _codeAt, stepAt as _stepAt } from "../src/lib/totp.js";
export const ORIGIN = "http://localhost:5173";
type Agent = Awaited<ReturnType<typeof signedInAgent>>;

/** Sets up two-step verification for an agent (returns the secret and backup codes). */
export async function setUp2fa(agent: Agent) {
  const start = (await agent.post("/api/admin/setup/start").set("Origin", ORIGIN).expect(200)).body;
  const done = (await agent.post("/api/admin/setup/confirm").set("Origin", ORIGIN).send({ code: _codeAt(start.secret, _stepAt()) }).expect(200)).body;
  return { secret: start.secret as string, backupCodes: done.backupCodes as string[] };
}

/** A signed-in admin who has entered their code. */
export async function unlockedAdmin(username = "boss") {
  const agent = await signedInAgent(username);
  const sec = await setUp2fa(agent);
  return Object.assign(agent, sec);
}



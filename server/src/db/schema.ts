import type { ContestResult, ContestSummary } from "../services/leetcode.js";
import {
  boolean,
  customType,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { createId } from "../lib/id.js";

export const difficultyEnum = pgEnum("difficulty", ["EASY", "MEDIUM", "HARD"]);
export const sourceEnum = pgEnum("problem_source", ["LEETCODE", "MANUAL", "OTHER"]);
export const problemStatusEnum = pgEnum("problem_status", ["SOLVED", "NEED_REVISION", "HARD_CONCEPT"]);
export const friendStatusEnum = pgEnum("friend_status", ["PENDING", "ACCEPTED", "REJECTED"]);
export const reviewRatingEnum = pgEnum("review_rating", ["HARD", "OK", "EASY"]);
export const planKindEnum = pgEnum("plan_kind", ["PROBLEM", "TOPIC", "REVISION", "CUSTOM"]);
export const goalKindEnum = pgEnum("goal_kind", ["TOTAL", "EASY", "MEDIUM", "HARD", "TOPIC"]);
export const shareModeEnum = pgEnum("share_mode", ["PRIVATE", "FRIENDS", "PUBLIC"]);
export const mockStatusEnum = pgEnum("mock_status", ["ACTIVE", "FINISHED"]);
export const memberStatusEnum = pgEnum("challenge_member_status", ["INVITED", "JOINED", "DECLINED"]);

/** The structured note template. Every field is optional markdown/plain text. */
export interface StructuredNote {
  approach?: string;
  timeComplexity?: string;
  timeNote?: string;
  spaceComplexity?: string;
  spaceNote?: string;
  insights?: string;
  pitfalls?: string;
  code?: string;
  codeLanguage?: string;
}

const id = () => text("id").primaryKey().$defaultFn(createId);
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const users = pgTable("users", {
  id: id(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash"),
  googleId: text("google_id").unique(),
  username: text("username").notNull().unique(),
  displayName: text("display_name"),
  avatarUrl: text("avatar_url"),
  // Not unique: an unverified claim must not block the real owner. Verified ownership is checked in code.
  leetcodeUsername: text("leetcode_username"),
  leetcodeVerified: boolean("leetcode_verified").notNull().default(false),
  // Privacy: public profile page + global leaderboard, and whether friends see your solves.
  profilePublic: boolean("profile_public").notNull().default(true),
  shareActivity: boolean("share_activity").notNull().default(true),
  // Upcoming interview for the countdown on the planner.
  interviewDate: text("interview_date"),
  interviewTitle: text("interview_title"),
  interviewFocus: text("interview_focus").array().notNull().default([]),
  // Notifications: a daily digest (email and/or browser push) at reminderHour in the user's
  // timezone, and a weekly report email on Mondays. last*Date (local YYYY-MM-DD) prevents repeats.
  reminderEmail: boolean("reminder_email").notNull().default(false),
  reminderPush: boolean("reminder_push").notNull().default(false),
  weeklyEmail: boolean("weekly_email").notNull().default(false),
  reminderHour: integer("reminder_hour").notNull().default(19),
  timezone: text("timezone").notNull().default("UTC"),
  lastDigestDate: text("last_digest_date"),
  lastWeeklyDate: text("last_weekly_date"),
  // Demo sandboxes (Try the demo): sample accounts deleted after demoExpiresAt.
  isDemo: boolean("is_demo").notNull().default(false),
  // Bumped by "Log out everywhere": sessions signed with an older version stop working.
  sessionVersion: integer("session_version").notNull().default(0),
  demoExpiresAt: timestamp("demo_expires_at", { withTimezone: true }),
  verifyToken: text("verify_token"),
  verifyExpiresAt: timestamp("verify_expires_at", { withTimezone: true }),
  // Last request from any of the user's sessions (updated at most every few minutes). Admin page only.
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
  // Versions of the phone app and Chrome extension this user last used (from the X-CodeAtlas-Client header).
  appVersion: text("app_version"),
  appSeenAt: timestamp("app_seen_at", { withTimezone: true }),
  extensionVersion: text("extension_version"),
  extensionSeenAt: timestamp("extension_seen_at", { withTimezone: true }),
  createdAt: createdAt(),
}, (t) => [index("users_leetcode_username_idx").on(t.leetcodeUsername), index("users_demo_idx").on(t.isDemo, t.demoExpiresAt)]);

// Shared catalog: one row per problem, whoever solved it.
export const problems = pgTable("problems", {
  id: id(),
  slug: text("slug").notNull().unique(),
  frontendId: text("frontend_id"),
  title: text("title").notNull(),
  difficulty: difficultyEnum("difficulty").notNull(),
  tags: text("tags").array().notNull().default([]),
  url: text("url"),
  source: sourceEnum("source").notNull().default("LEETCODE"),
  createdAt: createdAt(),
  // LeetCode problems first seen through a user import carry user-supplied titles until checked against LeetCode.
  needsCheck: boolean("needs_check").notNull().default(false),
});

// One user's relationship with one problem: notes, status, revision schedule.
export const userProblems = pgTable("user_problems", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  problemId: text("problem_id").notNull().references(() => problems.id),
  // Null when we know it was solved but not when (e.g. imported history LeetCode has no date for).
  solvedAt: timestamp("solved_at", { withTimezone: true }),
  notes: text("notes"),
  patterns: text("patterns").array().notNull().default([]),
  status: problemStatusEnum("status").notNull().default("SOLVED"),
  favorite: boolean("favorite").notNull().default(false),
  note: jsonb("note").$type<StructuredNote>().notNull().default({}),
  mistakes: text("mistakes").array().notNull().default([]),
  // Spaced repetition: `confidence` is the step in the interval ladder (see services/revision.ts).
  confidence: integer("confidence").notNull().default(0),
  nextReviewAt: timestamp("next_review_at", { withTimezone: true }),
  lastReviewedAt: timestamp("last_reviewed_at", { withTimezone: true }),
  reviewCount: integer("review_count").notNull().default(0),
  // Sharing: PRIVATE by default. The token makes a stable link (/n/<token>) once shared.
  shareMode: shareModeEnum("share_mode").notNull().default("PRIVATE"),
  shareToken: text("share_token").unique(),
  sharedAt: timestamp("shared_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => [
  uniqueIndex("user_problems_user_problem_idx").on(t.userId, t.problemId),
  index("user_problems_user_solved_idx").on(t.userId, t.solvedAt),
  index("user_problems_user_review_idx").on(t.userId, t.nextReviewAt),
]);

// One row per revision of a problem (the history shown on the problem page).
export const reviews = pgTable("reviews", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  userProblemId: text("user_problem_id").notNull().references(() => userProblems.id, { onDelete: "cascade" }),
  rating: reviewRatingEnum("rating").notNull(),
  intervalDays: integer("interval_days").notNull(),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("reviews_user_problem_idx").on(t.userProblemId, t.reviewedAt), index("reviews_user_idx").on(t.userId, t.reviewedAt)]);

export const friendships = pgTable("friendships", {
  id: id(),
  senderId: text("sender_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  receiverId: text("receiver_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  status: friendStatusEnum("status").notNull().default("PENDING"),
  createdAt: createdAt(),
  respondedAt: timestamp("responded_at", { withTimezone: true }),
}, (t) => [uniqueIndex("friendships_pair_idx").on(t.senderId, t.receiverId), index("friendships_receiver_idx").on(t.receiverId, t.status)]);

// Cached numbers from the last LeetCode sync. Not the source of truth for anything we can compute ourselves.
export const leetcodeSnapshots = pgTable("leetcode_snapshots", {
  userId: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  totalSolved: integer("total_solved").notNull().default(0),
  easy: integer("easy").notNull().default(0),
  medium: integer("medium").notNull().default(0),
  hard: integer("hard").notNull().default(0),
  ranking: integer("ranking"),
  // LeetCode submissionCalendar: { "<unix seconds at UTC midnight>": submissions that day }
  calendar: jsonb("calendar").$type<Record<string, number>>().notNull().default({}),
  lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
  lastError: text("last_error"),
  // LeetCode contest rating and the contests the user took part in (oldest first).
  contest: jsonb("contest").$type<ContestSummary | null>(),
  contestHistory: jsonb("contest_history").$type<ContestResult[]>().notNull().default([]),
});

// Long-lived tokens for the Chrome extension. Only a SHA-256 hash is stored.
export const extensionTokens = pgTable("extension_tokens", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  label: text("label").notNull().default("Chrome extension"),
  createdAt: createdAt(),
  lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
}, (t) => [index("extension_tokens_user_idx").on(t.userId)]);

// Planner: one task on a calendar day. `date` is the user's local calendar day (YYYY-MM-DD).
export const planItems = pgTable("plan_items", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  date: text("date").notNull(),
  kind: planKindEnum("kind").notNull(),
  title: text("title").notNull(),
  problemSlug: text("problem_slug"),
  difficulty: difficultyEnum("difficulty"),
  topic: text("topic"),
  note: text("note"),
  done: boolean("done").notNull().default(false),
  position: integer("position").notNull().default(0),
  createdAt: createdAt(),
}, (t) => [index("plan_items_user_date_idx").on(t.userId, t.date)]);

export const goals = pgTable("goals", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  month: text("month").notNull(), // YYYY-MM
  kind: goalKindEnum("kind").notNull(),
  topicId: text("topic_id").notNull().default(""),
  target: integer("target").notNull(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("goals_unique_idx").on(t.userId, t.month, t.kind, t.topicId)]);

export const focusSessions = pgTable("focus_sessions", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  userProblemId: text("user_problem_id").references(() => userProblems.id, { onDelete: "set null" }),
  label: text("label"),
  minutes: integer("minutes").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
}, (t) => [index("focus_sessions_user_idx").on(t.userId, t.startedAt)]);

// Friend challenges: solve N problems of a kind between startsAt and endsAt. Progress is
// computed from solves in that window, so nothing needs updating as people practise.
export const challenges = pgTable("challenges", {
  id: id(),
  creatorId: text("creator_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  kind: goalKindEnum("kind").notNull(),
  topicId: text("topic_id").notNull().default(""),
  target: integer("target").notNull(),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
}, (t) => [index("challenges_creator_idx").on(t.creatorId, t.endsAt)]);

export const challengeMembers = pgTable("challenge_members", {
  id: id(),
  challengeId: text("challenge_id").notNull().references(() => challenges.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  status: memberStatusEnum("status").notNull().default("INVITED"),
  createdAt: createdAt(),
  respondedAt: timestamp("responded_at", { withTimezone: true }),
}, (t) => [uniqueIndex("challenge_members_pair_idx").on(t.challengeId, t.userId), index("challenge_members_user_idx").on(t.userId, t.status)]);

// Mock interviews: a timed set of problems, then a self-review. Problems live inline (jsonb);
// outcome PENDING until marked, doneAtSec = seconds from the start when it was marked.
export type MockOutcome = "PENDING" | "SOLVED" | "PARTIAL" | "UNSOLVED";
export interface MockProblem { slug: string; title: string; difficulty: "EASY" | "MEDIUM" | "HARD"; topic: string; outcome: MockOutcome; doneAtSec: number | null; notes: string }
export interface MockRatings { problemSolving: number; communication: number; code: number; complexity: number }
export const mockInterviews = pgTable("mock_interviews", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  status: mockStatusEnum("status").notNull().default("ACTIVE"),
  minutes: integer("minutes").notNull(),
  level: text("level").notNull(),
  topics: text("topics").array().notNull().default([]),
  problems: jsonb("problems").$type<MockProblem[]>().notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  ratings: jsonb("ratings").$type<MockRatings>(),
  reflection: text("reflection"),
  score: integer("score"),
}, (t) => [index("mock_interviews_user_idx").on(t.userId, t.startedAt)]);

// Browser push subscriptions (one per device/browser).
export const pushSubscriptions = pgTable("push_subscriptions", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  userAgent: text("user_agent"),
  createdAt: createdAt(),
}, (t) => [index("push_subscriptions_user_idx").on(t.userId)]);

export type User = typeof users.$inferSelect;
export type Problem = typeof problems.$inferSelect;
export type UserProblem = typeof userProblems.$inferSelect;
export type Difficulty = (typeof difficultyEnum.enumValues)[number];
export type ProblemStatus = (typeof problemStatusEnum.enumValues)[number];
export type ReviewRating = (typeof reviewRatingEnum.enumValues)[number];


// Achievements a user has earned (definitions live in services/achievements.ts). `seen` is false
// until the app has celebrated it.
export const userAchievements = pgTable("user_achievements", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  achievementId: text("achievement_id").notNull(),
  earnedAt: timestamp("earned_at", { withTimezone: true }).notNull().defaultNow(),
  seen: boolean("seen").notNull().default(false),
}, (t) => [primaryKey({ columns: [t.userId, t.achievementId] })]);

const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

// Short voice notes recorded on a problem in the phone app (audio kept in the database; a few
// hundred KB each, capped per problem and per user in routes/voice.ts).
export const voiceNotes = pgTable("voice_notes", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  userProblemId: text("user_problem_id").notNull().references(() => userProblems.id, { onDelete: "cascade" }),
  durationMs: integer("duration_ms").notNull(),
  mimeType: text("mime_type").notNull(),
  size: integer("size").notNull(),
  data: bytea("data").notNull(),
  createdAt: createdAt(),
}, (t) => [index("voice_notes_problem_idx").on(t.userProblemId, t.createdAt), index("voice_notes_user_idx").on(t.userId)]);

// AI helpers: how many requests each user made per day (for the daily cap), and saved answers
// so asking the same thing again costs nothing.
export const aiUsage = pgTable("ai_usage", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  day: text("day").notNull(),
  count: integer("count").notNull().default(0),
}, (t) => [primaryKey({ columns: [t.userId, t.day] })]);

export const aiResponses = pgTable("ai_responses", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  key: text("key").notNull(),
  content: text("content").notNull(),
  model: text("model").notNull(),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("ai_responses_user_kind_key_idx").on(t.userId, t.kind, t.key)]);

// Hints and "why this pattern" depend only on the problem, not on who asks, so the first answer
// for a problem is shared with everyone (the problem's catalog id is the key).
export const aiShared = pgTable("ai_shared", {
  kind: text("kind").notNull(),
  key: text("key").notNull(),
  content: text("content").notNull(),
  model: text("model").notNull(),
  uses: integer("uses").notNull().default(0),
  createdAt: createdAt(),
}, (t) => [primaryKey({ columns: [t.kind, t.key] })]);

// Background job runs (LeetCode sync, reminders) for the admin page. Old rows are trimmed.
export const jobRuns = pgTable("job_runs", {
  id: id(),
  job: text("job").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  ok: boolean("ok"),
  summary: text("summary"),
}, (t) => [index("job_runs_job_idx").on(t.job, t.startedAt)]);

// Two-step verification for the admin page (authenticator app). The secret is encrypted with a
// key derived from JWT_SECRET; backup codes are stored as SHA-256 hashes and work once.
export const adminSecurity = pgTable("admin_security", {
  userId: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  totpSecret: text("totp_secret").notNull(),
  enabledAt: timestamp("enabled_at", { withTimezone: true }),
  // The last 30-second step a code was accepted for, so a code can't be used twice.
  lastStep: integer("last_step").notNull().default(0),
  backupCodes: text("backup_codes").array().notNull().default([]),
  failedAttempts: integer("failed_attempts").notNull().default(0),
  lockedUntil: timestamp("locked_until", { withTimezone: true }),
  createdAt: createdAt(),
});

// Everything done on the admin page, and every unlock attempt. Never edited or deleted by the app.
export const adminAudit = pgTable("admin_audit", {
  id: id(),
  // Kept as text (not a foreign key) so the log survives the admin's or the target's deletion.
  adminId: text("admin_id").notNull(),
  adminUsername: text("admin_username").notNull(),
  action: text("action").notNull(),
  targetId: text("target_id"),
  targetLabel: text("target_label"),
  detail: text("detail"),
  ip: text("ip"),
  userAgent: text("user_agent"),
  at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("admin_audit_at_idx").on(t.at)]);

// Bug reports, ideas and questions from users, with the admin's status and reply.
export const FEEDBACK_KINDS = ["BUG", "IDEA", "QUESTION"] as const;
export const FEEDBACK_STATUSES = ["OPEN", "PLANNED", "IN_PROGRESS", "DONE", "WONT_DO"] as const;
export const feedback = pgTable("feedback", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  kind: text("kind").$type<(typeof FEEDBACK_KINDS)[number]>().notNull(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  // Where it was sent from: the page or screen, website / android / extension, and the app version.
  page: text("page"),
  platform: text("platform").notNull().default("web"),
  appVersion: text("app_version"),
  status: text("status").$type<(typeof FEEDBACK_STATUSES)[number]>().notNull().default("OPEN"),
  reply: text("reply"),
  repliedAt: timestamp("replied_at", { withTimezone: true }),
  // False when there's a reply or status change the user hasn't looked at yet.
  seenByUser: boolean("seen_by_user").notNull().default(true),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date()),
}, (t) => [index("feedback_user_idx").on(t.userId, t.createdAt), index("feedback_status_idx").on(t.status, t.createdAt)]);

// A message shown to everyone at the top of the website and app (maintenance, new features).
export const announcements = pgTable("announcements", {
  id: id(),
  message: text("message").notNull(),
  tone: text("tone").$type<"info" | "warning">().notNull().default("info"),
  link: text("link"),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull().defaultNow(),
  endsAt: timestamp("ends_at", { withTimezone: true }),
  createdBy: text("created_by").notNull(),
  createdAt: createdAt(),
}, (t) => [index("announcements_window_idx").on(t.startsAt, t.endsAt)]);

// Solo topic tracks: someone working through one topic's NeetCode 150 problems, Easy to Hard.
// Progress comes from their solved problems; this only remembers that they started, the
// optional deadline, and when they finished.
export const topicTracks = pgTable("topic_tracks", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  topicId: text("topic_id").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  deadline: text("deadline"),
  completedAt: timestamp("completed_at", { withTimezone: true }),
}, (t) => [primaryKey({ columns: [t.userId, t.topicId] })]);

// The weekly topic challenge: everyone gets the same topic each week (Monday to Sunday, UTC);
// people who join appear on that week's leaderboard.
export const weeklyEntries = pgTable("weekly_entries", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  week: text("week").notNull(),
  joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  completedAt: timestamp("completed_at", { withTimezone: true }),
}, (t) => [primaryKey({ columns: [t.userId, t.week] }), index("weekly_entries_week_idx").on(t.week)]);

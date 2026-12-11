import axios, { AxiosError } from "axios";

export const api = axios.create({ baseURL: "/api", withCredentials: true });

export interface ApiErrorBody {
  error: string;
  code?: string;
  fields?: Record<string, string[]>;
}

export function errorMessage(err: unknown, fallback = "Something went wrong. Please try again."): string {
  if (err instanceof AxiosError) {
    const body = err.response?.data as ApiErrorBody | undefined;
    if (body?.error) return body.error;
    if (!err.response) return "Can't reach the server. Check your connection.";
  }
  return fallback;
}

export function fieldErrors(err: unknown): Record<string, string> {
  if (err instanceof AxiosError) {
    const fields = (err.response?.data as ApiErrorBody | undefined)?.fields ?? {};
    return Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v[0]]));
  }
  return {};
}

export type Difficulty = "EASY" | "MEDIUM" | "HARD";
export type ProblemStatus = "SOLVED" | "NEED_REVISION" | "HARD_CONCEPT";

export interface User {
  id: string;
  email: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  leetcodeUsername: string | null;
  leetcodeVerified: boolean;
  hasPassword: boolean;
  profilePublic: boolean;
  shareActivity: boolean;
  interview: { date: string; title: string; focus: string[] } | null;
  isDemo: boolean;
  demoExpiresAt: string | null;
  createdAt: string;
  /** Only sent for admins (ADMIN_USERNAMES on the server). */
  isAdmin?: boolean;
}

export interface UserCard {
  id: string;
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
  leetcodeUsername: string | null;
  leetcodeVerified: boolean;
}

export interface Summary {
  totalSolved: number;
  easy: number;
  medium: number;
  hard: number;
  currentStreak: number;
  longestStreak: number;
  activeDays: number;
  thisWeek: number;
}

export interface Relation { status: "self" | "friends" | "outgoing" | "incoming" | "none"; requestId?: string }

export interface FriendsResponse {
  friends: (UserCard & { friendshipId: string; since: string; summary: Summary })[];
  incoming: { requestId: string; user: UserCard; sentAt: string }[];
  outgoing: { requestId: string; user: UserCard; sentAt: string }[];
}

export interface ActivityItem {
  id: string;
  solvedAt: string;
  slug: string;
  title: string;
  frontendId: string | null;
  difficulty: Difficulty;
  url: string | null;
  youSolved: boolean;
  user: { id: string; username: string; displayName: string | null; avatarUrl: string | null };
}

export interface LeaderboardRow { rank: number; user: UserCard; solved: number; streak: number; isMe: boolean }
export interface Leaderboard {
  scope: "global" | "friends";
  period: "week" | "all";
  weekStart: string;
  rows: LeaderboardRow[];
  me: LeaderboardRow | null;
  eligible: boolean;
  total: number;
}

export interface PublicProfile {
  user: UserCard & { createdAt: string };
  relation: Relation;
  summary: Summary;
  heatmap: { date: string; count: number }[];
  topTags: { tag: string; count: number }[];
  recent: { title: string; frontendId: string | null; difficulty: Difficulty; solvedAt: string }[] | null;
  sharedNotes: { token: string; mode: ShareMode; title: string; frontendId: string | null; difficulty: Difficulty; updatedAt: string }[];
  achievements: EarnedAchievement[];
}

export type ReviewRating = "HARD" | "OK" | "EASY";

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

export interface ProblemItem {
  shareMode: ShareMode;
  shareToken: string | null;
  id: string;
  /** null for imported problems LeetCode gave no date for */
  solvedAt: string | null;
  status: ProblemStatus;
  favorite: boolean;
  /** quick notes (e.g. from the extension's Accepted popup) */
  notes: string | null;
  note: StructuredNote;
  mistakes: string[];
  patterns: string[];
  confidence: number;
  nextReviewAt: string | null;
  lastReviewedAt: string | null;
  reviewCount: number;
  updatedAt: string;
  problem: {
    id: string;
    slug: string;
    frontendId: string | null;
    title: string;
    difficulty: Difficulty;
    tags: string[];
    url: string | null;
    source: "LEETCODE" | "MANUAL" | "OTHER";
  };
}

export type ShareMode = "PRIVATE" | "FRIENDS" | "PUBLIC";
export interface SharedNote {
  token: string;
  mode: Exclude<ShareMode, "PRIVATE">;
  note: StructuredNote;
  notes: string | null;
  patterns: string[];
  mistakes: string[];
  solvedAt: string | null;
  updatedAt: string;
  sharedAt: string | null;
  problem: ProblemItem["problem"];
  author: UserCard;
  isOwner: boolean;
  myProblemId: string | null;
}
export interface FriendNote { token: string; updatedAt: string; author: UserCard; excerpt: string; complexity: string | null }

export interface ProblemDetail extends ProblemItem {
  reviews: { id: string; rating: ReviewRating; intervalDays: number; reviewedAt: string }[];
  intervals: Record<ReviewRating, number>;
}

export interface ProblemList {
  items: ProblemItem[];
  total: number;
  page: number;
  pageSize: number;
  tags: string[];
  mistakes: string[];
}

export interface RevisionQueue {
  due: (ProblemItem & { intervals: Record<ReviewRating, number> })[];
  upcoming: { day: string; count: number }[];
  reviewedToday: number;
}

export interface Dashboard {
  revision: {
    dueCount: number;
    due: { id: string; title: string; frontendId: string | null; difficulty: Difficulty; tags: string[]; patterns: string[]; lastReviewedAt: string | null; nextReviewAt: string }[];
  };
  mistakes: { tag: string; count: number }[];
  notesCount: number;
  totals: { total: number; easy: number; medium: number; hard: number };
  thisWeek: number;
  lastWeek: number;
  streaks: { current: number; longest: number; activeDays: number };
  heatmap: { date: string; count: number }[];
  week: { date: string; count: number }[];
  recent: {
    id: string;
    solvedAt: string;
    status: ProblemStatus;
    hasNotes: boolean;
    title: string;
    frontendId: string | null;
    difficulty: Difficulty;
    tags: string[];
    source: string;
  }[];
  leetcode: { lastSyncedAt: string | null; lastError: string | null; ranking: number | null } | null;
}

export interface LeetCodeStatus {
  username: string | null;
  verified: boolean;
  token: string | null;
  tokenExpiresAt: string | null;
  lastSyncedAt: string | null;
  lastError: string | null;
}

// ---- Learn ----

export interface LearnProblem {
  slug: string;
  title: string;
  difficulty: Difficulty;
  url: string;
  video: string | null;
  premium?: boolean;
  solved?: boolean;
  userProblemId?: string | null;
  hasNotes?: boolean;
}
export type SkillLevel = "strong" | "learning" | "ready" | "locked";
export interface SkillTopic {
  id: string;
  name: string;
  track: string;
  description: string;
  prereqs: string[];
  solved: number;
  total: number;
  level: SkillLevel;
  recommended: LearnProblem[];
  resources: { kind: "video" | "list" | "search"; title: string; url: string }[];
}
export interface SkillMap { topics: SkillTopic[]; tracks: string[] }
export interface SheetSummary {
  id: string;
  name: string;
  description: string;
  total: number;
  solved: number;
  withNotes: number;
  easy: { total: number; solved: number };
  medium: { total: number; solved: number };
  hard: { total: number; solved: number };
  next: LearnProblem | null;
}
export interface SheetDetail {
  id: string;
  name: string;
  description: string;
  total: number;
  solved: number;
  groups: { pattern: string; topicId: string | null; solved: number; problems: LearnProblem[] }[];
}
export interface Discover {
  weak: (LearnProblem & { reason: string; topic: string })[];
  sheetNext: (LearnProblem & { reason: string; topic: string })[];
  friends: (LearnProblem & { reason: string; topic: string; count: number })[];
  explore: { id: string; name: string; description: string; first: LearnProblem | null }[];
}
export interface ProblemLearning {
  companies?: { id: string; name: string }[];
  video: { title: string; url: string } | null;
  inSheets: { id: string; name: string }[];
  topics: { id: string; name: string; prereqs: { id: string; name: string }[] }[];
  links: { title: string; url: string }[];
}

// ---- Planning ----

export type PlanKind = "PROBLEM" | "TOPIC" | "REVISION" | "CUSTOM";
export interface PlanItem {
  id: string;
  date: string;
  kind: PlanKind;
  title: string;
  problemSlug: string | null;
  difficulty: Difficulty | null;
  topic: string | null;
  note: string | null;
  done: boolean;
  autoDone: boolean;
  userProblemId: string | null;
  url: string | null;
}
export interface PlanSuggestion { slug: string; title: string; difficulty: Difficulty; topic: string; reason: string }
export type GoalKind = "TOTAL" | "EASY" | "MEDIUM" | "HARD" | "TOPIC";
export interface Goal {
  id: string;
  month: string;
  kind: GoalKind;
  topicId: string | null;
  label: string;
  target: number;
  current: number;
  expected: number;
  status: "done" | "ahead" | "on_track" | "behind";
  perDayNeeded: number;
}
export interface FocusStats {
  todayMinutes: number;
  todaySessions: number;
  weekMinutes: number;
  weekSessions: number;
  recent: { id: string; minutes: number; startedAt: string; label: string | null }[];
  topProblems: { title: string; minutes: number; userProblemId: string }[];
}
export interface Reminder { id: string; kind: string; title: string; body: string; href: string; tone: "info" | "warning" | "success" }

// ---- Insights ----

export interface ContestResult { title: string; slug: string | null; startTime: number; rating: number; ranking: number; solved: number; total: number; finishSeconds: number }
export interface Contests {
  linked: boolean;
  summary: null | {
    rating: number; attended: number; globalRanking: number | null; totalParticipants: number | null; topPercentage: number | null; badge: string | null;
    peak: number; lastChange: number | null; bestRank: { ranking: number; title: string } | null;
  };
  /** newest first */
  history: ContestResult[];
  upcoming: { title: string; slug: string; startTime: number; duration: number; estimated?: boolean }[];
  friends: { id: string; username: string; displayName: string | null; avatarUrl: string | null; me: boolean; rating: number | null; attended: number; lastContest: string | null }[];
}
export interface WeeklyReport {
  week: { start: string; end: string; isCurrent: boolean };
  solved: { total: number; prevTotal: number; easy: number; medium: number; hard: number; byDay: number[]; activeDays: number; problems: { id: string; title: string; frontendId: string | null; difficulty: Difficulty; solvedAt: string }[] };
  topics: { name: string; count: number }[];
  mistakes: { tag: string; count: number }[];
  notesWritten: number;
  revision: { total: number; hard: number; ok: number; easy: number; prevTotal: number };
  focus: { minutes: number; sessions: number; prevMinutes: number; byDay: number[] };
  plan: { total: number; done: number };
  goals: { label: string; current: number; target: number; status: Goal["status"] }[];
  streak: { current: number | null; longest: number };
  contests: (ContestResult & { change: number | null })[];
  friends: { username: string; displayName: string | null; avatarUrl: string | null; me: boolean; solved: number }[];
  highlights: string[];
}

// ---- Challenges ----

export interface ChallengePerson { userId: string; username: string; displayName: string | null; avatarUrl: string | null; status: "INVITED" | "JOINED"; me: boolean; creator: boolean; count: number; completedAt: string | null; lastSolveAt: string | null }
export interface Challenge {
  id: string;
  title: string;
  kind: GoalKind;
  topicId: string | null;
  target: number;
  label: string;
  startsAt: string;
  endsAt: string;
  status: "upcoming" | "active" | "finished";
  myStatus: "INVITED" | "JOINED";
  isCreator: boolean;
  creator: ChallengePerson | null;
  members: (ChallengePerson & { rank: number; winner: boolean })[];
  invited: ChallengePerson[];
  recent: { username: string; displayName: string | null; me: boolean; title: string; frontendId: string | null; difficulty: Difficulty; solvedAt: string }[];
}
export interface ChallengesResponse { invites: Challenge[]; active: Challenge[]; finished: Challenge[] }

// ---- Mock interviews ----

export type MockOutcome = "PENDING" | "SOLVED" | "PARTIAL" | "UNSOLVED";
export type MockLevel = "EASY_MEDIUM" | "MEDIUM" | "MEDIUM_HARD" | "HARD";
export interface MockRatings { problemSolving: number; communication: number; code: number; complexity: number }
export interface Mock {
  id: string;
  status: "ACTIVE" | "FINISHED";
  minutes: number;
  level: MockLevel;
  topics: string[];
  topicNames: string[];
  problems: { slug: string; title: string; difficulty: Difficulty; topic: string; outcome: MockOutcome; doneAtSec: number | null; notes: string; url: string }[];
  startedAt: string;
  endsAt: string;
  finishedAt: string | null;
  ratings: MockRatings | null;
  reflection: string | null;
  score: number | null;
  usedSec: number | null;
}
export interface MocksResponse {
  active: Mock | null;
  history: Mock[];
  stats: {
    count: number; avgScore: number | null; bestScore: number | null;
    trend: { id: string; date: string; score: number }[];
    byDifficulty: { difficulty: Difficulty; attempted: number; solved: number; avgSolveSec: number | null }[];
    weakTopics: { topic: string; missed: number; total: number }[];
  };
}

// ---- Notifications ----

export interface NotificationSettings { reminderEmail: boolean; reminderPush: boolean; weeklyEmail: boolean; reminderHour: number; timezone: string; email: string }
export interface NotificationsResponse { settings: NotificationSettings; emailAvailable: boolean; pushPublicKey: string | null; pushDevices: string[] }

export type AchievementTier = "bronze" | "silver" | "gold";
export interface EarnedAchievement {
  id: string;
  name: string;
  description: string;
  icon: string;
  tier: AchievementTier;
  earnedAt: string;
}
export interface Achievement extends Omit<EarnedAchievement, "earnedAt"> {
  group: string;
  earned: boolean;
  earnedAt: string | null;
  seen: boolean;
  progress: { current: number; target: number };
}

export interface DailyQuestion {
  date: string;
  slug: string;
  title: string;
  frontendId: string;
  difficulty: Difficulty;
  tags: string[];
  topic: string | null;
  url: string;
  videoUrl: string | null;
  userProblemId: string | null;
  solved: boolean;
  solvedToday: boolean;
  planned: boolean;
}

export interface CompanySource { url: string; license: string; updated: string }
export interface CompanySummary { id: string; name: string; total: number; solved: number; easy: number; medium: number; hard: number; top: string[] }
export interface CompanyProblem {
  slug: string;
  title: string;
  difficulty: Difficulty;
  frontendId: string | null;
  frequency: number;
  nc150: boolean;
  url: string;
  solved: boolean;
  userProblemId: string | null;
  status: ProblemStatus | null;
  plannedFor: string | null;
}
export interface CompanyDetail { id: string; name: string; source: CompanySource; total: number; solved: number; maxFrequency: number; problems: CompanyProblem[] }

export interface Deck { id: string; name: string; count: number }
export interface Decks { total: number; withNotes: number; main: Deck[]; topics: Deck[]; companies: Deck[]; mistakes: Deck[] }
export type Flashcard = ProblemItem & { hasNote: boolean; intervals: Record<ReviewRating, number> };

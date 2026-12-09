import { useCallback } from "react";
import { localDay } from "../lib/dates";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type Achievement, type Decks, type Flashcard, type CompanyDetail, type CompanySource, type CompanySummary, type DailyQuestion, type Mock, type MocksResponse, type FriendNote, type SharedNote, type ChallengesResponse, type Contests, type WeeklyReport, type FocusStats, type Goal, type PlanItem, type PlanSuggestion, type Reminder, type Discover, type ProblemLearning, type SheetDetail, type SheetSummary, type SkillMap, type ActivityItem, type FriendsResponse, type Leaderboard, type PublicProfile, type Dashboard, type LeetCodeStatus, type ProblemDetail, type ProblemItem, type ProblemList, type ReviewRating, type RevisionQueue, type User } from "../lib/api";

export const keys = {
  me: ["me"] as const,
  dashboard: ["dashboard"] as const,
  problems: (params: Record<string, unknown>) => ["problems", params] as const,
  leetcode: ["leetcode-status"] as const,
  problem: (id: string) => ["problem", id] as const,
  revision: ["revision-queue"] as const,
  authConfig: ["auth-config"] as const,
};

export function useMe() {
  return useQuery({
    queryKey: keys.me,
    queryFn: async () => {
      try {
        return (await api.get<{ user: User }>("/auth/me")).data.user;
      } catch (e: unknown) {
        if ((e as { response?: { status?: number } }).response?.status === 401) return null;
        throw e;
      }
    },
    staleTime: 5 * 60 * 1000,
  });
}

export function useAuthConfig() {
  return useQuery({
    queryKey: keys.authConfig,
    queryFn: async () => (await api.get<{ google: boolean }>("/auth/config")).data,
    staleTime: Infinity,
  });
}

export function useDashboard() {
  return useQuery({ queryKey: keys.dashboard, queryFn: async () => (await api.get<Dashboard>("/stats/dashboard")).data });
}

export function useLeetCodeStatus() {
  return useQuery({ queryKey: keys.leetcode, queryFn: async () => (await api.get<LeetCodeStatus>("/leetcode/status")).data });
}

export interface ProblemFilters {
  q?: string;
  mistake?: string;
  hasNotes?: string;
  pageSize?: number;
  difficulty?: string;
  status?: string;
  tag?: string;
  favorite?: string;
  sort?: string;
  page?: number;
}

export function useProblems(filters: ProblemFilters) {
  const params = Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== undefined && v !== ""));
  return useQuery({
    queryKey: keys.problems(params),
    queryFn: async () => (await api.get<ProblemList>("/problems", { params })).data,
    placeholderData: (prev) => prev,
  });
}

/** Anything that changes solves should refresh both the list and the dashboard. */
export function useInvalidateProgress() {
  const qc = useQueryClient();
  return useCallback(() => {
    qc.invalidateQueries({ queryKey: ["problems"] });
    qc.invalidateQueries({ queryKey: ["problem"] });
    qc.invalidateQueries({ queryKey: keys.dashboard });
    qc.invalidateQueries({ queryKey: keys.leetcode });
    qc.invalidateQueries({ queryKey: keys.revision });
    qc.invalidateQueries({ queryKey: ["learn"] });
    qc.invalidateQueries({ queryKey: ["weekly-report"] });
    qc.invalidateQueries({ queryKey: ["contests"] });
    qc.invalidateQueries({ queryKey: ["challenges"] });
    for (const k of ["plan", "goals", "reminders", "achievements", "daily", "companies", "decks"]) qc.invalidateQueries({ queryKey: [k] });
  }, [qc]);
}

export function useProblem(id: string) {
  return useQuery({ queryKey: keys.problem(id), queryFn: async () => (await api.get<ProblemDetail>(`/problems/${id}`)).data, retry: false });
}

export function useRevisionQueue() {
  return useQuery({ queryKey: keys.revision, queryFn: async () => (await api.get<RevisionQueue>("/revision/queue")).data });
}

export function useReview() {
  const invalidate = useInvalidateProgress();
  return useMutation({
    mutationFn: async ({ id, rating }: { id: string; rating: ReviewRating }) =>
      (await api.post<ProblemItem & { intervalDays: number }>(`/revision/${id}/review`, { rating })).data,
    onSuccess: invalidate,
  });
}

export function useScheduleRevision() {
  const invalidate = useInvalidateProgress();
  return useMutation({
    mutationFn: async ({ id, remove }: { id: string; remove?: boolean }) =>
      (remove ? await api.delete<ProblemItem>(`/revision/${id}`) : await api.post<ProblemItem>(`/revision/${id}/schedule`, {})).data,
    onSuccess: invalidate,
  });
}

export function useUpdateProblem() {
  const invalidate = useInvalidateProgress();
  return useMutation({
    mutationFn: async ({ id, ...patch }: { id: string } & Partial<Pick<ProblemItem, "favorite" | "status" | "notes">>) =>
      (await api.patch<ProblemItem>(`/problems/${id}`, patch)).data,
    onSuccess: invalidate,
  });
}

export function useDeleteProblem() {
  const invalidate = useInvalidateProgress();
  return useMutation({
    mutationFn: async (id: string) => api.delete(`/problems/${id}`),
    onSuccess: invalidate,
  });
}

export function useSyncLeetCode() {
  const invalidate = useInvalidateProgress();
  return useMutation({
    mutationFn: async () => (await api.post<{ added: number }>("/leetcode/sync")).data,
    onSuccess: invalidate,
  });
}

// ---- Social ----

export function useFriends() {
  return useQuery({ queryKey: ["friends"], queryFn: async () => (await api.get<FriendsResponse>("/friends")).data });
}

export function useActivity() {
  return useQuery({ queryKey: ["friends-activity"], queryFn: async () => (await api.get<{ items: ActivityItem[] }>("/friends/activity")).data.items });
}

export function useLeaderboard(scope: "global" | "friends", period: "week" | "all") {
  return useQuery({ queryKey: ["leaderboard", scope, period], queryFn: async () => (await api.get<Leaderboard>("/leaderboard", { params: { scope, period } })).data });
}

export function useProfile(username: string) {
  return useQuery({ queryKey: ["profile", username.toLowerCase()], queryFn: async () => (await api.get<PublicProfile>(`/users/${encodeURIComponent(username)}`)).data, retry: false });
}

/** Every friendship action refreshes friends, activity, leaderboards and profiles. */
export function useFriendAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: { kind: "request"; username: string } | { kind: "accept" | "decline"; requestId: string } | { kind: "remove"; id: string }) => {
      if (a.kind === "request") return (await api.post("/friends/requests", { username: a.username })).data;
      if (a.kind === "remove") return (await api.delete(`/friends/${a.id}`)).data;
      return (await api.post(`/friends/requests/${a.requestId}/${a.kind}`)).data;
    },
    onSuccess: () => {
      for (const k of ["friends", "friends-activity", "leaderboard", "profile", "user-search"]) qc.invalidateQueries({ queryKey: [k] });
    },
  });
}

// ---- Learn ----

export const useSkillMap = () => useQuery({ queryKey: ["learn", "skills"], queryFn: async () => (await api.get<SkillMap>("/learn/skills")).data });
export const useSheets = () => useQuery({ queryKey: ["learn", "sheets"], queryFn: async () => (await api.get<{ sheets: SheetSummary[] }>("/learn/sheets")).data.sheets });
export const useSheet = (id: string) => useQuery({ queryKey: ["learn", "sheet", id], queryFn: async () => (await api.get<SheetDetail>(`/learn/sheets/${id}`)).data, retry: false });
export const useDiscover = () => useQuery({ queryKey: ["learn", "discover"], queryFn: async () => (await api.get<Discover>("/learn/discover")).data });
export const useProblemLearning = (id: string) => useQuery({ queryKey: ["learn", "problem", id], queryFn: async () => (await api.get<ProblemLearning>(`/learn/problems/${id}`)).data });

// ---- Planning ----

export const usePlan = (from: string, to: string) =>
  useQuery({ queryKey: ["plan", from, to], queryFn: async () => (await api.get<{ items: PlanItem[] }>("/plan", { params: { from, to } })).data.items, placeholderData: (p) => p });
export const usePlanSuggestions = (today: string) =>
  useQuery({ queryKey: ["plan-suggestions", today], queryFn: async () => (await api.get<{ items: PlanSuggestion[] }>("/plan/suggestions", { params: { today } })).data.items });
export const useGoals = (month: string, today: string) =>
  useQuery({ queryKey: ["goals", month], queryFn: async () => (await api.get<{ goals: Goal[] }>("/goals", { params: { month, today } })).data.goals });
export const useFocusStats = (todayStart: string, weekStart: string) =>
  useQuery({ queryKey: ["focus-stats", todayStart], queryFn: async () => (await api.get<FocusStats>("/focus/stats", { params: { todayStart, weekStart } })).data });
export const useReminders = (today: string, hour: number, todayStart: string) =>
  useQuery({ queryKey: ["reminders", today, hour], queryFn: async () => (await api.get<{ reminders: Reminder[] }>("/reminders", { params: { today, hour, todayStart } })).data.reminders, refetchInterval: 5 * 60 * 1000 });

/** Planner changes ripple into reminders, goals, the dashboard and suggestions. */
export function useInvalidatePlanning() {
  const qc = useQueryClient();
  return useCallback(() => {
    for (const k of ["plan", "plan-suggestions", "goals", "reminders", "focus-stats", "weekly-report"]) qc.invalidateQueries({ queryKey: [k] });
    qc.invalidateQueries({ queryKey: keys.me });
  }, [qc]);
}

// ---- Insights ----

export const useContests = () => useQuery({ queryKey: ["contests"], queryFn: async () => (await api.get<Contests>("/contests")).data });
export const useWeeklyReport = (start: string, startAt: string, today: string) =>
  useQuery({ queryKey: ["weekly-report", start], queryFn: async () => (await api.get<WeeklyReport>("/report/weekly", { params: { start, startAt, today } })).data, placeholderData: (p) => p });

// ---- Challenges ----

export const useChallenges = () => useQuery({ queryKey: ["challenges"], queryFn: async () => (await api.get<ChallengesResponse>("/challenges")).data });
export function useChallengeAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (a: { kind: "respond"; id: string; accept: boolean } | { kind: "leave" | "cancel"; id: string } | { kind: "invite"; id: string; usernames: string[] }) => {
      if (a.kind === "respond") return (await api.post(`/challenges/${a.id}/respond`, { accept: a.accept })).data;
      if (a.kind === "leave") return (await api.post(`/challenges/${a.id}/leave`)).data;
      if (a.kind === "invite") return (await api.post(`/challenges/${a.id}/invite`, { usernames: a.usernames })).data;
      return (await api.delete(`/challenges/${a.id}`)).data;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["challenges"] }); qc.invalidateQueries({ queryKey: ["reminders"] }); },
  });
}

// ---- Shared notes ----

export const useSharedNote = (token: string) =>
  useQuery({ queryKey: ["shared-note", token], queryFn: async () => (await api.get<SharedNote>(`/shared/${token}`)).data, retry: false });
export const useFriendNotes = (userProblemId: string) =>
  useQuery({ queryKey: ["friend-notes", userProblemId], queryFn: async () => (await api.get<{ notes: FriendNote[] }>(`/shared/for/${userProblemId}`)).data.notes });

// ---- Mock interviews ----

export const useMocks = () => useQuery({ queryKey: ["mocks"], queryFn: async () => (await api.get<MocksResponse>("/mocks")).data });
export const useMock = (id: string) => useQuery({ queryKey: ["mock", id], queryFn: async () => (await api.get<Mock>(`/mocks/${id}`)).data, retry: false });

export function useAchievements(enabled = true) {
  return useQuery({
    queryKey: ["achievements"],
    queryFn: async () => (await api.get<{ achievements: Achievement[]; earned: number; total: number }>("/achievements")).data,
    enabled,
    staleTime: 60_000,
  });
}

export function useDailyQuestion() {
  const today = localDay();
  return useQuery({
    queryKey: ["daily", today],
    queryFn: async () => (await api.get<{ daily: DailyQuestion | null }>("/daily", { params: { today } })).data.daily,
    staleTime: 10 * 60_000,
  });
}

export const useCompanies = () =>
  useQuery({ queryKey: ["companies"], queryFn: async () => (await api.get<{ source: CompanySource; companies: CompanySummary[] }>("/companies")).data, staleTime: 60_000 });
export const useCompany = (id: string) =>
  useQuery({ queryKey: ["companies", id], queryFn: async () => (await api.get<CompanyDetail>(`/companies/${id}`, { params: { today: localDay() } })).data });

export const useDecks = () => useQuery({ queryKey: ["decks"], queryFn: async () => (await api.get<Decks>("/revision/decks")).data });
/** Cards stay fixed for the whole session (no refetching mid-revision). */
export const useCards = (deck: string) =>
  useQuery({ queryKey: ["cards", deck], queryFn: async () => (await api.get<{ cards: Flashcard[]; total: number }>("/revision/cards", { params: { deck } })).data, staleTime: Infinity, gcTime: 0 });

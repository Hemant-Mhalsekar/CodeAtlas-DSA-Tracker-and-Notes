import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, type Dashboard, type LeetCodeStatus, type ProblemItem, type ProblemList, type User } from "../lib/api";

export const keys = {
  me: ["me"] as const,
  dashboard: ["dashboard"] as const,
  problems: (params: Record<string, unknown>) => ["problems", params] as const,
  leetcode: ["leetcode-status"] as const,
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
  return () => {
    qc.invalidateQueries({ queryKey: ["problems"] });
    qc.invalidateQueries({ queryKey: keys.dashboard });
    qc.invalidateQueries({ queryKey: keys.leetcode });
  };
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

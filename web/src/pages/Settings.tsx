import { useMutation, useQueryClient } from "@tanstack/react-query";
import { LogOut, Unlink } from "lucide-react";
import { useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { api } from "../lib/api";
import { formatDate, timeAgo } from "../lib/format";
import { keys, useInvalidateProgress, useLeetCodeStatus, useMe } from "../hooks/queries";
import { Avatar, Spinner } from "../components/ui";
import { ConnectPage } from "./Connect";
import { ExtensionCard } from "../components/ExtensionCard";

export function SettingsPage() {
  const { data: user } = useMe();
  const { data: status } = useLeetCodeStatus();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const invalidate = useInvalidateProgress();
  const [params] = useSearchParams();

  // Arriving from a fresh extension install: jump to the extension section.
  useEffect(() => {
    if (params.get("extension")) document.getElementById("extension")?.scrollIntoView({ behavior: "smooth" });
  }, [params]);

  const unlink = useMutation({
    mutationFn: async () => api.delete("/leetcode/link"),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: keys.me });
      invalidate();
    },
  });

  const logout = async () => {
    await api.post("/auth/logout");
    qc.clear();
    navigate("/login");
  };

  if (!user) return null;
  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <h1 className="text-[28px] font-bold tracking-tight">Settings</h1>

      <section>
        <h2 className="mb-3 text-base font-semibold">Account</h2>
        <div className="card flex items-center gap-4 p-5">
          <Avatar name={user.displayName || user.username} src={user.avatarUrl} size={48} />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{user.displayName || user.username} <span className="font-normal text-muted">@{user.username}</span></p>
            <p className="text-ink-2">{user.email}</p>
            <p className="mt-0.5 text-xs text-muted">Member since {formatDate(user.createdAt)} · {user.hasPassword ? "Email and password" : "Google sign-in"}</p>
          </div>
          <button className="btn-secondary" onClick={logout}><LogOut className="size-4" /> Log out</button>
        </div>
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-semibold">LeetCode</h2>
          {status?.lastSyncedAt && <span className="text-xs text-muted">Last synced {timeAgo(status.lastSyncedAt)} · syncs every 6 hours</span>}
        </div>
        {status?.lastError && <p className="mb-3 rounded-xl bg-hard-soft px-3.5 py-2.5 text-[13px] text-hard">Last sync failed: {status.lastError}</p>}
        <ConnectPage embedded />
        {user.leetcodeUsername && (
          <button className="btn-ghost mt-3 text-hard hover:bg-hard-soft" onClick={() => confirm("Disconnect LeetCode? Problems already imported stay in your list.") && unlink.mutate()} disabled={unlink.isPending}>
            {unlink.isPending ? <Spinner /> : <Unlink className="size-4" />} Disconnect LeetCode
          </button>
        )}
      </section>

      <section id="extension">
        <ExtensionCard showConnections />
      </section>
    </div>
  );
}

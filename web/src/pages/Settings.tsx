import { clearOfflineData } from "../lib/pwa";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { LogOut, Unlink } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { api, type User } from "../lib/api";
import { formatDate, timeAgo } from "../lib/format";
import { keys, useInvalidateProgress, useLeetCodeStatus, useMe } from "../hooks/queries";
import { Avatar, Spinner } from "../components/ui";
import { ConnectPage } from "./Connect";
import { ExtensionCard } from "../components/ExtensionCard";
import { NotificationSettings } from "../components/NotificationSettings";
import { AccountSecurity } from "../components/AccountSecurity";
import { StatsCardSettings } from "../components/StatsCardSettings";
import { ExportData } from "../components/ExportData";
import { PhoneAppSettings } from "../components/PhoneAppSettings";
import { ThemeSelect } from "../components/ThemeToggle";

function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint: string }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 py-3">
      <span><span className="block font-medium">{label}</span><span className="block text-[13px] text-ink-2">{hint}</span></span>
      <input type="checkbox" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span aria-hidden className="relative mt-0.5 h-6 w-11 shrink-0 rounded-full bg-line-strong transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:bg-primary peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-primary/40" />
    </label>
  );
}

function ProfileSettings() {
  const { data: user } = useMe();
  const qc = useQueryClient();
  const [name, setName] = useState(user?.displayName ?? "");
  const save = useMutation({
    mutationFn: async (body: Partial<{ displayName: string; profilePublic: boolean; shareActivity: boolean }>) => (await api.patch<{ user: User }>("/me", body)).data.user,
    onSuccess: (u) => {
      qc.setQueryData(keys.me, u);
      qc.invalidateQueries({ queryKey: ["leaderboard"] });
    },
  });
  if (!user) return null;
  return (
    <section>
      <h2 className="mb-3 text-base font-semibold">Profile & privacy</h2>
      <div className="card divide-y divide-line px-5">
        <form className="flex flex-wrap items-end gap-3 py-4" onSubmit={(e) => { e.preventDefault(); if (name.trim()) save.mutate({ displayName: name.trim() }); }}>
          <label className="min-w-[200px] flex-1"><span className="label">Display name</span><input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} /></label>
          <button className="btn-secondary" disabled={save.isPending || !name.trim() || name.trim() === user.displayName}>Save</button>
          <Link to={`/u/${user.username}`} className="btn-ghost text-[13px]">View my profile</Link>
        </form>
        <Toggle checked={user.profilePublic} onChange={(v) => save.mutate({ profilePublic: v })} label="Public profile" hint="Anyone with the link can see your stats and heatmap, and you can appear on the global leaderboard (with a verified LeetCode account). Friends can always see your profile." />
        <Toggle checked={user.shareActivity} onChange={(v) => save.mutate({ shareActivity: v })} label="Share what I solve" hint="Show your recently solved problems in friends' activity feeds and on your profile." />
      </div>
      <div className="mt-8"><StatsCardSettings user={user} onMakePublic={() => save.mutate({ profilePublic: true })} /></div>
    </section>
  );
}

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
    else if (window.location.hash === "#notifications") setTimeout(() => document.getElementById("notifications")?.scrollIntoView({ behavior: "smooth" }), 300);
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
    clearOfflineData();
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
        <h2 className="mb-3 text-base font-semibold">Appearance</h2>
        <div className="card flex flex-wrap items-center justify-between gap-4 p-5">
          <div><p className="font-medium">Theme</p><p className="text-[13px] text-ink-2">System follows your device's light or dark setting.</p></div>
          <ThemeSelect />
        </div>
      </section>

      <ProfileSettings />
      <NotificationSettings />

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
      <PhoneAppSettings />
      <ExportData />
      <AccountSecurity user={user} />
    </div>
  );
}

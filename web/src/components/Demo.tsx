import { clearOfflineData } from "../lib/pwa";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { clsx } from "clsx";
import { FlaskConical, Play } from "lucide-react";
import { useNavigate } from "react-router";
import { keys } from "../hooks/queries";
import { api, errorMessage, type User } from "../lib/api";

/** Starts a private demo account (sample data, deleted after 24 hours) and opens the dashboard. */
export function useStartDemo() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  return useMutation({
    mutationFn: async () => (await api.post<{ user: User }>("/auth/demo")).data.user,
    onSuccess: (user) => {
      qc.clear();
      qc.setQueryData(keys.me, user);
      navigate("/dashboard");
    },
  });
}

export function TryDemoButton({ className, label = "Try the demo" }: { className?: string; label?: string }) {
  const demo = useStartDemo();
  return (
    <span className="inline-flex flex-col items-center">
      <button className={clsx(className)} disabled={demo.isPending} onClick={() => demo.mutate()}>
        <Play className="size-4" /> {demo.isPending ? "Setting up your demo…" : label}
      </button>
      {demo.isError && <span role="alert" className="mt-2 max-w-xs text-center text-[13px] text-hard">{errorMessage(demo.error)}</span>}
    </span>
  );
}

/** Shown at the top of the app while using a demo account. */
export function DemoBanner({ user }: { user: User }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  if (!user.isDemo) return null;
  const hours = user.demoExpiresAt ? Math.max(1, Math.round((Date.parse(user.demoExpiresAt) - Date.now()) / 36e5)) : 24;
  const signUp = async () => {
    await api.post("/auth/logout");
    clearOfflineData();
    qc.clear();
    qc.setQueryData(keys.me, null);
    navigate("/signup");
  };
  return (
    <div className="border-b border-primary/20 bg-primary-container/70 px-4 py-2.5 text-[13px] text-on-primary-container sm:px-7">
      <div className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-x-3 gap-y-1.5">
        <FlaskConical className="size-4 shrink-0 text-primary" />
        <span className="min-w-0 flex-1"><b className="font-semibold">You're exploring a demo account.</b><span className="hidden sm:inline"> The data is made up, everything is yours to try, and it's deleted in about {hours} hour{hours === 1 ? "" : "s"}.</span></span>
        <button className="btn-primary h-8 px-3 text-xs" onClick={() => void signUp()}>Create your own account</button>
      </div>
    </div>
  );
}

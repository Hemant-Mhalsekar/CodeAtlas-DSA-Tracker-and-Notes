import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, Mail, Send } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { api, errorMessage, type NotificationSettings as Settings, type NotificationsResponse } from "../lib/api";
import { currentEndpoint, disablePush, enablePush, pushSupported } from "../lib/push";
import { Alert, Skeleton } from "./ui";
import { useMe } from "../hooks/queries";

const browserTz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch { return "UTC"; } };
const hourLabel = (h: number) => new Date(2000, 0, 1, h).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

function Switch({ checked, onChange, disabled, label, hint, icon }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string; hint: ReactNode; icon: ReactNode }) {
  return (
    <label className={disabled ? "flex cursor-not-allowed items-start gap-3 py-3 opacity-60" : "flex cursor-pointer items-start gap-3 py-3"}>
      <span className="mt-0.5 text-ink-2">{icon}</span>
      <span className="min-w-0 flex-1"><span className="block font-medium">{label}</span><span className="block text-[13px] text-ink-2">{hint}</span></span>
      <input type="checkbox" className="peer sr-only" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span aria-hidden className="relative mt-0.5 h-6 w-11 shrink-0 rounded-full bg-line-strong transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:bg-primary peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-primary/40" />
    </label>
  );
}

export function NotificationSettings() {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const { data, isLoading } = useQuery({ queryKey: ["notifications"], queryFn: async () => (await api.get<NotificationsResponse>("/notifications")).data });
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const tz = browserTz();
  useEffect(() => { void currentEndpoint().then(setEndpoint); }, []);

  const save = useMutation({
    mutationFn: async (body: Partial<Settings>) => (await api.put<{ settings: Settings }>("/notifications", { ...body, timezone: tz })).data.settings,
    onSuccess: (settings) => qc.setQueryData(["notifications"], (old: NotificationsResponse | undefined) => (old ? { ...old, settings } : old)),
    onError: (e) => setError(errorMessage(e)),
  });
  const push = useMutation({
    mutationFn: async (on: boolean) => {
      if (on) { const ep = await enablePush(data!.pushPublicKey!); await api.put("/notifications", { timezone: tz }); return ep; }
      await disablePush();
      return null;
    },
    onSuccess: (ep) => { setEndpoint(ep); setError(null); qc.invalidateQueries({ queryKey: ["notifications"] }); },
    onError: (e) => setError(e instanceof Error && !("response" in e) ? e.message : errorMessage(e)),
  });
  const test = useMutation({
    mutationFn: async (channel: "email" | "push") => (await api.post("/notifications/test", { channel })).data,
    onSuccess: (_d, channel) => { setError(null); setNotice(channel === "email" ? `Sent to ${data?.settings.email}. It can take a minute; check spam too.` : "Sent. It should pop up in a few seconds."); },
    onError: (e) => { setNotice(null); setError(errorMessage(e)); },
  });

  if (isLoading || !data) return <Skeleton className="h-48" />;
  const s = data.settings;
  const emailOk = data.emailAvailable && !me?.isDemo;
  const emailOff = me?.isDemo ? "Email isn't available in the demo account." : "Email isn't set up on this server yet.";
  const thisDevice = Boolean(endpoint && data.pushDevices.includes(endpoint));
  const canPush = pushSupported() && Boolean(data.pushPublicKey);
  return (
    <section id="notifications">
      <h2 className="mb-3 text-base font-semibold">Notifications</h2>
      <div className="card px-5">
        <div className="divide-y divide-line">
          <Switch icon={<Mail className="size-4" />} checked={s.reminderEmail} disabled={!emailOk || save.isPending} onChange={(v) => save.mutate({ reminderEmail: v })}
            label="Daily email reminder" hint={emailOk ? <>One email at the time below, only on days with something to do: revisions due, today's plan, a streak at risk, goals, challenges. Sent to {s.email}.</> : emailOff} />
          <Switch icon={<Mail className="size-4" />} checked={s.weeklyEmail} disabled={!emailOk || save.isPending} onChange={(v) => save.mutate({ weeklyEmail: v })}
            label="Weekly report email" hint={emailOk ? "Every Monday: last week's solves, revisions, focus time and highlights." : emailOff} />
          <Switch icon={<Bell className="size-4" />} checked={thisDevice} disabled={!canPush || push.isPending} onChange={(v) => push.mutate(v)}
            label="Push notifications on this device" hint={!pushSupported() ? "This browser doesn't support push notifications. On iPhone, add CodeAtlas to your Home Screen first." : !data.pushPublicKey ? "Push isn't set up on this server yet." : `The same daily reminder as a notification.${data.pushDevices.length > (thisDevice ? 1 : 0) ? ` Also on ${data.pushDevices.length - (thisDevice ? 1 : 0)} other device${data.pushDevices.length - (thisDevice ? 1 : 0) > 1 ? "s" : ""}.` : ""}`} />
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-line py-4 text-[13px]">
          <label className="flex items-center gap-2">Send at
            <select className="input h-9 w-auto pr-8" value={s.reminderHour} onChange={(e) => save.mutate({ reminderHour: Number(e.target.value) })} aria-label="Reminder time">
              {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
            </select>
          </label>
          <span className="text-ink-2">your time ({s.timezone === tz ? tz : <>{s.timezone}; <button className="font-medium text-primary hover:underline" onClick={() => save.mutate({})}>use {tz}</button></>})</span>
          <span className="ml-auto flex gap-2">
            {emailOk && <button className="btn-ghost h-8 text-xs" disabled={test.isPending} onClick={() => test.mutate("email")}><Send className="size-3.5" /> Test email</button>}
            {thisDevice && <button className="btn-ghost h-8 text-xs" disabled={test.isPending} onClick={() => test.mutate("push")}><Send className="size-3.5" /> Test push</button>}
          </span>
        </div>
        {(error || notice) && <div className="pb-4">{error ? <Alert>{error}</Alert> : <Alert tone="success">{notice}</Alert>}</div>}
      </div>
    </section>
  );
}

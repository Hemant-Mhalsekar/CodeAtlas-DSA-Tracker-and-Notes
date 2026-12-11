import { clsx } from "clsx";
import { Activity, AlertTriangle, BarChart3, Bot, CheckCircle2, ChevronLeft, ChevronRight, Copy, Database, Download, KeyRound, Loader2, Lock, LogOut, RefreshCw, RotateCcw, ScrollText, Search, Server, ShieldCheck, Trash2, Users, XCircle } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Modal, Skeleton } from "../components/ui";
import { useMe } from "../hooks/queries";
import { AxiosError } from "axios";
import { api, errorMessage, type ApiErrorBody } from "../lib/api";
import { formatDate, timeAgo } from "../lib/format";
import { NotFound } from "../components/NotFound";

// ---- Types (mirror server/src/routes/admin.ts) ----

interface DayCount { day: string; count: number }
interface Overview {
  users: { total: number; newThisWeek: number; activeToday: number; activeThisWeek: number; leetcodeLinked: number };
  problems: { total: number; today: number };
  revisions: { total: number; today: number };
  voiceNotes: { total: number; today: number };
  demos: { live: number; max: number };
  signups: DayCount[];
}
interface SharedAnswer { kind: string; key: string; problem: string; level: number | null; uses: number; model: string; createdAt: string; preview: string }
interface AiInfo {
  enabled: boolean;
  dailyLimit: number;
  models: string[];
  today: { requests: number; people: number };
  week: DayCount[];
  traffic: { lastMinute: number; lastHour: number; peakMinuteToday: number; peakAt: string | null; rateLimit: number };
  lastSuccess: { at: string; model: string; ms: number } | null;
  lastFailure: { at: string; reasons: string[] } | null;
  shared: { answers: number; requestsSaved: number; top: SharedAnswer[] };
  topUsersToday: { id: string; username: string; count: number }[];
}
interface JobRun { id: string; startedAt: string; finishedAt: string | null; ok: boolean | null; summary: string | null }
interface Health {
  server: { startedAt: string; node: string; commit: string | null; memoryMb: number };
  database: { bytes: number; tables: { name: string; bytes: number; rows: number }[] };
  voice: { bytes: number; notes: number };
  jobs: { job: string; name: string; last: JobRun | null; recent: JobRun[] }[];
  syncFailures: { username: string; leetcodeUsername: string | null; error: string | null; lastSyncedAt: string | null }[];
}
interface UserRow { id: string; username: string; displayName: string | null; email: string; leetcodeUsername: string | null; leetcodeVerified: boolean; isDemo: boolean; createdAt: string; lastSeenAt: string | null; problems: number }
interface UserDetail {
  id: string; username: string; displayName: string | null; email: string; isDemo: boolean; createdAt: string; lastSeenAt: string | null; google: boolean; hasPassword: boolean;
  leetcode: { username: string; verified: boolean; lastSyncedAt: string | null; lastError: string | null; solved: number | null } | null;
  reminders: { email: boolean; push: boolean; weekly: boolean; hour: number; timezone: string };
  counts: { problems: number; revisions: number; lastRevision: string | null; voiceNotes: number; voiceBytes: number; extensionConnections: number };
  ai: { usedToday: number; limit: number };
}

interface AdminSession {
  totpEnabled: boolean;
  unlocked: boolean;
  hardLimitAt: string | null;
  idleMinutes: number;
  backupCodesLeft: number | null;
  lockedUntil: string | null;
  userId: string;
  byUsernameOnly: boolean;
}
interface AuditEntry { id: string; adminUsername: string; action: string; targetId: string | null; targetLabel: string | null; detail: string | null; ip: string | null; userAgent: string | null; at: string }

const codeOf = (e: unknown) => (e instanceof AxiosError ? (e.response?.data as ApiErrorBody | undefined)?.code : undefined);

/** Set by the page: called when the server says admin has locked (idle too long, or 12 hours up). */
let onLocked: () => void = () => undefined;
const get = async <T,>(path: string, params?: object) => {
  try {
    return (await api.get<T>(`/admin${path}`, { params })).data;
  } catch (e) {
    if (codeOf(e) === "admin_locked") onLocked();
    throw e;
  }
};
const bytes = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : n < 1073741824 ? `${(n / 1048576).toFixed(1)} MB` : `${(n / 1073741824).toFixed(2)} GB`);
const ago = (iso: string | null) => (iso ? timeAgo(iso) : "never");

const TABS = [
  { id: "overview", label: "Overview", icon: BarChart3 },
  { id: "ai", label: "AI", icon: Bot },
  { id: "health", label: "Health", icon: Server },
  { id: "users", label: "Users", icon: Users },
  { id: "log", label: "Log", icon: ScrollText },
] as const;
type Tab = (typeof TABS)[number]["id"];

/**
 * /admin: only for accounts listed on the server (everyone else sees "not found"), and only after
 * a code from an authenticator app. Locks after 30 minutes idle and 12 hours at most.
 */
export function AdminPage() {
  const { data: me, isLoading } = useMe();
  const qc = useQueryClient();
  const session = useQuery({ queryKey: ["admin", "session"], queryFn: () => get<AdminSession>("/session"), enabled: Boolean(me?.isAdmin), staleTime: 60_000 });
  const fromHash = (): Tab => (TABS.some((t) => t.id === location.hash.slice(1)) ? (location.hash.slice(1) as Tab) : "overview");
  const [tab, setTab] = useState<Tab>(fromHash);
  useEffect(() => {
    if (location.hash.slice(1) !== tab) history.replaceState(null, "", `#${tab}`);
  }, [tab]);
  useEffect(() => {
    const onHash = () => setTab(fromHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  useEffect(() => {
    onLocked = () => {
      qc.setQueryData<AdminSession>(["admin", "session"], (s) => (s ? { ...s, unlocked: false } : s));
      qc.removeQueries({ predicate: (q) => q.queryKey[0] === "admin" && q.queryKey[1] !== "session" });
    };
    return () => {
      onLocked = () => undefined;
    };
  }, [qc]);
  const lock = useMutation({
    mutationFn: () => api.post("/admin/lock"),
    onSettled: () => onLocked(),
  });

  if (isLoading || (me?.isAdmin && session.isLoading)) return <Skeleton className="h-64" />;
  if (!me?.isAdmin) return <NotFound />;
  const s = session.data;
  if (!s) return <Loading error={session.error} retry={() => void session.refetch()} />;
  if (!s.totpEnabled) return <SetupScreen session={s} />;
  if (!s.unlocked) return <UnlockScreen session={s} />;
  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight">Admin</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-ink-2">
            <span className="inline-flex items-center gap-1 text-easy"><ShieldCheck className="size-4" /> Unlocked</span>
            <span className="text-[13px] text-muted">· locks after {s.idleMinutes} minutes idle{s.hardLimitAt && ` or at ${new Date(s.hardLimitAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`}</span>
            <button className="btn-ghost h-7 px-2 text-[13px]" onClick={() => lock.mutate()} disabled={lock.isPending}><Lock className="size-3.5" /> Lock now</button>
          </p>
        </div>
        <div className="flex flex-wrap rounded-xl border border-line bg-surface p-1" role="tablist">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
              className={clsx("flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium", tab === t.id ? "bg-primary-container text-primary" : "text-ink-2 hover:text-ink")}>
              <t.icon className="size-4" /> {t.label}
            </button>
          ))}
        </div>
      </div>
      {s.byUsernameOnly && <IdWarning userId={s.userId} />}
      {s.backupCodesLeft !== null && s.backupCodesLeft <= 3 && (
        <div className="card mb-6 flex items-center gap-3 border-medium/40 bg-medium-soft/60 p-4 text-[13px]"><AlertTriangle className="size-5 shrink-0 text-medium" /> Only {s.backupCodesLeft} backup codes left. Make new ones in the Log tab.</div>
      )}
      {tab === "overview" && <OverviewTab />}
      {tab === "ai" && <AiTab />}
      {tab === "health" && <HealthTab />}
      {tab === "users" && <UsersTab />}
      {tab === "log" && <LogTab session={s} />}
    </>
  );
}

function IdWarning({ userId }: { userId: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="card mb-6 space-y-2 border-medium/40 bg-medium-soft/60 p-4 text-[13px]">
      <p className="flex items-center gap-2 font-semibold"><AlertTriangle className="size-4 text-medium" /> You're an admin by username</p>
      <p className="text-ink-2">Switch to your account ID so a future account with your username could never become admin. On Render, add <b>ADMIN_USER_IDS</b> with this value, then remove ADMIN_USERNAMES:</p>
      <div className="flex items-center gap-2">
        <code className="rounded-lg bg-surface px-2.5 py-1.5 font-mono text-[12px]">{userId}</code>
        <button className="btn-secondary h-8 text-[13px]" onClick={() => void navigator.clipboard.writeText(userId).then(() => setCopied(true))}><Copy className="size-3.5" /> {copied ? "Copied" : "Copy"}</button>
      </div>
    </div>
  );
}

// ---- Locked: set up the authenticator app, or enter its code ----

function LockFrame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-md py-8">
      <div className="card space-y-5 p-7">
        <div className="flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-2xl bg-primary-container text-primary"><ShieldCheck className="size-6" /></span>
          <div><h1 className="text-xl font-bold tracking-tight">{title}</h1><p className="text-[13px] text-ink-2">Admin needs a code from your authenticator app.</p></div>
        </div>
        {children}
      </div>
    </div>
  );
}

function CodeInput({ value, onChange, onSubmit, placeholder = "123 456", label = "Code" }: { value: string; onChange: (v: string) => void; onSubmit: () => void; placeholder?: string; label?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <input ref={ref} className="input h-12 w-full text-center font-mono text-xl tracking-[0.3em]" inputMode="text" autoComplete="one-time-code" aria-label={label}
      placeholder={placeholder} value={value} maxLength={20} onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => e.key === "Enter" && onSubmit()} />
  );
}

function SetupScreen({ session }: { session: AdminSession }) {
  const qc = useQueryClient();
  const [code, setCode] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  const [saved, setSaved] = useState(false);
  const start = useMutation({ mutationFn: async () => (await api.post<{ secret: string; otpauthUrl: string; qr: string }>("/admin/setup/start")).data });
  const confirm = useMutation({
    mutationFn: async () => (await api.post<{ backupCodes: string[] }>("/admin/setup/confirm", { code })).data,
    onSuccess: (d) => setCodes(d.backupCodes),
  });
  const finish = () => void qc.invalidateQueries({ queryKey: ["admin", "session"] });

  if (codes) {
    return (
      <LockFrame title="Save your backup codes">
        <p className="text-[13px] text-ink-2">If you lose your phone, each of these opens admin once. They're shown only now: keep them somewhere safe (a password manager is ideal), not on the same phone.</p>
        <BackupCodes codes={codes} />
        <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} /> I've saved them somewhere safe</label>
        <button className="btn-primary h-11 w-full" disabled={!saved} onClick={finish}>Open admin</button>
      </LockFrame>
    );
  }
  return (
    <LockFrame title="Set up two-step verification">
      {session.lockedUntil && <p className="rounded-lg bg-hard-soft px-3 py-2 text-[13px] text-hard">Too many wrong codes. Try again after {new Date(session.lockedUntil).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.</p>}
      {!start.data ? (
        <>
          <ol className="list-decimal space-y-1.5 pl-5 text-[13px] text-ink-2">
            <li>Install an authenticator app on your phone: Google Authenticator, Microsoft Authenticator, Authy, or your password manager.</li>
            <li>Scan the QR code shown next.</li>
            <li>Type the 6-digit code it shows.</li>
          </ol>
          <button className="btn-primary h-11 w-full" onClick={() => start.mutate()} disabled={start.isPending}>{start.isPending ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />} Show QR code</button>
          {start.isError && <p className="text-[13px] text-hard">{errorMessage(start.error)}</p>}
        </>
      ) : (
        <>
          <div className="flex flex-col items-center gap-3">
            <img src={start.data.qr} alt="QR code for your authenticator app" className="size-52 rounded-xl border border-line bg-white p-2" />
            <details className="w-full text-[12px] text-ink-2">
              <summary className="cursor-pointer text-center">Can't scan? Enter this key instead</summary>
              <code className="mt-2 block break-all rounded-lg bg-canvas p-2 text-center font-mono">{start.data.secret.match(/.{1,4}/g)?.join(" ")}</code>
            </details>
          </div>
          <CodeInput value={code} onChange={setCode} onSubmit={() => code.trim() && confirm.mutate()} />
          <button className="btn-primary h-11 w-full" disabled={confirm.isPending || code.replace(/\s/g, "").length < 6} onClick={() => confirm.mutate()}>
            {confirm.isPending && <Loader2 className="size-4 animate-spin" />} Turn on and continue
          </button>
          {confirm.isError && <p className="text-[13px] text-hard">{errorMessage(confirm.error)}</p>}
        </>
      )}
    </LockFrame>
  );
}

function UnlockScreen({ session }: { session: AdminSession }) {
  const qc = useQueryClient();
  const [code, setCode] = useState("");
  const [backup, setBackup] = useState(false);
  const unlock = useMutation({
    mutationFn: async () => (await api.post("/admin/unlock", { code })).data,
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["admin", "session"] }),
    onError: () => setCode(""),
  });
  const submit = () => code.trim() && !unlock.isPending && unlock.mutate();
  return (
    <LockFrame title="Unlock admin">
      {session.lockedUntil && !unlock.isError && <p className="rounded-lg bg-hard-soft px-3 py-2 text-[13px] text-hard">Too many wrong codes. Try again after {new Date(session.lockedUntil).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.</p>}
      <p className="text-[13px] text-ink-2">{backup ? "Enter one of your backup codes. Each works once." : "Open your authenticator app and enter the 6-digit code for CodeAtlas Admin."}</p>
      <CodeInput key={String(backup)} value={code} onChange={setCode} onSubmit={submit} placeholder={backup ? "xxxx-xxxx-xxxx" : "123 456"} label={backup ? "Backup code" : "Code"} />
      <button className="btn-primary h-11 w-full" disabled={unlock.isPending || code.replace(/\s/g, "").length < 6} onClick={submit}>
        {unlock.isPending && <Loader2 className="size-4 animate-spin" />} Unlock
      </button>
      {unlock.isError && <p className="text-[13px] text-hard">{errorMessage(unlock.error)}</p>}
      <button className="w-full text-center text-[13px] text-ink-2 hover:text-ink" onClick={() => { setBackup(!backup); setCode(""); unlock.reset(); }}>
        {backup ? "Use the authenticator app instead" : "Lost your phone? Use a backup code"}
      </button>
    </LockFrame>
  );
}

function BackupCodes({ codes }: { codes: string[] }) {
  const [copied, setCopied] = useState(false);
  const text = `CodeAtlas admin backup codes (each works once)\n\n${codes.join("\n")}\n`;
  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    a.download = "codeatlas-admin-backup-codes.txt";
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <div className="space-y-3">
      <ul className="grid grid-cols-2 gap-2 rounded-xl bg-canvas p-3 font-mono text-[13px]">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
      <div className="flex gap-2">
        <button className="btn-secondary h-9 flex-1 text-[13px]" onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true))}><Copy className="size-4" /> {copied ? "Copied" : "Copy"}</button>
        <button className="btn-secondary h-9 flex-1 text-[13px]" onClick={download}><Download className="size-4" /> Download</button>
      </div>
    </div>
  );
}

// ---- Shared bits ----

function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "warn" | "bad" }) {
  return (
    <div className="card min-w-0 p-5">
      <p className="text-[13px] text-ink-2">{label}</p>
      <p className={clsx("mt-2 font-display text-[28px] font-bold leading-none", tone === "warn" && "text-medium", tone === "bad" && "text-hard")}>{value}</p>
      {sub && <p className="mt-2 text-xs text-muted">{sub}</p>}
    </div>
  );
}

function Card({ title, icon, action, children }: { title: string; icon?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="card p-6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-semibold">{icon}{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function DayBars({ data, unit }: { data: DayCount[]; unit: string }) {
  const rows = data.map((d) => ({ ...d, label: new Date(`${d.day}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) }));
  return (
    <ResponsiveContainer width="100%" height={200}>
      <BarChart data={rows} margin={{ top: 16, right: 4, left: -24, bottom: 0 }}>
        <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: "var(--color-line)" }} tick={{ fill: "var(--color-ink-2)", fontSize: 11 }} interval="preserveStartEnd" />
        <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: "var(--color-muted)", fontSize: 11 }} />
        <Tooltip cursor={{ fill: "var(--color-canvas)" }} contentStyle={{ borderRadius: 12, border: "1px solid var(--color-line)", fontSize: 12 }} formatter={(v) => [`${v} ${unit}`, ""]} />
        <Bar dataKey="count" fill="var(--color-brand)" radius={[6, 6, 0, 0]} maxBarSize={28} />
      </BarChart>
    </ResponsiveContainer>
  );
}

function Loading({ error, retry }: { error: unknown; retry: () => void }) {
  if (error) return <div className="card flex items-center justify-between gap-3 p-6 text-hard"><span>{errorMessage(error)}</span><button className="btn-secondary h-9 text-[13px]" onClick={retry}>Try again</button></div>;
  return <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-28" />)}</div>;
}

function Refresh({ fetching, onClick }: { fetching: boolean; onClick: () => void }) {
  return <button className="btn-ghost h-8 text-[13px]" onClick={onClick} disabled={fetching}><RefreshCw className={clsx("size-4", fetching && "animate-spin")} /> Refresh</button>;
}

// ---- Overview ----

function OverviewTab() {
  const q = useQuery({ queryKey: ["admin", "overview"], queryFn: () => get<Overview>("/overview"), refetchInterval: 60_000 });
  const d = q.data;
  if (!d) return <Loading error={q.error} retry={() => void q.refetch()} />;
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Users" value={d.users.total} sub={`+${d.users.newThisWeek} this week · ${d.users.leetcodeLinked} linked LeetCode`} />
        <Stat label="Active today" value={d.users.activeToday} sub={`${d.users.activeThisWeek} this week`} />
        <Stat label="Problems logged" value={d.problems.total} sub={`+${d.problems.today} today`} />
        <Stat label="Revisions" value={d.revisions.total} sub={`+${d.revisions.today} today`} />
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2"><Card title="Sign-ups, last 14 days" icon={<Users className="size-[18px] text-primary" />} action={<Refresh fetching={q.isFetching} onClick={() => void q.refetch()} />}><DayBars data={d.signups} unit="sign-ups" /></Card></div>
        <div className="space-y-4">
          <Stat label="Voice notes" value={d.voiceNotes.total} sub={`+${d.voiceNotes.today} today`} />
          <Stat label="Live demo accounts" value={`${d.demos.live} / ${d.demos.max}`} tone={d.demos.live > d.demos.max * 0.8 ? "warn" : undefined} sub="New demos are refused at the cap; old ones are removed hourly." />
        </div>
      </div>
      <p className="text-xs text-muted">"Active" counts anyone who used the website, app or extension. It's tracked from this release on, so it starts low. Demo accounts aren't counted in user numbers.</p>
    </div>
  );
}

// ---- AI ----

function AiTab() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin", "ai"], queryFn: () => get<AiInfo>("/ai"), refetchInterval: 30_000 });
  const [open, setOpen] = useState<SharedAnswer | null>(null);
  const remove = useMutation({
    mutationFn: (s: SharedAnswer) => api.delete("/admin/ai/shared", { data: { kind: s.kind, key: s.key } }),
    onSuccess: () => {
      setOpen(null);
      void qc.invalidateQueries({ queryKey: ["admin", "ai"] });
    },
  });
  const d = q.data;
  if (!d) return <Loading error={q.error} retry={() => void q.refetch()} />;
  const t = d.traffic;
  return (
    <div className="space-y-6">
      {!d.enabled && <div className="card p-5 text-hard">AI is off: NVIDIA_API_KEY isn't set on the server.</div>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="AI requests today" value={d.today.requests} sub={`${d.today.people} ${d.today.people === 1 ? "person" : "people"} · limit ${d.dailyLimit} each`} />
        <Stat label="Busiest minute today" value={`${t.peakMinuteToday} / ${t.rateLimit}`} tone={t.peakMinuteToday >= t.rateLimit ? "bad" : t.peakMinuteToday >= t.rateLimit * 0.75 ? "warn" : undefined}
          sub={t.peakAt ? `at ${new Date(t.peakAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} · since the server started` : "Calls to NVIDIA per minute"} />
        <Stat label="Right now" value={t.lastMinute} sub={`calls in the last minute · ${t.lastHour} in the last hour`} />
        <Stat label="Saved by shared answers" value={d.shared.requestsSaved} sub={`${d.shared.answers} shared answers stored`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Model status" icon={<Activity className="size-[18px] text-primary" />} action={<Refresh fetching={q.isFetching} onClick={() => void q.refetch()} />}>
          <div className="space-y-3 text-[13px]">
            {d.lastSuccess ? (
              <p className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-easy" /><span>Last answer from <b className="font-mono font-medium">{d.lastSuccess.model}</b> in {(d.lastSuccess.ms / 1000).toFixed(1)} s, {ago(d.lastSuccess.at)}.</span></p>
            ) : <p className="text-muted">No answers since the server started.</p>}
            {d.lastFailure && (
              <div className="rounded-xl bg-hard-soft p-3 text-hard">
                <p className="flex items-center gap-2 font-medium"><XCircle className="size-4" /> Last failure {ago(d.lastFailure.at)}</p>
                <ul className="mt-2 space-y-1 font-mono text-[12px]">{d.lastFailure.reasons.map((r) => <li key={r} className="break-words">{r}</li>)}</ul>
              </div>
            )}
            <div>
              <p className="mb-1.5 text-xs text-ink-2">Models, in the order they're tried</p>
              <ol className="space-y-1 font-mono text-[12px]">{d.models.map((m, i) => <li key={m}>{i + 1}. {m}{d.lastSuccess?.model === m && <span className="ml-2 rounded-full bg-easy-soft px-2 py-0.5 font-sans text-[11px] text-easy">answering</span>}</li>)}</ol>
            </div>
          </div>
        </Card>
        <Card title="AI requests, last 7 days" icon={<Bot className="size-[18px] text-primary" />}><DayBars data={d.week} unit="requests" /></Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Card title="Most-used shared answers" icon={<Bot className="size-[18px] text-primary" />}>
            {d.shared.top.length === 0 ? <p className="text-[13px] text-muted">None yet. The first answer to a hint or "why this pattern" is shared with everyone after.</p> : (
              <ul className="divide-y divide-line">
                {d.shared.top.map((s) => (
                  <li key={`${s.kind}:${s.key}`} className="flex items-center gap-3 py-2.5 text-[13px]">
                    <span className="min-w-0 flex-1 truncate"><b className="font-medium">{s.problem}</b> <span className="text-ink-2">· {s.kind === "hint" ? `hint ${s.level ?? ""}` : s.kind}</span></span>
                    <span className="shrink-0 text-xs text-muted">{s.uses} reuses</span>
                    <button className="btn-ghost h-8 shrink-0 text-[13px]" onClick={() => setOpen(s)}>View</button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
        <Card title="Top users today" icon={<Users className="size-[18px] text-primary" />}>
          {d.topUsersToday.length === 0 ? <p className="text-[13px] text-muted">Nobody has used AI today.</p> : (
            <ul className="space-y-2 text-[13px]">{d.topUsersToday.map((u) => <li key={u.id} className="flex justify-between gap-2"><span className="truncate">@{u.username}</span><span className={clsx("font-semibold", u.count >= d.dailyLimit && "text-hard")}>{u.count} / {d.dailyLimit}</span></li>)}</ul>
          )}
        </Card>
      </div>

      <Modal open={Boolean(open)} onClose={() => setOpen(null)} title={open ? `${open.problem} · ${open.kind === "hint" ? `hint ${open.level ?? ""}` : open.kind}` : ""}
        footer={open && (
          <div className="flex w-full items-center justify-between gap-3">
            <span className="text-xs text-muted">{open.model} · {formatDate(open.createdAt)} · {open.uses} reuses</span>
            <button className="btn h-9 bg-hard px-3 text-[13px] text-white hover:bg-hard/90" disabled={remove.isPending} onClick={() => remove.mutate(open)}>
              {remove.isPending ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />} Delete shared answer
            </button>
          </div>
        )}>
        {open && (
          <div className="space-y-3">
            <p className="whitespace-pre-wrap rounded-xl bg-canvas p-3 text-[13px] leading-relaxed">{open.preview}{open.preview.length >= 280 && "…"}</p>
            <p className="text-xs text-ink-2">Deleting it means the next person who asks gets a fresh answer, which then becomes the shared one. People who already saved it keep their copy.</p>
            {remove.isError && <p className="text-[13px] text-hard">{errorMessage(remove.error)}</p>}
          </div>
        )}
      </Modal>
    </div>
  );
}

// ---- Health ----

function HealthTab() {
  const q = useQuery({ queryKey: ["admin", "health"], queryFn: () => get<Health>("/health"), refetchInterval: 60_000 });
  const d = q.data;
  if (!d) return <Loading error={q.error} retry={() => void q.refetch()} />;
  const biggest = d.database.tables[0]?.bytes || 1;
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Database size" value={bytes(d.database.bytes)} sub="Neon's free plan has a storage cap: keep an eye on it" />
        <Stat label="Voice recordings" value={bytes(d.voice.bytes)} sub={`${d.voice.notes} recordings`} />
        <Stat label="Server running for" value={timeAgo(d.server.startedAt).replace(" ago", "").replace("just now", "under a minute")} sub={`${d.server.memoryMb} MB memory · Node ${d.server.node}${d.server.commit ? ` · ${d.server.commit}` : ""}`} />
        <Stat label="LeetCode sync problems" value={d.syncFailures.length} tone={d.syncFailures.length ? "warn" : undefined} sub="Users whose last sync failed" />
      </div>

      <Card title="Background jobs" icon={<Activity className="size-[18px] text-primary" />} action={<Refresh fetching={q.isFetching} onClick={() => void q.refetch()} />}>
        <div className="grid gap-4 md:grid-cols-2">
          {d.jobs.map((j) => (
            <div key={j.job} className="rounded-2xl border border-line p-4">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold">{j.name}</p>
                <JobBadge run={j.last} />
              </div>
              {j.last ? (
                <p className="mt-1 text-[13px] text-ink-2">{ago(j.last.startedAt)}{j.last.summary && <> · {j.last.summary}</>}</p>
              ) : <p className="mt-1 text-[13px] text-muted">No runs recorded yet (recording starts with this release).</p>}
              {j.recent.length > 1 && (
                <div className="mt-3 flex gap-1" aria-label="Recent runs, newest first">
                  {j.recent.map((r) => <span key={r.id} title={`${new Date(r.startedAt).toLocaleString()}: ${r.summary ?? ""}`} className={clsx("h-2 flex-1 rounded-full", r.ok === true ? "bg-easy" : r.ok === false ? "bg-hard" : "bg-line-strong")} />)}
                </div>
              )}
            </div>
          ))}
        </div>
        <p className="mt-3 text-xs text-muted">Both are started by GitHub Actions: the sync every few hours, reminders hourly. Keep-awake only pings the server, so it isn't listed.</p>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Biggest tables" icon={<Database className="size-[18px] text-primary" />}>
          <ul className="space-y-2.5 text-[13px]">
            {d.database.tables.map((t) => (
              <li key={t.name}>
                <div className="flex justify-between gap-2"><span className="font-mono text-[12px]">{t.name}</span><span className="text-ink-2">{bytes(t.bytes)}{t.rows > 0 && ` · ~${t.rows.toLocaleString()} rows`}</span></div>
                <div className="mt-1 h-1.5 rounded-full bg-canvas"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(2, (t.bytes / biggest) * 100)}%` }} /></div>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="LeetCode sync failures" icon={<AlertTriangle className="size-[18px] text-medium" />}>
          {d.syncFailures.length === 0 ? <p className="text-[13px] text-muted">Every linked account synced fine last time.</p> : (
            <ul className="divide-y divide-line text-[13px]">
              {d.syncFailures.map((f) => (
                <li key={f.username} className="py-2.5">
                  <p><b className="font-medium">@{f.username}</b> <span className="text-ink-2">→ LeetCode {f.leetcodeUsername ?? "?"}</span> <span className="text-xs text-muted">· {ago(f.lastSyncedAt)}</span></p>
                  <p className="mt-0.5 break-words text-xs text-hard">{f.error}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

function JobBadge({ run }: { run: JobRun | null }) {
  if (!run) return <span className="rounded-full bg-canvas px-2 py-0.5 text-[11px] text-muted">No data</span>;
  if (run.ok === null) return <span className="rounded-full bg-primary-container px-2 py-0.5 text-[11px] text-primary">Running</span>;
  return run.ok
    ? <span className="rounded-full bg-easy-soft px-2 py-0.5 text-[11px] font-medium text-easy">Worked</span>
    : <span className="rounded-full bg-hard-soft px-2 py-0.5 text-[11px] font-medium text-hard">Failed</span>;
}

// ---- Users ----

function UsersTab() {
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const [demo, setDemo] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  useEffect(() => {
    const t = setTimeout(() => {
      setSearch(q.trim());
      setPage(0);
    }, 300);
    return () => clearTimeout(t);
  }, [q]);
  const list = useQuery({
    queryKey: ["admin", "users", search, page, demo],
    queryFn: () => get<{ items: UserRow[]; total: number; page: number; pageSize: number }>("/users", { q: search || undefined, page, demo: demo ? "true" : undefined }),
    placeholderData: keepPreviousData,
  });
  const d = list.data;
  const pages = d ? Math.max(1, Math.ceil(d.total / d.pageSize)) : 1;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative min-w-64 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input className="input h-10 w-full pl-9" placeholder="Search username, name, email or LeetCode username" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search users" />
        </label>
        <label className="flex items-center gap-2 text-[13px] text-ink-2"><input type="checkbox" checked={demo} onChange={(e) => { setDemo(e.target.checked); setPage(0); }} /> Demo accounts</label>
        {d && <span className="text-[13px] text-muted">{d.total} {d.total === 1 ? "user" : "users"}</span>}
      </div>
      {!d ? <Loading error={list.error} retry={() => void list.refetch()} /> : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-[13px]">
            <thead className="border-b border-line text-xs text-ink-2">
              <tr><th className="px-4 py-3 font-medium">User</th><th className="px-4 py-3 font-medium">LeetCode</th><th className="px-4 py-3 font-medium">Problems</th><th className="px-4 py-3 font-medium">Last active</th><th className="px-4 py-3 font-medium">Joined</th></tr>
            </thead>
            <tbody className="divide-y divide-line">
              {d.items.map((u) => (
                <tr key={u.id} className="cursor-pointer hover:bg-canvas" onClick={() => setOpenId(u.id)}>
                  <td className="px-4 py-2.5"><p className="font-medium">@{u.username}{u.isDemo && <span className="ml-2 rounded-full bg-canvas px-2 py-0.5 text-[10px] text-muted">demo</span>}</p><p className="text-xs text-muted">{u.displayName ? `${u.displayName} · ` : ""}{u.email}</p></td>
                  <td className="px-4 py-2.5 text-ink-2">{u.leetcodeUsername ? <>{u.leetcodeUsername}{u.leetcodeVerified && <CheckCircle2 className="ml-1 inline size-3.5 text-easy" aria-label="verified" />}</> : "—"}</td>
                  <td className="px-4 py-2.5">{u.problems}</td>
                  <td className="px-4 py-2.5 text-ink-2">{ago(u.lastSeenAt)}</td>
                  <td className="px-4 py-2.5 text-ink-2">{formatDate(u.createdAt)}</td>
                </tr>
              ))}
              {d.items.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-muted">No users match.</td></tr>}
            </tbody>
          </table>
        </div>
      )}
      {d && pages > 1 && (
        <div className="flex items-center justify-end gap-2 text-[13px]">
          <button className="btn-secondary h-8 px-2" disabled={page === 0} onClick={() => setPage(page - 1)} aria-label="Previous page"><ChevronLeft className="size-4" /></button>
          <span className="text-ink-2">Page {page + 1} of {pages}</span>
          <button className="btn-secondary h-8 px-2" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)} aria-label="Next page"><ChevronRight className="size-4" /></button>
        </div>
      )}
      <UserModal id={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}

function UserModal({ id, onClose }: { id: string | null; onClose: () => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin", "user", id], queryFn: () => get<UserDetail>(`/users/${id}`), enabled: Boolean(id) });
  const [confirm, setConfirm] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  useEffect(() => {
    setConfirm("");
    setDeleting(false);
    setDone(null);
  }, [id]);
  const act = useMutation({
    mutationFn: async (action: "reset-ai" | "sign-out" | "delete") => {
      if (action === "delete") await api.delete(`/admin/users/${id}`, { data: { confirm } });
      else await api.post(`/admin/users/${id}/${action}`);
      return action;
    },
    onSuccess: (action) => {
      void qc.invalidateQueries({ queryKey: ["admin"] });
      if (action === "delete") onClose();
      else setDone(action === "reset-ai" ? "AI allowance reset for today." : "Signed out everywhere, and the extension disconnected.");
    },
  });
  const u = q.data;
  return (
    <Modal open={Boolean(id)} onClose={onClose} title={u ? `@${u.username}` : "User"}>
      {!u ? <Skeleton className="h-48" /> : (
        <div className="space-y-4 text-[13px]">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
            <dt className="text-ink-2">Name</dt><dd>{u.displayName || "—"}</dd>
            <dt className="text-ink-2">Email</dt><dd className="break-all">{u.email}</dd>
            <dt className="text-ink-2">Sign-in</dt><dd>{[u.hasPassword && "password", u.google && "Google"].filter(Boolean).join(" + ") || "—"}</dd>
            <dt className="text-ink-2">Joined</dt><dd>{formatDate(u.createdAt)}</dd>
            <dt className="text-ink-2">Last active</dt><dd>{ago(u.lastSeenAt)}</dd>
            <dt className="text-ink-2">LeetCode</dt>
            <dd>{u.leetcode ? <>{u.leetcode.username}{u.leetcode.verified ? " (verified)" : ""} · {u.leetcode.solved ?? "?"} solved · synced {ago(u.leetcode.lastSyncedAt)}{u.leetcode.lastError && <span className="block text-hard">{u.leetcode.lastError}</span>}</> : "not linked"}</dd>
            <dt className="text-ink-2">Activity</dt><dd>{u.counts.problems} problems · {u.counts.revisions} revisions{u.counts.lastRevision && ` (last ${ago(u.counts.lastRevision)})`} · {u.counts.voiceNotes} voice notes ({bytes(u.counts.voiceBytes)})</dd>
            <dt className="text-ink-2">Extension</dt><dd>{u.counts.extensionConnections ? `${u.counts.extensionConnections} connected` : "not connected"}</dd>
            <dt className="text-ink-2">Reminders</dt><dd>{[u.reminders.email && "email", u.reminders.push && "push", u.reminders.weekly && "weekly report"].filter(Boolean).join(", ") || "off"} · {u.reminders.hour}:00 {u.reminders.timezone}</dd>
            <dt className="text-ink-2">AI today</dt><dd>{u.ai.usedToday} of {u.ai.limit}</dd>
          </dl>
          <p className="text-xs text-muted">Notes and code are private and aren't shown here.</p>
          <div className="flex flex-wrap gap-2 border-t border-line pt-4">
            <button className="btn-secondary h-9 text-[13px]" disabled={act.isPending || u.ai.usedToday === 0} onClick={() => act.mutate("reset-ai")}><RotateCcw className="size-4" /> Reset AI allowance</button>
            <button className="btn-secondary h-9 text-[13px]" disabled={act.isPending} onClick={() => act.mutate("sign-out")}><LogOut className="size-4" /> Sign out everywhere</button>
            {!deleting && <button className="btn-ghost h-9 text-[13px] text-hard" onClick={() => setDeleting(true)}><Trash2 className="size-4" /> Delete account</button>}
          </div>
          {done && <p className="rounded-lg bg-easy-soft px-3 py-2 text-easy">{done}</p>}
          {deleting && (
            <div className="space-y-2 rounded-xl border border-hard/30 bg-hard-soft p-3">
              <p className="text-hard">This deletes @{u.username} and all their problems, notes, revisions and voice notes. It can't be undone. Type <b>{u.username}</b> to confirm.</p>
              <div className="flex gap-2">
                <input className="input h-9 flex-1" value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-label="Type the username to confirm" />
                <button className="btn h-9 bg-hard px-3 text-white hover:bg-hard/90" disabled={act.isPending || confirm.trim().toLowerCase() !== u.username.toLowerCase()} onClick={() => act.mutate("delete")}>Delete</button>
              </div>
            </div>
          )}
          {act.isError && <p className="text-hard">{errorMessage(act.error)}</p>}
        </div>
      )}
    </Modal>
  );
}

// ---- Log ----

const ACTIONS: Record<string, string> = {
  totp_setup: "Turned on two-step verification",
  unlock: "Unlocked admin",
  unlock_backup_code: "Unlocked admin with a backup code",
  unlock_failed: "Wrong code",
  unlock_locked_out: "Locked out after wrong codes",
  lock: "Locked admin",
  backup_codes_renewed: "Made new backup codes",
  totp_reset_from_server: "Two-step verification reset from the server",
  view_user: "Viewed user",
  reset_ai_allowance: "Reset AI allowance",
  sign_out_user: "Signed user out everywhere",
  delete_user: "Deleted account",
  delete_shared_answer: "Deleted shared AI answer",
};
const WARN = new Set(["unlock_failed", "unlock_locked_out", "delete_user", "totp_reset_from_server", "unlock_backup_code"]);

function LogTab({ session }: { session: AdminSession }) {
  const [page, setPage] = useState(0);
  const q = useQuery({ queryKey: ["admin", "audit", page], queryFn: () => get<{ items: AuditEntry[]; total: number; pageSize: number }>("/audit", { page }), placeholderData: keepPreviousData });
  const d = q.data;
  const pages = d ? Math.max(1, Math.ceil(d.total / d.pageSize)) : 1;
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="lg:col-span-2">
        <Card title="Admin log" icon={<ScrollText className="size-[18px] text-primary" />} action={<Refresh fetching={q.isFetching} onClick={() => void q.refetch()} />}>
          {!d ? <Skeleton className="h-40" /> : d.items.length === 0 ? <p className="text-[13px] text-muted">Nothing yet.</p> : (
            <ul className="divide-y divide-line text-[13px]">
              {d.items.map((e) => (
                <li key={e.id} className="flex items-start gap-3 py-2.5">
                  <span className={clsx("mt-1.5 size-2 shrink-0 rounded-full", WARN.has(e.action) ? "bg-hard" : "bg-line-strong")} />
                  <div className="min-w-0 flex-1">
                    <p><b className="font-medium">{ACTIONS[e.action] ?? e.action}</b>{e.targetLabel && <span className="text-ink-2"> · {e.action === "delete_shared_answer" ? e.targetLabel : `@${e.targetLabel}`}</span>}{e.detail && <span className="text-ink-2"> · {e.detail}</span>}</p>
                    <p className="truncate text-xs text-muted" title={e.userAgent ?? ""}>@{e.adminUsername} · {e.ip ?? "unknown IP"} · {shortAgent(e.userAgent)}</p>
                  </div>
                  <time className="shrink-0 text-xs text-muted" dateTime={e.at} title={new Date(e.at).toLocaleString()}>{timeAgo(e.at)}</time>
                </li>
              ))}
            </ul>
          )}
          {d && pages > 1 && (
            <div className="mt-3 flex items-center justify-end gap-2 text-[13px]">
              <button className="btn-secondary h-8 px-2" disabled={page === 0} onClick={() => setPage(page - 1)} aria-label="Newer"><ChevronLeft className="size-4" /></button>
              <span className="text-ink-2">Page {page + 1} of {pages}</span>
              <button className="btn-secondary h-8 px-2" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)} aria-label="Older"><ChevronRight className="size-4" /></button>
            </div>
          )}
          <p className="mt-3 text-xs text-muted">The log can't be edited or cleared from the website. IPs come through Vercel's proxy, so treat them as a hint.</p>
        </Card>
      </div>
      <SecurityCard session={session} />
    </div>
  );
}

function shortAgent(ua: string | null) {
  if (!ua) return "unknown browser";
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} on ${os}` : browser;
}

function SecurityCard({ session }: { session: AdminSession }) {
  const qc = useQueryClient();
  const [code, setCode] = useState("");
  const [open, setOpen] = useState(false);
  const renew = useMutation({
    mutationFn: async () => (await api.post<{ backupCodes: string[] }>("/admin/backup-codes", { code })).data,
    onSuccess: () => {
      setCode("");
      void qc.invalidateQueries({ queryKey: ["admin", "session"] });
      void qc.invalidateQueries({ queryKey: ["admin", "audit"] });
    },
  });
  return (
    <Card title="Security" icon={<ShieldCheck className="size-[18px] text-primary" />}>
      <div className="space-y-3 text-[13px]">
        <p className="flex items-center gap-2"><CheckCircle2 className="size-4 text-easy" /> Two-step verification is on</p>
        <p className="text-ink-2">{session.backupCodesLeft} of 10 backup codes left.</p>
        {!open && !renew.data && <button className="btn-secondary h-9 w-full text-[13px]" onClick={() => setOpen(true)}><KeyRound className="size-4" /> Make new backup codes</button>}
        {open && !renew.data && (
          <div className="space-y-2">
            <p className="text-ink-2">Enter a code from your app. The old backup codes will stop working.</p>
            <CodeInput value={code} onChange={setCode} onSubmit={() => renew.mutate()} />
            <button className="btn-primary h-9 w-full text-[13px]" disabled={renew.isPending || code.replace(/\s/g, "").length < 6} onClick={() => renew.mutate()}>Make new codes</button>
            {renew.isError && <p className="text-hard">{errorMessage(renew.error)}</p>}
          </div>
        )}
        {renew.data && <><p className="font-medium">Your new backup codes (shown once):</p><BackupCodes codes={renew.data.backupCodes} /></>}
        <p className="border-t border-line pt-3 text-xs text-muted">Lost your phone and your backup codes? Two-step verification can only be reset by someone with database access, using the admin:reset-2fa script in the server folder.</p>
      </div>
    </Card>
  );
}

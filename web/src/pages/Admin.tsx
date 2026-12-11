import { clsx } from "clsx";
import { Activity, AlertTriangle, BarChart3, Bot, CheckCircle2, ChevronLeft, ChevronRight, Database, Loader2, LogOut, RefreshCw, RotateCcw, Search, Server, Trash2, Users, XCircle } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Modal, Skeleton } from "../components/ui";
import { useMe } from "../hooks/queries";
import { api, errorMessage } from "../lib/api";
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

const get = async <T,>(path: string, params?: object) => (await api.get<T>(`/admin${path}`, { params })).data;
const bytes = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : n < 1073741824 ? `${(n / 1048576).toFixed(1)} MB` : `${(n / 1073741824).toFixed(2)} GB`);
const ago = (iso: string | null) => (iso ? timeAgo(iso) : "never");

const TABS = [
  { id: "overview", label: "Overview", icon: BarChart3 },
  { id: "ai", label: "AI", icon: Bot },
  { id: "health", label: "Health", icon: Server },
  { id: "users", label: "Users", icon: Users },
] as const;
type Tab = (typeof TABS)[number]["id"];

/** /admin: only for usernames in ADMIN_USERNAMES on the server. Everyone else sees "not found". */
export function AdminPage() {
  const { data: me, isLoading } = useMe();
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
  if (isLoading) return <Skeleton className="h-64" />;
  if (!me?.isAdmin) return <NotFound />;
  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight">Admin</h1>
          <p className="mt-1 text-ink-2">How CodeAtlas is doing. Only you can see this page.</p>
        </div>
        <div className="flex rounded-xl border border-line bg-surface p-1" role="tablist">
          {TABS.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
              className={clsx("flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium", tab === t.id ? "bg-primary-container text-primary" : "text-ink-2 hover:text-ink")}>
              <t.icon className="size-4" /> {t.label}
            </button>
          ))}
        </div>
      </div>
      {tab === "overview" && <OverviewTab />}
      {tab === "ai" && <AiTab />}
      {tab === "health" && <HealthTab />}
      {tab === "users" && <UsersTab />}
    </>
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

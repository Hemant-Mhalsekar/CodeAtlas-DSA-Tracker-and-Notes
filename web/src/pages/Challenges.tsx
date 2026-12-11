import { useMutation, useQueryClient } from "@tanstack/react-query";
import { clsx } from "clsx";
import { Check, Crown, Flag, Plus, Swords, UserPlus } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Alert, Avatar, DifficultyBadge, EmptyState, Field, Modal, Skeleton } from "../components/ui";
import { useChallengeAction, useChallenges, useFriends, useSkillMap } from "../hooks/queries";
import { api, errorMessage, type Challenge, type GoalKind } from "../lib/api";
import { WeeklyChallengeCard } from "./Tracks";
import { addDays, localDay, startOfLocalDayIso } from "../lib/dates";
import { problemLabel, timeAgo } from "../lib/format";

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric" });
/** endsAt is the midnight after the last day; show the last day itself. */
const fmtEnd = (iso: string) => fmtDate(new Date(Date.parse(iso) - 1).toISOString());
function timeLeft(c: Challenge) {
  const now = Date.now();
  if (c.status === "upcoming") return `Starts ${fmtDate(c.startsAt)}`;
  if (c.status === "finished") return `Ended ${fmtEnd(c.endsAt)}`;
  const ms = Date.parse(c.endsAt) - now;
  const d = Math.floor(ms / 864e5), h = Math.floor((ms % 864e5) / 36e5);
  return d ? `${d}d ${h}h left` : h ? `${h}h left` : "Ends within the hour";
}
const name = (p: { me: boolean; displayName: string | null; username: string }) => (p.me ? "You" : p.displayName ?? p.username);

export function ChallengesPage() {
  const { data, isLoading } = useChallenges();
  const [params, setParams] = useSearchParams();
  const withFriend = params.get("with");
  const [creating, setCreating] = useState(Boolean(withFriend));
  const close = () => { setCreating(false); if (withFriend) setParams({}, { replace: true }); };
  return (
    <>
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-bold tracking-tight">Challenges</h1>
          <p className="mt-1 text-ink-2">Race your friends to a target. Progress counts solves inside the challenge dates, synced from LeetCode or logged here.</p>
        </div>
        <button className="btn-primary" onClick={() => setCreating(true)}><Plus className="size-4" /> New challenge</button>
      </div>
      <div className="mb-8">
        <WeeklyChallengeCard />
        <p className="mt-2 text-xs text-muted">Want to master a topic at your own pace? Try a <Link to="/tracks" className="font-medium text-primary hover:underline">topic track</Link>.</p>
      </div>
      {isLoading || !data ? <div className="grid gap-6 lg:grid-cols-2"><Skeleton className="h-64" /><Skeleton className="h-64" /></div> : (
        <div className="space-y-8">
          {data.invites.length > 0 && (
            <section>
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-2">Invites</h2>
              <div className="stagger grid gap-4 lg:grid-cols-2">{data.invites.map((c) => <InviteCard key={c.id} c={c} />)}</div>
            </section>
          )}
          <section>
            <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-2">Active</h2>
            {data.active.length ? (
              <div className="stagger grid items-start gap-6 lg:grid-cols-2">{data.active.map((c) => <ChallengeCard key={c.id} c={c} />)}</div>
            ) : (
              <EmptyState icon={<Swords className="size-5" />} title="No challenges running" body="Start one with a friend: a few Medium problems this week, or a topic sprint before an interview."
                action={<button className="btn-primary" onClick={() => setCreating(true)}><Plus className="size-4" /> New challenge</button>} />
            )}
          </section>
          {data.finished.length > 0 && (
            <section>
              <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-ink-2">Finished</h2>
              <div className="card divide-y divide-line">{data.finished.map((c) => <FinishedRow key={c.id} c={c} />)}</div>
            </section>
          )}
        </div>
      )}
      <NewChallengeModal open={creating} onClose={close} withFriend={withFriend} />
    </>
  );
}

function InviteCard({ c }: { c: Challenge }) {
  const act = useChallengeAction();
  const by = c.creator ? c.creator.displayName ?? c.creator.username : "A friend";
  return (
    <div className="card flex flex-wrap items-center gap-4 border-primary/30 p-5">
      {c.creator && <Avatar name={by} src={c.creator.avatarUrl} size={40} />}
      <div className="min-w-0 flex-1">
        <p className="text-[13px] text-ink-2"><b className="text-ink">{by}</b> challenged you</p>
        <p className="font-semibold">{c.title}</p>
        <p className="text-xs text-ink-2">{fmtDate(c.startsAt)} – {fmtEnd(c.endsAt)} · {c.members.length} in, {c.invited.length} invited</p>
      </div>
      <div className="flex gap-2">
        <button className="btn-ghost h-9" disabled={act.isPending} onClick={() => act.mutate({ kind: "respond", id: c.id, accept: false })}>Decline</button>
        <button className="btn-primary h-9" disabled={act.isPending} onClick={() => act.mutate({ kind: "respond", id: c.id, accept: true })}><Check className="size-4" /> Accept</button>
      </div>
    </div>
  );
}

function ChallengeCard({ c }: { c: Challenge }) {
  const act = useChallengeAction();
  const [inviting, setInviting] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const me = c.members.find((m) => m.me);
  const someoneDone = c.members.find((m) => m.completedAt);
  return (
    <section className="card flex min-w-0 flex-col p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-lg font-semibold leading-snug">{c.title}</h3>
          <p className="mt-0.5 text-[13px] text-ink-2">First to {c.target} {c.label} · {fmtDate(c.startsAt)} – {fmtEnd(c.endsAt)}</p>
        </div>
        <span className={clsx("shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold", c.status === "upcoming" ? "bg-canvas text-ink-2" : "bg-primary-container text-primary")}>{timeLeft(c)}</span>
      </div>
      {someoneDone && <p className="mt-3 flex items-center gap-2 rounded-xl bg-medium/10 px-3 py-2 text-[13px] font-medium text-medium"><Crown className="size-4" /> {name(someoneDone)} won by reaching {c.target} first.</p>}
      <ol className="stagger mt-4 space-y-3">
        {c.members.map((m) => (
          <li key={m.userId} className="flex items-center gap-3">
            <span className="w-4 text-center text-xs font-semibold text-ink-2">{m.rank}</span>
            <Avatar name={m.displayName ?? m.username} src={m.avatarUrl} size={30} />
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2 text-[13px]">
                <span className={clsx("flex items-center gap-1.5 truncate font-medium", m.me && "text-primary")}>{name(m)}{m.winner && <Crown className="size-3.5 text-medium" aria-label="Winner" />}</span>
                <span><b>{Math.min(m.count, c.target)}</b><span className="text-ink-2"> / {c.target}</span></span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-canvas">
                <div className={clsx("bar-grow h-full rounded-full transition-all", m.completedAt ? "bg-easy" : m.me ? "bg-primary" : "bg-heat-3")} style={{ width: `${Math.min(100, (m.count / c.target) * 100)}%` }} />
              </div>
            </div>
          </li>
        ))}
      </ol>
      {c.invited.length > 0 && <p className="mt-3 text-xs text-ink-2">Waiting on {c.invited.map((p) => p.displayName ?? p.username).join(", ")}</p>}
      {c.recent.length > 0 && (
        <div className="mt-4 border-t border-line pt-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-2">Latest</p>
          <ul className="mt-2 space-y-1.5">
            {c.recent.slice(0, 4).map((r, i) => (
              <li key={i} className="flex items-center gap-2 text-[13px]">
                <span className="min-w-0 flex-1 truncate"><b className="font-medium">{name(r)}</b> <span className="text-ink-2">solved</span> {problemLabel(r)}</span>
                <DifficultyBadge value={r.difficulty} />
                <span className="hidden shrink-0 whitespace-nowrap text-right text-xs text-muted sm:block">{timeAgo(r.solvedAt)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 pt-4">
        {me && !me.completedAt && c.status === "active" && <Link to="/discover" className="btn-secondary h-8 text-xs">Find a problem</Link>}
        {c.isCreator && <button className="btn-ghost h-8 text-xs" onClick={() => setInviting(true)}><UserPlus className="size-3.5" /> Invite</button>}
        <button className="btn-ghost ml-auto h-8 text-xs text-ink-2 hover:text-hard" onClick={() => setConfirm(true)}>{c.isCreator ? "Cancel challenge" : "Leave"}</button>
      </div>
      {c.isCreator && <InviteModal open={inviting} onClose={() => setInviting(false)} c={c} />}
      <Modal open={confirm} onClose={() => setConfirm(false)} title={c.isCreator ? "Cancel this challenge?" : "Leave this challenge?"}
        footer={<><button className="btn-ghost" onClick={() => setConfirm(false)}>Keep it</button><button className="btn-primary bg-hard hover:bg-hard/90" disabled={act.isPending} onClick={() => act.mutate({ kind: c.isCreator ? "cancel" : "leave", id: c.id }, { onSuccess: () => setConfirm(false) })}>{c.isCreator ? "Cancel challenge" : "Leave"}</button></>}>
        <p className="text-[13px] text-ink-2">{c.isCreator ? "It will be removed for everyone in it." : "You'll drop off the board; the others keep going."}</p>
      </Modal>
    </section>
  );
}

function FinishedRow({ c }: { c: Challenge }) {
  const winners = c.members.filter((m) => m.winner);
  const me = c.members.find((m) => m.me);
  return (
    <div className="flex flex-wrap items-center gap-3 px-5 py-4">
      <Flag className="size-4 text-ink-2" />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{c.title}</p>
        <p className="text-xs text-ink-2">{fmtDate(c.startsAt)} – {fmtEnd(c.endsAt)} · {c.members.length} people</p>
      </div>
      <p className="text-[13px]">{winners.length ? <span className="inline-flex items-center gap-1.5 font-medium"><Crown className="size-4 text-medium" /> {winners.map(name).join(" & ")}</span> : <span className="text-ink-2">No winner</span>}</p>
      {me && <span className="rounded-full bg-canvas px-2.5 py-1 text-xs font-semibold text-ink-2">You: #{me.rank} · {me.count}/{c.target}</span>}
    </div>
  );
}

function FriendPicker({ exclude, value, onChange }: { exclude: string[]; value: string[]; onChange: (v: string[]) => void }) {
  const { data, isLoading } = useFriends();
  const friends = (data?.friends ?? []).filter((f) => !exclude.includes(f.username));
  if (isLoading) return <Skeleton className="h-16" />;
  if (!friends.length) return <p className="text-[13px] text-ink-2">{data?.friends.length ? "Everyone's already in." : <>Add friends first on the <Link to="/friends" className="font-medium text-primary hover:underline">Friends</Link> page. You can still start a solo challenge.</>}</p>;
  return (
    <div className="flex max-h-48 flex-wrap gap-2 overflow-y-auto">
      {friends.map((f) => {
        const on = value.includes(f.username);
        return (
          <button key={f.id} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((u) => u !== f.username) : [...value, f.username])}
            className={clsx("flex items-center gap-2 rounded-full border py-1 pl-1 pr-3 text-[13px]", on ? "border-primary bg-primary-container text-primary" : "border-line hover:border-primary")}>
            <Avatar name={f.displayName ?? f.username} src={f.avatarUrl} size={22} />{f.displayName ?? f.username}{on && <Check className="size-3.5" />}
          </button>
        );
      })}
    </div>
  );
}

const PRESETS: { label: string; kind: GoalKind; target: number; days: number; topicId?: string }[] = [
  { label: "10 problems this week", kind: "TOTAL", target: 10, days: 7 },
  { label: "5 Medium in 7 days", kind: "MEDIUM", target: 5, days: 7 },
  { label: "3 Hard in 14 days", kind: "HARD", target: 3, days: 14 },
  { label: "Graphs sprint: 6 in 10 days", kind: "TOPIC", topicId: "graphs", target: 6, days: 10 },
];

function NewChallengeModal({ open, onClose, withFriend }: { open: boolean; onClose: () => void; withFriend: string | null }) {
  const today = localDay();
  const qc = useQueryClient();
  const skills = useSkillMap();
  const blank = { title: "", kind: "TOTAL" as GoalKind, topicId: "", target: 10, days: 7, start: today, invite: withFriend ? [withFriend] : ([] as string[]) };
  const [f, setF] = useState(blank);
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) { setWasOpen(open); if (open) setF(blank); }
  const create = useMutation({
    mutationFn: () => api.post("/challenges", { ...(f.title.trim() ? { title: f.title.trim() } : {}), kind: f.kind, ...(f.kind === "TOPIC" ? { topicId: f.topicId } : {}), target: f.target, days: f.days, startsAt: startOfLocalDayIso(f.start), invite: f.invite }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["challenges"] }); onClose(); },
  });
  const topicName = skills.data?.topics.find((t) => t.id === f.topicId)?.name;
  const auto = useMemo(() => {
    const noun = f.target === 1 ? "problem" : "problems";
    const what = f.kind === "TOTAL" ? noun : f.kind === "TOPIC" ? `${topicName ?? "topic"} ${noun}` : `${f.kind[0]}${f.kind.slice(1).toLowerCase()} ${noun}`;
    return `${f.target} ${what} in ${f.days} day${f.days > 1 ? "s" : ""}`;
  }, [f.kind, f.target, f.days, topicName]);
  const valid = f.target >= 1 && f.days >= 1 && f.days <= 31 && (f.kind !== "TOPIC" || f.topicId);
  return (
    <Modal open={open} onClose={onClose} title="New challenge"
      footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!valid || create.isPending} onClick={() => create.mutate()}><Swords className="size-4" /> {f.invite.length ? `Challenge ${f.invite.length} friend${f.invite.length > 1 ? "s" : ""}` : "Start solo"}</button></>}>
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((p) => <button key={p.label} type="button" className="rounded-full border border-line px-3 py-1 text-xs font-medium text-ink-2 hover:border-primary hover:text-primary" onClick={() => setF({ ...f, kind: p.kind, target: p.target, days: p.days, topicId: p.topicId ?? "" })}>{p.label}</button>)}
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field label="Solve"><input type="number" className="input" min={1} max={200} value={f.target} onChange={(e) => setF({ ...f, target: Number(e.target.value) })} /></Field>
          <div className="sm:col-span-2"><Field label="Of"><select className="input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as GoalKind })}><option value="TOTAL">Any problems</option><option value="EASY">Easy problems</option><option value="MEDIUM">Medium problems</option><option value="HARD">Hard problems</option><option value="TOPIC">One topic</option></select></Field></div>
          <Field label="In (days)"><input type="number" className="input" min={1} max={31} value={f.days} onChange={(e) => setF({ ...f, days: Number(e.target.value) })} /></Field>
        </div>
        {f.kind === "TOPIC" && <Field label="Topic"><select className="input" value={f.topicId} onChange={(e) => setF({ ...f, topicId: e.target.value })}><option value="">Choose a topic</option>{skills.data?.topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Starts"><input type="date" className="input" min={addDays(today, -7)} max={addDays(today, 30)} value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} /></Field>
          <Field label="Name (optional)"><input className="input" maxLength={80} value={f.title} placeholder={auto} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        </div>
        <div><p className="label">Invite friends</p><FriendPicker exclude={[]} value={f.invite} onChange={(invite) => setF({ ...f, invite })} /></div>
        <p className="text-xs text-ink-2">Ends {new Date(Date.parse(startOfLocalDayIso(f.start || today)) + f.days * 864e5 - 1).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" })}. Whoever reaches the target first wins; if nobody does, the most solved at the end.</p>
        {create.isError && <Alert>{errorMessage(create.error)}</Alert>}
      </div>
    </Modal>
  );
}

function InviteModal({ open, onClose, c }: { open: boolean; onClose: () => void; c: Challenge }) {
  const act = useChallengeAction();
  const [picked, setPicked] = useState<string[]>([]);
  const exclude = [...c.members, ...c.invited].map((m) => m.username);
  return (
    <Modal open={open} onClose={onClose} title="Invite friends"
      footer={<><button className="btn-ghost" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={!picked.length || act.isPending} onClick={() => act.mutate({ kind: "invite", id: c.id, usernames: picked }, { onSuccess: () => { setPicked([]); onClose(); } })}>Invite</button></>}>
      <FriendPicker exclude={exclude} value={picked} onChange={setPicked} />
      {act.isError && <div className="mt-3"><Alert>{errorMessage(act.error)}</Alert></div>}
    </Modal>
  );
}


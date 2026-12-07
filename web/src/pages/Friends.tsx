import { useQuery } from "@tanstack/react-query";
import { Activity, Check, Flame, MoreHorizontal, Search, UserMinus, Users, X, Swords } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { FriendButton } from "../components/FriendButton";
import { Avatar, DifficultyBadge, EmptyState, Skeleton } from "../components/ui";
import { useActivity, useFriendAction, useFriends } from "../hooks/queries";
import { api, errorMessage, type Relation, type UserCard } from "../lib/api";
import { problemLabel, timeAgo } from "../lib/format";

const name = (u: { displayName: string | null; username: string }) => u.displayName || u.username;

function UserSearch() {
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const search = useQuery({
    queryKey: ["user-search", debounced],
    queryFn: async () => (await api.get<{ users: (UserCard & { relation: Relation })[] }>("/users/search", { params: { q: debounced } })).data.users,
    enabled: debounced.length >= 2,
  });
  return (
    <section className="card p-5">
      <h2 className="font-semibold">Find friends</h2>
      <div className="relative mt-3">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
        <input className="input pl-9" placeholder="Search by username, name or LeetCode username" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search people" />
      </div>
      {debounced.length >= 2 && (
        <ul className="mt-3 divide-y divide-line">
          {search.isLoading && <li className="py-3 text-[13px] text-muted">Searching…</li>}
          {search.error && <li className="py-3 text-[13px] text-hard">{errorMessage(search.error)}</li>}
          {search.data?.length === 0 && <li className="py-3 text-[13px] text-muted">No one found. Ask your friend for their CodeAtlas username.</li>}
          {search.data?.map((u) => (
            <li key={u.id} className="flex items-center gap-3 py-3">
              <Avatar name={name(u)} src={u.avatarUrl} size={36} />
              <Link to={`/u/${u.username}`} className="min-w-0 flex-1">
                <p className="truncate font-medium">{name(u)}</p>
                <p className="truncate text-xs text-muted">@{u.username}{u.leetcodeUsername ? ` · LeetCode ${u.leetcodeUsername}` : ""}</p>
              </Link>
              <FriendButton username={u.username} relation={u.relation} compact />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function FriendMenu({ id, label }: { id: string; label: string }) {
  const [open, setOpen] = useState(false);
  const action = useFriendAction();
  return (
    <div className="relative">
      <button className="btn-ghost h-8 px-2" onClick={() => setOpen((o) => !o)} aria-label={`Options for ${label}`} aria-haspopup="menu"><MoreHorizontal className="size-4" /></button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div role="menu" className="card absolute right-0 z-20 mt-1 w-44 p-1.5">
            <button role="menuitem" className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-hard hover:bg-hard-soft"
              onClick={() => { if (confirm(`Remove ${label} from your friends?`)) action.mutate({ kind: "remove", id }); setOpen(false); }}>
              <UserMinus className="size-4" /> Remove friend
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export function FriendsPage() {
  const { data, isLoading } = useFriends();
  const activity = useActivity();
  const action = useFriendAction();
  const [showAll, setShowAll] = useState(false);

  return (
    <>
      <div className="mb-7">
        <h1 className="text-[28px] font-bold tracking-tight">Friends</h1>
        <p className="mt-1 text-ink-2">Practice together: see what your friends are solving and keep each other consistent.</p>
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="min-w-0 space-y-6 lg:col-span-7">
          <UserSearch />

          {Boolean(data?.incoming.length) && (
            <section className="card p-5">
              <h2 className="font-semibold">Friend requests <span className="ml-1 rounded-full bg-primary-container px-2 py-0.5 text-xs text-primary">{data!.incoming.length}</span></h2>
              <ul className="mt-3 divide-y divide-line">
                {data!.incoming.map((r) => (
                  <li key={r.requestId} className="flex items-center gap-3 py-3">
                    <Avatar name={name(r.user)} src={r.user.avatarUrl} size={36} />
                    <Link to={`/u/${r.user.username}`} className="min-w-0 flex-1"><p className="truncate font-medium">{name(r.user)}</p><p className="text-xs text-muted">@{r.user.username} · {timeAgo(r.sentAt)}</p></Link>
                    <button className="btn-primary h-8 px-3 text-xs" onClick={() => action.mutate({ kind: "accept", requestId: r.requestId })} disabled={action.isPending}><Check className="size-3.5" /> Accept</button>
                    <button className="btn-secondary h-8 px-3 text-xs" onClick={() => action.mutate({ kind: "decline", requestId: r.requestId })} disabled={action.isPending}><X className="size-3.5" /> Decline</button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="card">
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <h2 className="font-semibold">Your friends</h2>
              <Link to="/leaderboard" className="text-[13px] font-medium text-primary hover:underline">Leaderboard</Link>
            </div>
            {isLoading ? (
              <div className="space-y-3 p-5">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-14" />)}</div>
            ) : !data?.friends.length ? (
              <EmptyState icon={<Users className="size-5" />} title="No friends yet" body="Search for a friend above, or share your username so they can add you." />
            ) : (
              <ul className="stagger divide-y divide-line">
                {data.friends.map((f) => (
                  <li key={f.id} className="flex items-center gap-3 px-5 py-3.5">
                    <Avatar name={name(f)} src={f.avatarUrl} size={40} />
                    <Link to={`/u/${f.username}`} className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{name(f)}</p>
                      <p className="truncate text-xs text-muted">@{f.username}</p>
                    </Link>
                    <div className="hidden gap-6 text-center sm:flex">
                      <div><p className="font-display font-bold">{f.summary.totalSolved}</p><p className="text-[11px] text-muted">solved</p></div>
                      <div><p className="font-display font-bold">{f.summary.thisWeek}</p><p className="text-[11px] text-muted">this week</p></div>
                      <div><p className="flex items-center justify-center gap-1 font-display font-bold"><Flame className={f.summary.currentStreak ? "size-4 text-medium" : "size-4 text-line-strong"} />{f.summary.currentStreak}</p><p className="text-[11px] text-muted">streak</p></div>
                    </div>
                    <Link to={`/challenges?with=${encodeURIComponent(f.username)}`} className="btn-secondary h-8 px-2.5 text-xs" aria-label={`Challenge ${name(f)}`}><Swords className="size-3.5" /><span className="hidden sm:inline">Challenge</span></Link>
                    <FriendMenu id={f.friendshipId} label={name(f)} />
                  </li>
                ))}
              </ul>
            )}
            {Boolean(data?.outgoing.length) && (
              <div className="border-t border-line px-5 py-3 text-[13px] text-ink-2">
                Waiting on: {data!.outgoing.map((o, i) => (
                  <span key={o.requestId}>{i > 0 && ", "}<Link to={`/u/${o.user.username}`} className="font-medium text-ink hover:underline">@{o.user.username}</Link> <button className="text-xs text-muted hover:text-hard" onClick={() => action.mutate({ kind: "remove", id: o.requestId })}>(cancel)</button></span>
                ))}
              </div>
            )}
          </section>
        </div>

        <section className="card min-w-0 self-start lg:col-span-5">
          <div className="flex items-center gap-2 border-b border-line px-5 py-4"><Activity className="size-4 text-primary" /><h2 className="font-semibold">Friend activity</h2><span className="ml-auto text-xs text-muted">last 14 days</span></div>
          {activity.isLoading ? (
            <div className="space-y-3 p-5">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-10" />)}</div>
          ) : !activity.data?.length ? (
            <p className="px-5 py-8 text-center text-[13px] text-ink-2">When your friends solve problems, they'll show up here.</p>
          ) : (
            <ul className="stagger divide-y divide-line">
              {(showAll ? activity.data : activity.data.slice(0, 12)).map((a) => (
                <li key={a.id} className="flex items-start gap-3 px-5 py-3">
                  <Avatar name={name(a.user)} src={a.user.avatarUrl} size={30} />
                  <div className="min-w-0 flex-1 text-[13px]">
                    <p><Link to={`/u/${a.user.username}`} className="font-semibold hover:underline">{name(a.user)}</Link> solved{" "}
                      {a.url ? <a href={a.url} target="_blank" rel="noreferrer" className="font-medium text-ink hover:text-primary">{problemLabel(a)}</a> : <span className="font-medium">{problemLabel(a)}</span>}</p>
                    <p className="mt-0.5 flex items-center gap-2 text-xs text-muted">{timeAgo(a.solvedAt)}{a.youSolved && <span className="text-easy">· you solved this too</span>}</p>
                  </div>
                  <DifficultyBadge value={a.difficulty} />
                </li>
              ))}
              {!showAll && activity.data.length > 12 && (
                <li className="px-5 py-3 text-center"><button className="text-[13px] font-medium text-primary hover:underline" onClick={() => setShowAll(true)}>Show {activity.data.length - 12} more</button></li>
              )}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

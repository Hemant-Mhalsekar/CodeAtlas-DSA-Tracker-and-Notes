import { CalendarDays, ExternalLink, Flame, Lock, ShieldCheck, Trophy, UserX } from "lucide-react";
import { Link, useParams } from "react-router";
import { AxiosError } from "axios";
import { DifficultyDonut, HeatLegend, Heatmap } from "../components/charts";
import { FriendButton } from "../components/FriendButton";
import { Avatar, DifficultyBadge, EmptyState, Skeleton } from "../components/ui";
import { useMe, useProfile } from "../hooks/queries";
import { errorMessage } from "../lib/api";
import { CountUp } from "../components/Motion";
import { EarnedBadges, MyAchievements } from "../components/Achievements";
import { formatDate, problemLabel, timeAgo } from "../lib/format";

export function ProfilePage() {
  const { username = "" } = useParams();
  const { data: me } = useMe();
  const { data, isLoading, error } = useProfile(username);

  if (isLoading) return <div className="space-y-6"><Skeleton className="h-40" /><Skeleton className="h-64" /></div>;
  if (error || !data) {
    const status = error instanceof AxiosError ? error.response?.status : 0;
    return (
      <div className="card">
        <EmptyState icon={status === 403 ? <Lock className="size-5" /> : <UserX className="size-5" />} title={status === 403 ? "Private profile" : "User not found"} body={errorMessage(error, "This profile isn't available.")}
          action={me ? <Link to="/friends" className="btn-primary">Find friends</Link> : <Link to="/signup" className="btn-primary">Join CodeAtlas</Link>} />
      </div>
    );
  }
  const { user, summary: s } = data;
  const name = user.displayName || user.username;
  const stats = [
    { label: "Solved", value: <CountUp value={s.totalSolved} />, icon: <Trophy className="size-4 text-primary" /> },
    { label: "This week", value: <CountUp value={s.thisWeek} />, icon: <CalendarDays className="size-4 text-primary" /> },
    { label: "Current streak", value: `${s.currentStreak}d`, icon: <Flame className="size-4 text-medium" /> },
    { label: "Longest streak", value: `${s.longestStreak}d`, icon: <Flame className="size-4 text-hard" /> },
  ];

  return (
    <div className="space-y-6">
      <section className="card flex flex-wrap items-center gap-5 p-6">
        <Avatar name={name} src={user.avatarUrl} size={72} />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-2xl font-bold tracking-tight">{name}</h1>
          <p className="text-ink-2">@{user.username} · joined {formatDate(user.createdAt)}</p>
          {user.leetcodeUsername && (
            <a href={`https://leetcode.com/u/${user.leetcodeUsername}/`} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1.5 text-[13px] font-medium text-primary hover:underline">
              <ShieldCheck className="size-4 text-easy" /> LeetCode: {user.leetcodeUsername} <ExternalLink className="size-3.5" />
            </a>
          )}
        </div>
        {me ? <FriendButton username={user.username} relation={data.relation} /> : <Link to="/signup" className="btn-primary">Track your own progress</Link>}
        {data.relation.status === "self" && <Link to="/settings" className="btn-secondary">Edit profile</Link>}
      </section>

      <div className="stagger grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map((x) => (
          <div key={x.label} className="card p-5">
            <p className="flex items-center gap-2 text-ink-2">{x.icon}{x.label}</p>
            <p className="mt-2 font-display text-3xl font-bold">{x.value}</p>
          </div>
        ))}
      </div>

      <section className="card p-6">
        <div className="flex items-center justify-between"><h2 className="text-lg font-semibold">Activity</h2><span className="text-xs text-ink-2">{s.activeDays} active days in the last year</span></div>
        <div className="mt-5"><Heatmap days={data.heatmap} /></div>
        <div className="mt-3 flex justify-end"><HeatLegend /></div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="card min-w-0 p-6 lg:col-span-5">
          <h2 className="text-lg font-semibold">Difficulty</h2>
          <div className="mt-6"><DifficultyDonut totals={{ total: s.totalSolved, easy: s.easy, medium: s.medium, hard: s.hard }} /></div>
        </section>
        <section className="card min-w-0 p-6 lg:col-span-7">
          <h2 className="text-lg font-semibold">Top topics</h2>
          {data.topTags.length ? (
            <ul className="mt-4 flex flex-wrap gap-2">
              {data.topTags.map((t) => <li key={t.tag} className="rounded-full bg-primary-container px-3 py-1 text-[13px] text-on-primary-container">{t.tag} <span className="font-semibold">{t.count}</span></li>)}
            </ul>
          ) : <p className="mt-3 text-[13px] text-ink-2">No topics yet.</p>}
          {data.recent && data.recent.length > 0 && (
            <>
              <h3 className="mt-6 text-sm font-semibold">Recently solved</h3>
              <ul className="mt-2 divide-y divide-line">
                {data.recent.map((r, i) => (
                  <li key={i} className="flex items-center gap-3 py-2.5"><span className="min-w-0 flex-1 truncate text-[13px] font-medium">{problemLabel(r)}</span><span className="text-xs text-muted">{timeAgo(r.solvedAt)}</span><DifficultyBadge value={r.difficulty} /></li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>

      {data.relation.status === "self" ? <MyAchievements /> : <EarnedBadges list={data.achievements ?? []} />}

      {data.sharedNotes.length > 0 && (
        <section className="card p-6">
          <h2 className="text-lg font-semibold">Shared notes</h2>
          <ul className="mt-3 grid grid-cols-1 gap-x-8 sm:grid-cols-2">
            {data.sharedNotes.map((n) => (
              <li key={n.token} className="border-b border-line last:border-0 sm:[&:nth-last-child(2):nth-child(odd)]:border-0">
                <Link to={`/n/${n.token}`} className="flex items-center gap-3 py-2.5 hover:text-primary">
                  <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{problemLabel(n)}</span>
                  {n.mode === "FRIENDS" && <span className="text-[11px] text-muted">friends</span>}
                  <DifficultyBadge value={n.difficulty} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

import { clsx } from "clsx";
import { Flame, ShieldAlert, Trophy, Users } from "lucide-react";
import { Link, useSearchParams } from "react-router";
import { Avatar, EmptyState, Skeleton } from "../components/ui";
import { useLeaderboard } from "../hooks/queries";
import type { LeaderboardRow } from "../lib/api";

const MEDAL = ["bg-[#f5c542] text-[#5a4300]", "bg-[#cfd3da] text-[#3a3f47]", "bg-[#e3a36b] text-[#5a2e0b]"];

function Row({ r, metric }: { r: LeaderboardRow; metric: string }) {
  const name = r.user.displayName || r.user.username;
  return (
    <tr className={clsx(r.isMe ? "bg-primary-container/50" : "hover:bg-canvas/60")}>
      <td className="w-16 px-5 py-3">
        <span className={clsx("grid size-8 place-items-center rounded-full text-[13px] font-bold", r.rank <= 3 && r.solved > 0 ? MEDAL[r.rank - 1] : "text-ink-2")}>{r.rank}</span>
      </td>
      <td className="px-3 py-3">
        <Link to={`/u/${r.user.username}`} className="flex items-center gap-3">
          <Avatar name={name} src={r.user.avatarUrl} size={34} />
          <span className="min-w-0"><span className="block truncate font-semibold">{name}{r.isMe && <span className="ml-2 rounded-full bg-primary px-2 py-0.5 text-[10px] font-semibold text-white">You</span>}</span><span className="block truncate text-xs text-muted">@{r.user.username}</span></span>
        </Link>
      </td>
      <td className="px-3 py-3 text-right"><span className="font-display text-base font-bold">{r.solved}</span> <span className="text-xs text-muted">{metric}</span></td>
      <td className="px-5 py-3 text-right"><span className="inline-flex items-center gap-1 font-medium"><Flame className={clsx("size-4", r.streak ? "text-medium" : "text-line-strong")} />{r.streak}</span></td>
    </tr>
  );
}

export function LeaderboardPage() {
  const [params, setParams] = useSearchParams();
  const scope = params.get("scope") === "global" ? "global" : "friends";
  const period = params.get("period") === "all" ? "all" : "week";
  const { data, isLoading } = useLeaderboard(scope, period);
  const set = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    next.set(k, v);
    setParams(next, { replace: true });
  };
  const tab = (active: boolean) => clsx("h-9 rounded-lg px-4 text-[13px] font-medium", active ? "bg-surface text-ink shadow-sm" : "text-ink-2 hover:text-ink");
  const metric = period === "week" ? "this week" : "solved";

  return (
    <>
      <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-[28px] font-bold tracking-tight"><Trophy className="size-7 text-medium" /> Leaderboard</h1>
          <p className="mt-1 text-ink-2">{period === "week" ? "Problems solved this week (Monday to Sunday). Resets every Monday." : "Total problems solved."} Ties are broken by current streak.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="flex rounded-xl bg-line/60 p-1" role="tablist" aria-label="Who">
            <button role="tab" aria-selected={scope === "friends"} className={tab(scope === "friends")} onClick={() => set("scope", "friends")}>Friends</button>
            <button role="tab" aria-selected={scope === "global"} className={tab(scope === "global")} onClick={() => set("scope", "global")}>Global</button>
          </div>
          <div className="flex rounded-xl bg-line/60 p-1" role="tablist" aria-label="When">
            <button role="tab" aria-selected={period === "week"} className={tab(period === "week")} onClick={() => set("period", "week")}>This week</button>
            <button role="tab" aria-selected={period === "all"} className={tab(period === "all")} onClick={() => set("period", "all")}>All time</button>
          </div>
        </div>
      </div>

      {data && !data.eligible && (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface px-5 py-3.5">
          <ShieldAlert className="size-5 text-medium" />
          <p className="flex-1 text-ink-2">You're not on the global board yet: it shows verified LeetCode accounts with a public profile.</p>
          <Link to="/settings" className="text-[13px] font-medium text-primary hover:underline">Check settings</Link>
        </div>
      )}

      <section className="card overflow-hidden">
        {isLoading ? (
          <div className="space-y-3 p-5">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-12" />)}</div>
        ) : !data?.rows.length || (scope === "friends" && data.rows.length === 1) ? (
          <EmptyState icon={<Users className="size-5" />} title={scope === "friends" ? "Add friends to compete" : "No one here yet"}
            body={scope === "friends" ? "Your friends leaderboard fills up once you add some friends." : "Verified accounts appear here."}
            action={scope === "friends" ? <Link to="/friends" className="btn-primary">Find friends</Link> : undefined} />
        ) : (
          <table className="w-full text-left">
            <thead className="border-b border-line text-xs text-ink-2">
              <tr><th className="px-5 py-3 font-medium">Rank</th><th className="px-3 py-3 font-medium">Coder</th><th className="px-3 py-3 text-right font-medium">{period === "week" ? "This week" : "Solved"}</th><th className="px-5 py-3 text-right font-medium">Streak</th></tr>
            </thead>
            <tbody className="stagger divide-y divide-line">
              {data.rows.map((r) => <Row key={r.user.id} r={r} metric="" />)}
              {data.me && (
                <>
                  <tr><td colSpan={4} className="px-5 py-1 text-center text-xs text-muted">⋯</td></tr>
                  <Row r={data.me} metric={metric} />
                </>
              )}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}

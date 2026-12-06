/** Today's reminders for one user, shared by the in-app bell and the email/push digest. */
import { and, eq, gte, isNotNull, lte, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import { friendships, userProblems, type User } from "../db/schema.js";
import { loadChallenges } from "./challenges.js";
import { getGoals, getPlan } from "./planning.js";
import { getSummaries } from "./summaries.js";

export interface Reminder { id: string; kind: string; title: string; body: string; href: string; tone: "info" | "warning" | "success" }

/** @param today the user's local date; @param hour their local hour; @param todayStart their local midnight */
export async function buildReminders(user: User, today: string, hour: number, todayStart: Date, now = new Date()): Promise<Reminder[]> {
  const out: Reminder[] = [];
  const [[{ due }], plan, [{ solvedToday }], summary, monthGoals, [{ requests }], challengeList] = await Promise.all([
    db.select({ due: sql<number>`count(*)::int` }).from(userProblems).where(and(eq(userProblems.userId, user.id), isNotNull(userProblems.nextReviewAt), lte(userProblems.nextReviewAt, now))),
    getPlan(user.id, today, today),
    db.select({ solvedToday: sql<number>`count(*)::int` }).from(userProblems).where(and(eq(userProblems.userId, user.id), gte(userProblems.solvedAt, todayStart))),
    getSummaries([user.id], now).then((m) => m.get(user.id)!),
    getGoals(user.id, today.slice(0, 7), today),
    db.select({ requests: sql<number>`count(*)::int` }).from(friendships).where(and(eq(friendships.receiverId, user.id), eq(friendships.status, "PENDING"))),
    loadChallenges(user.id, undefined, now),
  ]);

  if (due > 0) out.push({ id: `revision-${today}`, kind: "revision", title: `${due} problem${due > 1 ? "s" : ""} due for revision`, body: "Recall them before they fade.", href: "/revision/session", tone: "info" });
  const left = plan.filter((p) => !p.done && !p.autoDone);
  if (left.length) out.push({ id: `plan-${today}-${left.length}`, kind: "plan", title: `${left.length} planned task${left.length > 1 ? "s" : ""} left today`, body: left.slice(0, 2).map((p) => p.title).join(", ") + (left.length > 2 ? "…" : ""), href: "/planner", tone: "info" });
  if (summary.currentStreak > 0 && solvedToday === 0 && hour >= 18) out.push({ id: `streak-${today}`, kind: "streak", title: `Your ${summary.currentStreak}-day streak ends tonight`, body: "Solve one problem to keep it going.", href: "/discover", tone: "warning" });
  for (const g of monthGoals.filter((g) => g.status === "behind")) out.push({ id: `goal-${g.id}-${today}`, kind: "goal", title: `Behind on your goal: ${g.label}`, body: `${g.current}/${g.target} so far. About ${g.perDayNeeded} a day gets you there.`, href: "/planner", tone: "warning" });
  if (user.interviewDate) {
    const daysLeft = Math.round((Date.parse(user.interviewDate) - Date.parse(today)) / 864e5);
    if (daysLeft >= 0 && daysLeft <= 14) out.push({ id: `interview-${today}`, kind: "interview", title: daysLeft === 0 ? `${user.interviewTitle} is today. Good luck!` : `${user.interviewTitle} in ${daysLeft} day${daysLeft > 1 ? "s" : ""}`, body: "Check your plan for the days left.", href: "/planner", tone: daysLeft <= 3 ? "warning" : "info" });
  }
  const invites = challengeList.filter((c) => c.myStatus === "INVITED" && c.status !== "finished");
  if (invites.length) out.push({ id: `challenge-invites-${invites.map((c) => c.id).join(".")}`, kind: "challenge", title: invites.length === 1 ? `${invites[0].creator?.displayName ?? invites[0].creator?.username ?? "A friend"} challenged you` : `${invites.length} challenge invites`, body: invites.length === 1 ? invites[0].title : "Accept to start competing.", href: "/challenges", tone: "success" });
  for (const c of challengeList.filter((c) => c.myStatus === "JOINED" && c.status === "active" && c.endsAt.getTime() - now.getTime() < 864e5)) {
    const mine = c.members.find((m) => m.me);
    if (mine && !mine.completedAt) out.push({ id: `challenge-ending-${c.id}`, kind: "challenge", title: `"${c.title}" ends within a day`, body: `You're at ${mine.count}/${c.target}, ranked #${mine.rank} of ${c.members.length}.`, href: "/challenges", tone: "warning" });
  }
  if (requests > 0) out.push({ id: `friends-${requests}`, kind: "friends", title: `${requests} friend request${requests > 1 ? "s" : ""}`, body: "Someone wants to practice with you.", href: "/friends", tone: "success" });
  return out;
}

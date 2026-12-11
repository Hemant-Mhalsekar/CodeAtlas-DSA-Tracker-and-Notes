// The app's sections, used by the sidebar and the command palette.
import {
  Award, BookOpen, Building2, CalendarDays, Compass, FileBarChart, History, Layers, LayoutDashboard, ListChecks, Map, Medal, Mic, Route, Swords, Timer, Trophy, Users,
  type LucideIcon,
} from "lucide-react";

export interface NavItem { to: string; label: string; icon: LucideIcon; soon?: boolean; badge?: "revision" | "friends" | "challenges" }
export const NAV: { group: string; items: NavItem[] }[] = [
  { group: "Overview", items: [
    { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { to: "/problems", label: "Problems", icon: ListChecks },
    { to: "/notes", label: "Notes", icon: BookOpen },
    { to: "/revision", label: "Revision", icon: History, badge: "revision" },
  ] },
  { group: "Learn", items: [
    { to: "/skill-map", label: "Skill Map", icon: Map },
    { to: "/tracks", label: "Topic Tracks", icon: Route },
    { to: "/sheets", label: "Problem Sheets", icon: Layers },
    { to: "/discover", label: "Discover", icon: Compass },
    { to: "/companies", label: "Companies", icon: Building2 },
  ] },
  { group: "Productivity", items: [
    { to: "/planner", label: "Planner", icon: CalendarDays },
    { to: "/focus", label: "Focus Timer", icon: Timer },
    { to: "/mock", label: "Mock Interview", icon: Mic },
    { to: "/report", label: "Weekly Report", icon: FileBarChart },
  ] },
  { group: "Community", items: [
    { to: "/friends", label: "Friends", icon: Users, badge: "friends" },
    { to: "/challenges", label: "Challenges", icon: Swords, badge: "challenges" },
    { to: "/leaderboard", label: "Leaderboard", icon: Trophy },
    { to: "/achievements", label: "Achievements", icon: Award },
    { to: "/contests", label: "Contests", icon: Medal },
  ] },
];

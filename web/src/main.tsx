import { lazy, StrictMode, Suspense, type ComponentType, type JSX } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createBrowserRouter, Link, RouterProvider } from "react-router";
import "./index.css";
import { AppLayout } from "./components/Layout";
import { Spinner } from "./components/ui";
import { FocusProvider } from "./components/FocusTimer";
import { LandingPage } from "./pages/Landing";
import { LoginPage, SignupPage } from "./pages/Auth";
import { registerServiceWorker } from "./lib/pwa";

// Every other page is its own chunk, loaded when you first open it (the landing and login pages,
// which people see first, stay in the main bundle).
const page = <K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K) =>
  lazy(() => load().then((m) => ({ default: m[name] })));
const DashboardPage = page(() => import("./pages/Dashboard"), "DashboardPage");
const ProblemsPage = page(() => import("./pages/Problems"), "ProblemsPage");
const ProblemDetailPage = page(() => import("./pages/ProblemDetail"), "ProblemDetailPage");
const NotesPage = page(() => import("./pages/Notes"), "NotesPage");
const RevisionPage = page(() => import("./pages/Revision"), "RevisionPage");
const RevisionSessionPage = page(() => import("./pages/RevisionSession"), "RevisionSessionPage");
const FriendsPage = page(() => import("./pages/Friends"), "FriendsPage");
const LeaderboardPage = page(() => import("./pages/Leaderboard"), "LeaderboardPage");
const ProfilePage = page(() => import("./pages/Profile"), "ProfilePage");
const SkillMapPage = page(() => import("./pages/SkillMap"), "SkillMapPage");
const SheetsPage = page(() => import("./pages/Sheets"), "SheetsPage");
const SheetDetailPage = page(() => import("./pages/Sheets"), "SheetDetailPage");
const DiscoverPage = page(() => import("./pages/Discover"), "DiscoverPage");
const CompaniesPage = page(() => import("./pages/Companies"), "CompaniesPage");
const CompanyPage = page(() => import("./pages/Companies"), "CompanyPage");
const PlannerPage = page(() => import("./pages/Planner"), "PlannerPage");
const FocusPage = page(() => import("./pages/Focus"), "FocusPage");
const ChallengesPage = page(() => import("./pages/Challenges"), "ChallengesPage");
const MockPage = page(() => import("./pages/Mock"), "MockPage");
const MockResultPage = page(() => import("./pages/Mock"), "MockResultPage");
const ReportPage = page(() => import("./pages/Report"), "ReportPage");
const ContestsPage = page(() => import("./pages/Contests"), "ContestsPage");
const AchievementsPage = page(() => import("./pages/Achievements"), "AchievementsPage");
const ConnectPage = page(() => import("./pages/Connect"), "ConnectPage");
const SettingsPage = page(() => import("./pages/Settings"), "SettingsPage");
const SharedNotePage = page(() => import("./pages/SharedNote"), "SharedNotePage");
const PrivacyPage = page(() => import("./pages/Privacy"), "PrivacyPage");
// The phone app (/app): its own small shell and tabs.
const MobileLayout = page(() => import("./mobile/MobileLayout"), "MobileLayout");
const MobileToday = page(() => import("./mobile/Today"), "MobileToday");
const MobileRevise = page(() => import("./mobile/Revise"), "MobileRevise");
const MobileReviseSession = page(() => import("./mobile/ReviseSession"), "MobileReviseSession");
const MobileNotes = page(() => import("./mobile/Notes"), "MobileNotes");
const MobileNote = page(() => import("./mobile/Notes"), "MobileNote");
const MobileProgress = page(() => import("./mobile/Progress"), "MobileProgress");

/** Wraps a lazy page for routes outside the app shell (the shell has its own Suspense). */
const standalone = (el: JSX.Element) => <Suspense fallback={<div className="grid min-h-screen place-items-center text-primary"><Spinner className="size-6" /></div>}>{el}</Suspense>;

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } },
});

function NotFound() {
  return (
    <div className="grid min-h-[60vh] place-items-center text-center">
      <div>
        <p className="font-display text-5xl font-bold text-brand-soft">404</p>
        <p className="mt-2 text-ink-2">This page doesn't exist.</p>
        <Link to="/dashboard" className="btn-primary mt-5">Back to dashboard</Link>
      </div>
    </div>
  );
}

const router = createBrowserRouter([
  { path: "/", element: <LandingPage /> },
  { path: "/privacy", element: standalone(<PrivacyPage />) },
  { path: "/login", element: <LoginPage /> },
  { path: "/signup", element: <SignupPage /> },
  { path: "/revision/session", element: standalone(<RevisionSessionPage />) },
  {
    path: "/app",
    element: standalone(<MobileLayout />),
    children: [
      { index: true, element: <MobileToday /> },
      { path: "revise", element: <MobileRevise /> },
      { path: "revise/:deck", element: <MobileReviseSession /> },
      { path: "notes", element: <MobileNotes /> },
      { path: "notes/:id", element: <MobileNote /> },
      { path: "progress", element: <MobileProgress /> },
      { path: "*", element: <MobileToday /> },
    ],
  },
  // Public profiles open without logging in (shared links), inside the app shell when logged in.
  { element: <AppLayout allowGuest />, children: [{ path: "/u/:username", element: <ProfilePage /> }, { path: "/n/:token", element: <SharedNotePage /> }] },
  {
    element: <AppLayout />,
    children: [
      { path: "/dashboard", element: <DashboardPage /> },
      { path: "/problems", element: <ProblemsPage /> },
      { path: "/problems/:id", element: <ProblemDetailPage /> },
      { path: "/notes", element: <NotesPage /> },
      { path: "/revision", element: <RevisionPage /> },
      { path: "/friends", element: <FriendsPage /> },
      { path: "/skill-map", element: <SkillMapPage /> },
      { path: "/sheets", element: <SheetsPage /> },
      { path: "/sheets/:id", element: <SheetDetailPage /> },
      { path: "/discover", element: <DiscoverPage /> },
      { path: "/companies", element: <CompaniesPage /> },
      { path: "/companies/:id", element: <CompanyPage /> },
      { path: "/planner", element: <PlannerPage /> },
      { path: "/focus", element: <FocusPage /> },
      { path: "/challenges", element: <ChallengesPage /> },
      { path: "/mock", element: <MockPage /> },
      { path: "/mock/:id", element: <MockResultPage /> },
      { path: "/report", element: <ReportPage /> },
      { path: "/contests", element: <ContestsPage /> },
      { path: "/leaderboard", element: <LeaderboardPage /> },
      { path: "/achievements", element: <AchievementsPage /> },
      { path: "/connect", element: <ConnectPage /> },
      { path: "/settings", element: <SettingsPage /> },
      { path: "*", element: <NotFound /> },
    ],
  },
]);

registerServiceWorker();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <FocusProvider>
        <RouterProvider router={router} />
      </FocusProvider>
    </QueryClientProvider>
  </StrictMode>,
);

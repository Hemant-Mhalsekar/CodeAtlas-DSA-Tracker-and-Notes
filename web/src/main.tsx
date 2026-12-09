import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createBrowserRouter, Link, RouterProvider } from "react-router";
import "./index.css";
import { AppLayout } from "./components/Layout";
import { LoginPage, SignupPage } from "./pages/Auth";
import { ConnectPage } from "./pages/Connect";
import { ProblemsPage } from "./pages/Problems";
import { SettingsPage } from "./pages/Settings";
import { NotesPage } from "./pages/Notes";
import { RevisionPage } from "./pages/Revision";
import { RevisionSessionPage } from "./pages/RevisionSession";
import { ProblemDetailPage } from "./pages/ProblemDetail";
import { FriendsPage } from "./pages/Friends";
import { LeaderboardPage } from "./pages/Leaderboard";
import { ProfilePage } from "./pages/Profile";
import { SkillMapPage } from "./pages/SkillMap";
import { SheetDetailPage, SheetsPage } from "./pages/Sheets";
import { DiscoverPage } from "./pages/Discover";
import { Spinner } from "./components/ui";
import { FocusProvider } from "./components/FocusTimer";
import { PlannerPage } from "./pages/Planner";
import { FocusPage } from "./pages/Focus";
import { ReportPage } from "./pages/Report";
import { ChallengesPage } from "./pages/Challenges";
import { SharedNotePage } from "./pages/SharedNote";
import { LandingPage } from "./pages/Landing";
import { PrivacyPage } from "./pages/Privacy";
import { CompaniesPage, CompanyPage } from "./pages/Companies";
import { AchievementsPage } from "./pages/Achievements";

// Charts are heavy; load the dashboard bundle separately.
const ContestsPage = lazy(() => import("./pages/Contests").then((m) => ({ default: m.ContestsPage })));
const MockPage = lazy(() => import("./pages/Mock").then((m) => ({ default: m.MockPage })));
const MockResultPage = lazy(() => import("./pages/Mock").then((m) => ({ default: m.MockResultPage })));
const DashboardPage = lazy(() => import("./pages/Dashboard").then((m) => ({ default: m.DashboardPage })));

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
  { path: "/privacy", element: <PrivacyPage /> },
  { path: "/login", element: <LoginPage /> },
  { path: "/signup", element: <SignupPage /> },
  { path: "/revision/session", element: <RevisionSessionPage /> },
  // Public profiles open without logging in (shared links), inside the app shell when logged in.
  { element: <AppLayout allowGuest />, children: [{ path: "/u/:username", element: <ProfilePage /> }, { path: "/n/:token", element: <SharedNotePage /> }] },
  {
    element: <AppLayout />,
    children: [
      { path: "/dashboard", element: <Suspense fallback={<div className="grid min-h-[50vh] place-items-center text-primary"><Spinner className="size-6" /></div>}><DashboardPage /></Suspense> },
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
      { path: "/mock", element: <Suspense fallback={<div className="grid min-h-[50vh] place-items-center text-primary"><Spinner className="size-6" /></div>}><MockPage /></Suspense> },
      { path: "/mock/:id", element: <Suspense fallback={<div className="grid min-h-[50vh] place-items-center text-primary"><Spinner className="size-6" /></div>}><MockResultPage /></Suspense> },
      { path: "/report", element: <ReportPage /> },
      { path: "/contests", element: <Suspense fallback={<div className="grid min-h-[50vh] place-items-center text-primary"><Spinner className="size-6" /></div>}><ContestsPage /></Suspense> },
      { path: "/leaderboard", element: <LeaderboardPage /> },
      { path: "/achievements", element: <AchievementsPage /> },
      { path: "/connect", element: <ConnectPage /> },
      { path: "/settings", element: <SettingsPage /> },
      { path: "*", element: <NotFound /> },
    ],
  },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <FocusProvider>
        <RouterProvider router={router} />
      </FocusProvider>
    </QueryClientProvider>
  </StrictMode>,
);

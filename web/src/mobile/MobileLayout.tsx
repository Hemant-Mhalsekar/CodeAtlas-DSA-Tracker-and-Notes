// The phone app (installable PWA): four tabs for planning, revising, reading notes and progress.
// Same account, API and data as the website; no code editing here.
import { clsx } from "clsx";
import { BookOpen, CalendarCheck, Layers, TrendingUp, WifiOff } from "lucide-react";
import { Suspense, useEffect, useState } from "react";
import { Navigate, NavLink, Outlet, useLocation } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useMe } from "../hooks/queries";
import { flushPendingReviews, pendingCount } from "../lib/offline";
import { Spinner } from "../components/ui";
import { AchievementCelebration } from "../components/Achievements";

const TABS = [
  { to: "/app", label: "Today", icon: CalendarCheck, end: true },
  { to: "/app/revise", label: "Revise", icon: Layers },
  { to: "/app/notes", label: "Notes", icon: BookOpen },
  { to: "/app/progress", label: "Progress", icon: TrendingUp },
];

function useOnline() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}

export function MobileLayout() {
  const { data: user, isLoading } = useMe();
  const location = useLocation();
  const online = useOnline();
  const qc = useQueryClient();
  const [pending, setPending] = useState(pendingCount);

  // Send ratings made offline as soon as we're back online.
  useEffect(() => {
    if (!online) return;
    void flushPendingReviews().then((sent) => {
      setPending(pendingCount());
      if (sent) for (const k of ["revision", "dashboard", "achievements", "cards", "decks"]) qc.invalidateQueries({ queryKey: [k] });
    });
  }, [online, qc, location.pathname]);

  if (isLoading) return <div className="grid min-h-dvh place-items-center text-primary"><Spinner className="size-6" /></div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  const inSession = location.pathname.startsWith("/app/revise/");

  return (
    <div className="min-h-dvh bg-canvas pb-[calc(4.5rem+env(safe-area-inset-bottom))] [padding-top:env(safe-area-inset-top)]">
      {(!online || pending > 0) && (
        <div className="sticky top-0 z-30 flex items-center justify-center gap-2 bg-ink px-4 py-1.5 text-[12px] font-medium text-canvas">
          <WifiOff className="size-3.5" />
          {!online ? `Offline. Showing saved data${pending ? `; ${pending} rating${pending === 1 ? "" : "s"} will sync later` : ""}.` : `Syncing ${pending} rating${pending === 1 ? "" : "s"}…`}
        </div>
      )}
      <main key={inSession ? "session" : location.pathname} className="mx-auto w-full max-w-lg animate-page px-4 pt-4">
        <Suspense fallback={<div className="grid min-h-[50vh] place-items-center text-primary"><Spinner className="size-6" /></div>}>
          <Outlet />
        </Suspense>
      </main>
      {!inSession && (
        <nav aria-label="App" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
          <ul className="mx-auto grid max-w-lg grid-cols-4">
            {TABS.map(({ to, label, icon: Icon, end }) => (
              <li key={to}>
                <NavLink to={to} end={end} className={({ isActive }) => clsx("flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-medium transition-colors", isActive ? "text-primary" : "text-muted")}>
                  {({ isActive }) => (
                    <>
                      <span className={clsx("grid h-7 w-12 place-items-center rounded-full transition-colors", isActive && "bg-primary-container")}><Icon className="size-[19px]" /></span>
                      {label}
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <AchievementCelebration />
    </div>
  );
}

/** Page title row used by every tab. */
export function MobileHeader({ title, subtitle, right }: { title: string; subtitle?: string; right?: React.ReactNode }) {
  return (
    <header className="mb-4 flex items-end justify-between gap-3">
      <div className="min-w-0">
        {subtitle && <p className="text-[12px] font-medium uppercase tracking-wider text-muted">{subtitle}</p>}
        <h1 className="truncate text-[26px] font-bold tracking-tight">{title}</h1>
      </div>
      {right}
    </header>
  );
}

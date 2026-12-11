import { mmss, useFocus } from "./FocusTimer";
import { RemindersBell } from "./Reminders";
import { DemoBanner } from "./Demo";
import { ThemeToggle } from "./ThemeToggle";
import { AchievementCelebration } from "./Achievements";
import { clsx } from "clsx";
import { Award, LogOut, Menu, MessageSquarePlus, RefreshCw, Search, Settings, ShieldCheck, Timer, UserRound, X } from "lucide-react";
import { AnnouncementBanner } from "./AnnouncementBanner";
import { useFeedback } from "../pages/Feedback";
import { Suspense, useState } from "react";
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "../lib/api";
import { timeAgo } from "../lib/format";
import { keys, useChallenges, useFriends, useLeetCodeStatus, useMe, useRevisionQueue, useSyncLeetCode } from "../hooks/queries";
import { Avatar, Logo, Spinner } from "./ui";
import { NAV } from "../lib/nav";
import { clearOfflineData } from "../lib/pwa";
import { APK_URL } from "./PhoneAppSettings";
import { CommandPaletteProvider, shortcutLabel, useCommandPalette } from "./CommandPalette";


function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { data: user } = useMe();
  const { data: queue } = useRevisionQueue();
  const { data: friends } = useFriends();
  const { data: challenges } = useChallenges();
  const badges = { revision: queue?.due.length ?? 0, friends: friends?.incoming.length ?? 0, challenges: challenges?.invites.length ?? 0 };
  return (
    <div className="flex h-full flex-col px-4 py-5">
      <Link to="/dashboard" className="px-2" onClick={onNavigate}><Logo /></Link>
      {/* Fades at the bottom edge so it's clear the list scrolls on short screens. */}
      <nav className="mt-5 flex-1 space-y-4 overflow-y-auto pb-2 [mask-image:linear-gradient(to_bottom,black_calc(100%-24px),transparent)]" aria-label="Main">
        {NAV.map((g) => (
          <div key={g.group}>
            <p className="px-3 pb-1 text-[11px] font-medium uppercase tracking-wider text-muted">{g.group}</p>
            <ul className="space-y-0.5">
              {g.items.map((item) => (
                <li key={item.to}>
                  {item.soon ? (
                    <span className="flex cursor-default items-center gap-3 rounded-xl px-3 py-2 text-muted" title="Coming in a later phase">
                      <item.icon className="size-[18px]" />
                      <span className="flex-1">{item.label}</span>
                      <span className="rounded-full bg-canvas px-2 py-0.5 text-[10px] font-medium">Soon</span>
                    </span>
                  ) : (
                    <NavLink
                      to={item.to}
                      onClick={onNavigate}
                      className={({ isActive }) => clsx(
                        "flex items-center gap-3 rounded-xl px-3 py-[7px] font-medium transition-colors",
                        isActive ? "bg-primary-container text-primary" : "text-ink-2 hover:bg-canvas hover:text-ink",
                      )}
                    >
                      <item.icon className="size-[18px]" />
                      <span className="flex-1">{item.label}</span>
                      {item.badge && badges[item.badge] > 0 && (
                        <span className="rounded-full bg-primary-container px-2 py-0.5 text-[11px] font-semibold text-primary" aria-label={item.badge === "revision" ? `${badges.revision} due` : item.badge === "friends" ? `${badges.friends} friend requests` : `${badges.challenges} challenge invites`}>{badges[item.badge]}</span>
                      )}
                    </NavLink>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <div className="border-t border-line pt-3">
        <NavLink to="/settings" onClick={onNavigate} className={({ isActive }) => clsx("flex items-center gap-3 rounded-xl px-3 py-2 font-medium", isActive ? "bg-primary-container text-primary" : "text-ink-2 hover:bg-canvas")}>
          <Settings className="size-[18px]" /> Settings
        </NavLink>
        <FeedbackLink onNavigate={onNavigate} />
        {user?.isAdmin && (
          <NavLink to="/admin" onClick={onNavigate} className={({ isActive }) => clsx("flex items-center gap-3 rounded-xl px-3 py-2 font-medium", isActive ? "bg-primary-container text-primary" : "text-ink-2 hover:bg-canvas")}>
            <ShieldCheck className="size-[18px]" /> Admin
          </NavLink>
        )}
        {user && (
          <div className="mt-3 flex items-center gap-3 rounded-xl bg-canvas px-3 py-2.5">
            <Avatar name={user.displayName || user.username} src={user.avatarUrl} size={34} />
            <div className="min-w-0">
              <p className="truncate font-medium">{user.displayName || user.username}</p>
              <p className="truncate text-xs text-muted">@{user.username}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function FeedbackLink({ onNavigate }: { onNavigate?: () => void }) {
  const { data } = useFeedback();
  const unread = data?.unread ?? 0;
  return (
    <NavLink to="/feedback" onClick={onNavigate} className={({ isActive }) => clsx("flex items-center gap-3 rounded-xl px-3 py-2 font-medium", isActive ? "bg-primary-container text-primary" : "text-ink-2 hover:bg-canvas")}>
      <MessageSquarePlus className="size-[18px]" /> <span className="flex-1">Feedback</span>
      {unread > 0 && <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] font-semibold text-white" aria-label={`${unread} new replies`}>{unread}</span>}
    </NavLink>
  );
}

function SyncButton() {
  const { data: status } = useLeetCodeStatus();
  const sync = useSyncLeetCode();
  if (!status?.username) return null;
  const label = sync.isPending ? "Syncing…" : status.lastSyncedAt ? `Synced ${timeAgo(status.lastSyncedAt)}` : "Not synced yet";
  return (
    <button
      className="btn-secondary h-9 rounded-full px-3 text-xs"
      onClick={() => sync.mutate()}
      disabled={sync.isPending}
      title={sync.error ? errorMessage(sync.error) : status.lastError ?? "Sync LeetCode now"}
    >
      {sync.isPending ? <Spinner className="size-3.5" /> : <RefreshCw className={clsx("size-3.5", (sync.error || status.lastError) && "text-hard")} />}
      <span className="hidden sm:inline">{sync.error ? errorMessage(sync.error) : label}</span>
    </button>
  );
}

function UserMenu() {
  const { data: user } = useMe();
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  const navigate = useNavigate();
  if (!user) return null;
  const logout = async () => {
    await api.post("/auth/logout");
    clearOfflineData();
    qc.setQueryData(keys.me, null);
    qc.clear();
    navigate("/login");
  };
  return (
    <div className="relative">
      <button className="flex items-center gap-2 rounded-full border border-line bg-surface py-1 pl-1 pr-3 hover:bg-canvas" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}>
        <Avatar name={user.displayName || user.username} src={user.avatarUrl} size={28} />
        <span className="hidden text-[13px] font-medium sm:inline">{user.displayName || user.username}</span>
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div role="menu" className="card absolute right-0 z-20 mt-2 w-52 origin-top-right animate-scale-in p-1.5">
            <Link role="menuitem" to={`/u/${user.username}`} onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2 hover:bg-canvas"><UserRound className="size-4" /> Your profile</Link>
            <Link role="menuitem" to="/achievements" onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2 hover:bg-canvas"><Award className="size-4" /> Achievements</Link>
            <Link role="menuitem" to="/settings" onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-lg px-3 py-2 hover:bg-canvas"><Settings className="size-4" /> Settings</Link>
            <button role="menuitem" onClick={logout} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-hard hover:bg-hard-soft"><LogOut className="size-4" /> Log out</button>
          </div>
        </>
      )}
    </div>
  );
}

/** Looks like a search box; opens the command palette (which also searches problems and notes). */
function SearchBox() {
  const palette = useCommandPalette();
  return (
    <button onClick={palette.open} className="relative flex h-10 w-full max-w-md items-center gap-2.5 rounded-full bg-canvas pl-3.5 pr-2 text-left text-sm text-muted transition-colors hover:text-ink-2" aria-label="Search problems, notes and pages" aria-keyshortcuts={shortcutLabel.includes("⌘") ? "Meta+K" : "Control+K"}>
      <Search className="size-4 shrink-0" />
      <span className="min-w-0 flex-1 truncate">Search or jump to…</span>
      <kbd className="hidden rounded-md border border-line bg-surface px-1.5 py-0.5 font-sans text-[11px] text-muted sm:inline">{shortcutLabel}</kbd>
    </button>
  );
}

/** Shows the running Pomodoro in the top bar on every page except the timer itself. */
function MiniTimer() {
  const f = useFocus();
  const { pathname } = useLocation();
  if (!f.active || pathname === "/focus") return null;
  return (
    <Link to="/focus" className={clsx("flex h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] font-semibold tabular-nums", f.mode === "focus" ? "border-primary/30 bg-primary-container text-primary" : "border-easy/30 bg-easy/10 text-easy")} aria-label="Open focus timer">
      <Timer className="size-4" />{mmss(f.remainingMs)}{!f.running && <span className="text-xs font-normal">paused</span>}
    </Link>
  );
}

/** On a phone browser, offers the Android app. */
function PhoneAppBanner() {
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem("ca-hide-android-banner") === "1";
    } catch {
      return false;
    }
  });
  if (hidden) return null;
  return (
    <div className="flex items-center gap-3 border-b border-line bg-primary-container/60 px-4 py-2.5 text-[13px] sm:hidden">
      <span className="flex-1">On Android? Get the CodeAtlas app for revising and planning on the go.</span>
      <a href={APK_URL} className="font-semibold text-primary">Download</a>
      <button aria-label="Hide" className="text-muted" onClick={() => { setHidden(true); try { localStorage.setItem("ca-hide-android-banner", "1"); } catch { /* ignore */ } }}><X className="size-4" /></button>
    </div>
  );
}

/** Shown while a page's code loads the first time it's opened. */
const pageFallback = <div className="grid min-h-[50vh] place-items-center text-primary"><Spinner className="size-6" /></div>;

export function AppLayout({ allowGuest = false }: { allowGuest?: boolean }) {
  const { data: user, isLoading } = useMe();
  const location = useLocation();
  const [mobileNav, setMobileNav] = useState(false);

  if (isLoading) return <div className="grid min-h-screen place-items-center text-primary"><Spinner className="size-6" /></div>;
  if (!user && allowGuest) {
    return (
      <div className="min-h-screen">
        <header className="flex h-16 items-center gap-3 border-b border-line bg-surface px-4 sm:px-7">
          <Link to="/" aria-label="CodeAtlas home"><Logo /></Link>
          <div className="ml-auto flex gap-2"><ThemeToggle /><Link to="/login" className="btn-ghost">Log in</Link><Link to="/signup" className="btn-primary">Sign up free</Link></div>
        </header>
        <main key={location.pathname} className="mx-auto max-w-[1100px] animate-page px-4 py-7 sm:px-7"><Suspense fallback={pageFallback}><Outlet /></Suspense></main>
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  // Opened from the installed app (e.g. a notification link): use the phone screens where they exist.

  return (
    <CommandPaletteProvider>
    <div className="min-h-screen lg:pl-64">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-line bg-surface lg:block"><Sidebar /></aside>
      {mobileNav && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 animate-fade-in bg-black/45" onClick={() => setMobileNav(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 animate-slide-in bg-surface shadow-xl">
            <button className="btn-ghost absolute right-3 top-4 h-8 px-2" onClick={() => setMobileNav(false)} aria-label="Close menu"><X className="size-4" /></button>
            <Sidebar onNavigate={() => setMobileNav(false)} />
          </aside>
        </div>
      )}
      <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-line bg-surface/90 px-4 backdrop-blur sm:px-7">
        <button className="btn-ghost h-9 px-2 lg:hidden" onClick={() => setMobileNav(true)} aria-label="Open menu"><Menu className="size-5" /></button>
        <SearchBox />
        <div className="ml-auto flex items-center gap-2">
          <MiniTimer />
          {!user.isDemo && <SyncButton />}
          <ThemeToggle className="hidden sm:grid" />
          <RemindersBell />
          <UserMenu />
        </div>
      </header>
      <AnnouncementBanner />
      <PhoneAppBanner />
      <DemoBanner user={user} />
      <AchievementCelebration />
      {/* Keyed by path so each page eases in when you switch. */}
      <main key={location.pathname} className="mx-auto max-w-[1240px] animate-page px-4 py-7 sm:px-7">
        <Suspense fallback={pageFallback}><Outlet /></Suspense>
      </main>
    </div>
    </CommandPaletteProvider>
  );
}

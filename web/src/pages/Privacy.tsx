import type { ReactNode } from "react";
import { Link } from "react-router";
import { Logo } from "../components/ui";
import { ThemeToggle } from "../components/ThemeToggle";

const REPO = "https://github.com/Hemant-Mhalsekar/CodeAtlas-DSA-Tracker-and-Notes";
const UPDATED = "December 8, 2026";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-9">
      <h2 className="text-[19px] font-semibold text-ink">{title}</h2>
      <div className="mt-3 space-y-3 text-[15px] leading-relaxed text-ink-2 [&_li]:ml-5 [&_li]:list-disc [&_li]:pl-1 [&_ul]:space-y-1.5">{children}</div>
    </section>
  );
}

/** Privacy policy for the website and the Chrome extension (the Web Store links here). */
export function PrivacyPage() {
  return (
    <div className="min-h-screen bg-canvas">
      <header className="border-b border-line bg-surface">
        <div className="mx-auto flex max-w-[760px] items-center justify-between px-5 py-4">
          <Link to="/" aria-label="CodeAtlas home"><Logo /></Link>
          <div className="flex items-center gap-3"><ThemeToggle /><Link to="/login" className="text-[14px] font-semibold text-primary hover:underline">Log in</Link></div>
        </div>
      </header>
      <main className="mx-auto max-w-[760px] px-5 py-12 animate-rise">
        <h1 className="text-[32px] font-semibold tracking-tight text-ink">Privacy policy</h1>
        <p className="mt-2 text-[14px] text-muted">Last updated {UPDATED}. Covers the CodeAtlas website and the CodeAtlas Chrome extension.</p>
        <p className="mt-6 text-[15px] leading-relaxed text-ink-2">
          CodeAtlas is a personal project that helps you track the coding problems you solve. It collects only what it needs to do that,
          never sells data, and shows no ads.
        </p>

        <Section title="What the website stores">
          <ul>
            <li>Your account: email, username, display name, and a hashed password (or your Google account ID if you sign in with Google).</li>
            <li>What you add: problems, notes, revision history, plans, goals, focus sessions, challenges, mock interview results and settings such as your time zone.</li>
            <li>Your LeetCode username and public LeetCode stats, if you link an account. We read them from LeetCode's public profile pages.</li>
            <li>Browser push subscriptions, if you turn on notifications.</li>
          </ul>
        </Section>

        <Section title="What the Chrome extension does">
          <ul>
            <li>On leetcode.com it reads, with the session you're already logged in with, your LeetCode username, the list of problems you've solved and when, and each problem's title, number, difficulty and topic tags. It sends these to your CodeAtlas account.</li>
            <li>It watches problem pages for an <b>Accepted</b> result so it can log the solve and open a box for your note. It never reads or sends your password or your LeetCode cookies.</li>
            <li>Your code is sent only if you ask for it: turn on <b>Save my accepted code</b> in the extension's popup (off by default) to save each new Accepted solution, or press <b>Import my accepted code</b> to copy your latest Accepted solutions into notes that have no code yet. Code goes into your private notes and never replaces code you saved yourself.</li>
            <li>It shows your saved CodeAtlas note for the problem you're viewing.</li>
            <li>It stores a connection token, your CodeAtlas username, import progress and your settings in Chrome's local extension storage on your computer.</li>
            <li>Copies installed from GitHub check GitHub's public releases list for new versions. That request contains no personal data.</li>
            <li>It doesn't track your browsing, and it runs only on leetcode.com and the CodeAtlas website.</li>
          </ul>
        </Section>

        <Section title="Who can see your data">
          <ul>
            <li>Notes are private unless you share one. Friends can see your progress summary; the public leaderboard shows verified accounts only.</li>
            <li>Services that run CodeAtlas process data on its behalf: Vercel (website), Render (server), Neon (database), Google (sign-in), and your browser's push service for notifications. Email reminders, when enabled, go through an email delivery provider.</li>
            <li>Data is never sold or shared for advertising.</li>
          </ul>
        </Section>

        <Section title="Your choices">
          <ul>
            <li>Disconnect the extension from its popup or from Settings at any time; that revokes its token.</li>
            <li>Settings → Security lets you log out everywhere or delete your account. Deleting removes your account and everything linked to it.</li>
            <li>Uninstalling the extension removes what it stored in Chrome.</li>
          </ul>
        </Section>

        <Section title="Security">
          <p>Connections use HTTPS, passwords are hashed, and sessions use secure, HTTP-only cookies. See <a className="font-medium text-primary hover:underline" href={`${REPO}/blob/main/SECURITY.md`} target="_blank" rel="noreferrer">SECURITY.md</a> to report a problem.</p>
        </Section>

        <Section title="Contact">
          <p>Questions or requests: open an issue on <a className="font-medium text-primary hover:underline" href={`${REPO}/issues`} target="_blank" rel="noreferrer">GitHub</a>. If this policy changes, the date at the top changes with it.</p>
        </Section>
      </main>
    </div>
  );
}

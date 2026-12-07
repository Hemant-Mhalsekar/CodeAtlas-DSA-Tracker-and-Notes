import { clsx } from "clsx";
import {
  ArrowRight, BellRing, BookOpenCheck, CalendarDays, Check, ChevronRight, Download, ExternalLink, FileBarChart, History,
  Map as MapIcon, Medal, Mic, NotebookPen, ShieldCheck, Smartphone, Swords, Timer, Users,
} from "lucide-react";
import type { ReactNode } from "react";
import { Link, Navigate } from "react-router";
import { ThemeToggle } from "../components/ThemeToggle";
import { Logo } from "../components/ui";
import { TryDemoButton } from "../components/Demo";
import { Reveal } from "../components/Motion";
import { useMe } from "../hooks/queries";

const REPO = "https://github.com/Hemant-Mhalsekar/CodeAtlas-DSA-Tracker-and-Notes";

function Shot({ src, alt, className, eager = false }: { src: string; alt: string; className?: string; eager?: boolean }) {
  return (
    <div className={clsx("overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_24px_60px_-20px_rgba(64,32,160,0.25)]", className)}>
      <div className="flex items-center gap-1.5 border-b border-line bg-canvas px-4 py-2.5" aria-hidden>
        <span className="size-2.5 rounded-full bg-[#ff5f57]" /><span className="size-2.5 rounded-full bg-[#febc2e]" /><span className="size-2.5 rounded-full bg-[#28c840]" />
      </div>
      <img src={src} alt={alt} width={1200} height={938} loading={eager ? "eager" : "lazy"} decoding="async" className="block h-auto w-full" />
    </div>
  );
}

function Feature({ eyebrow, icon, title, body, points, img, alt, flip }: { eyebrow: string; icon: ReactNode; title: string; body: string; points: string[]; img: string; alt: string; flip?: boolean }) {
  return (
    <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
      <Reveal className={clsx(flip && "lg:order-2")}>
        <p className="flex items-center gap-2 text-[13px] font-semibold uppercase tracking-wide text-primary">{icon}{eyebrow}</p>
        <h3 className="mt-3 font-display text-[28px] font-bold leading-tight tracking-tight sm:text-[32px]">{title}</h3>
        <p className="mt-3 text-[16px] leading-relaxed text-ink-2">{body}</p>
        <ul className="mt-5 space-y-2.5">
          {points.map((p) => <li key={p} className="flex gap-2.5 text-[15px]"><Check className="mt-0.5 size-4 shrink-0 text-primary" />{p}</li>)}
        </ul>
      </Reveal>
      <Reveal delay={120} className={clsx(flip && "lg:order-1")}><Shot src={img} alt={alt} className="lift" /></Reveal>
    </div>
  );
}

const STEPS = [
  { icon: ShieldCheck, title: "Connect LeetCode", body: "Enter your username and prove it's yours with a one-time code in your profile. Solved counts and your calendar sync every 6 hours." },
  { icon: Download, title: "Capture as you solve", body: "The Chrome extension imports your full history and saves every new Accepted with a quick note, right on LeetCode." },
  { icon: History, title: "Revise and plan", body: "Problems come back for revision before you forget them, and the planner and mock interviews pace you to interview day." },
];

const EXTRAS = [
  { icon: FileBarChart, title: "Weekly report", body: "Solves, revisions, focus time and highlights for every week, ready to share." },
  { icon: Medal, title: "Contest tracking", body: "LeetCode contest rating, past results and upcoming contests." },
  { icon: Timer, title: "Focus timer", body: "Pomodoro sessions linked to the problem you're on, across every page." },
  { icon: BellRing, title: "Reminders", body: "A daily digest by email or push, only on days with something to do." },
  { icon: Users, title: "Public profile", body: "A shareable profile and a weekly progress card for LinkedIn." },
  { icon: Smartphone, title: "Works on your phone", body: "Every page is built for small screens, so you can revise on the go." },
];

export function LandingPage() {
  const { data: me } = useMe();
  if (me) return <Navigate to="/dashboard" replace />;
  return (
    <div className="min-h-screen bg-surface text-ink">
      <header className="sticky top-0 z-30 border-b border-line/70 bg-surface/85 backdrop-blur">
        <nav className="mx-auto flex h-16 max-w-[1200px] items-center gap-6 px-5" aria-label="Main">
          <Link to="/" aria-label="CodeAtlas home"><Logo /></Link>
          <div className="hidden items-center gap-6 text-[14px] text-ink-2 md:flex">
            <a href="#how" className="hover:text-ink">How it works</a>
            <a href="#features" className="hover:text-ink">Features</a>
            <a href="#extension" className="hover:text-ink">Extension</a>
            <a href={REPO} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-ink">GitHub <ExternalLink className="size-3.5" /></a>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            <Link to="/login" className="btn-ghost h-9 text-[14px]">Log in</Link>
            <Link to="/signup" className="btn-primary h-9 text-[14px]">Start free</Link>
          </div>
        </nav>
      </header>

      <main>
        {/* Hero */}
        <section className="relative overflow-hidden">
          <div aria-hidden className="pointer-events-none absolute inset-x-0 -top-40 h-[560px] animate-glow bg-[radial-gradient(60%_60%_at_50%_30%,rgba(118,85,233,0.16),transparent)]" />
          <div className="relative mx-auto max-w-[1200px] px-5 pb-16 pt-16 text-center sm:pt-24">
            <p className="mx-auto inline-flex animate-rise items-center gap-2 rounded-full border border-primary/20 bg-primary-container/60 px-3 py-1 text-[13px] font-medium text-primary">
              <BookOpenCheck className="size-4" /> For anyone preparing for coding interviews
            </p>
            <h1 style={{ animationDelay: "80ms" }} className="mx-auto mt-6 max-w-[820px] animate-rise font-display text-[40px] font-bold leading-[1.08] tracking-tight sm:text-[58px]">
              Turn LeetCode grinding into <span className="text-primary">interview readiness</span>
            </h1>
            <p style={{ animationDelay: "160ms" }} className="mx-auto mt-5 max-w-[640px] animate-rise text-[17px] leading-relaxed text-ink-2 sm:text-[19px]">
              CodeAtlas syncs every problem you solve, keeps your notes and mistakes in one place, and brings problems back for revision right before you'd forget them.
            </p>
            <div style={{ animationDelay: "240ms" }} className="mt-8 flex animate-rise flex-wrap justify-center gap-3">
              <Link to="/signup" className="btn-primary h-12 px-6 text-[15px]">Start free <ArrowRight className="size-4" /></Link>
              <TryDemoButton className="btn-secondary h-12 px-6 text-[15px]" />
            </div>
            <p style={{ animationDelay: "300ms" }} className="mt-3 animate-rise text-[13px] text-ink-2">The demo opens a private sample account. No sign-up, deleted after 24 hours.</p>
            <p style={{ animationDelay: "340ms" }} className="mt-4 flex animate-rise flex-wrap items-center justify-center gap-x-5 gap-y-1 text-[13px] text-ink-2">
              <span className="inline-flex items-center gap-1.5"><Check className="size-3.5 text-easy" /> Free</span>
              <span className="inline-flex items-center gap-1.5"><Check className="size-3.5 text-easy" /> Uses your public LeetCode profile</span>
              <span className="inline-flex items-center gap-1.5"><Check className="size-3.5 text-easy" /> Never asks for your LeetCode password</span>
            </p>
            <img src="/landing/mobile.webp" alt="CodeAtlas dashboard on a phone" width={390} height={844} fetchPriority="high"
              style={{ animationDelay: "420ms" }} className="mx-auto mt-12 block w-[250px] animate-rise rounded-[32px] border-[7px] border-ink shadow-[0_30px_80px_-20px_rgba(64,32,160,0.45)] sm:hidden" />
            <div style={{ animationDelay: "420ms" }} className="relative mx-auto mt-14 hidden max-w-[1080px] animate-rise sm:block">
              <div className="overflow-hidden rounded-2xl border border-line bg-surface shadow-[0_40px_100px_-30px_rgba(64,32,160,0.35)]">
                <div className="flex items-center gap-1.5 border-b border-line bg-canvas px-4 py-2.5" aria-hidden>
                  <span className="size-2.5 rounded-full bg-[#ff5f57]" /><span className="size-2.5 rounded-full bg-[#febc2e]" /><span className="size-2.5 rounded-full bg-[#28c840]" />
                </div>
                <img src="/landing/dashboard.webp" alt="CodeAtlas dashboard with solved counts, streak heatmap, revision queue and today's plan" width={1600} height={1000} fetchPriority="high" className="block h-auto w-full" />
              </div>
              <img src="/landing/mobile.webp" alt="CodeAtlas dashboard on a phone" width={390} height={844} loading="lazy"
                className="absolute -bottom-10 -right-4 hidden w-[170px] animate-float rounded-[28px] border-[6px] border-ink shadow-2xl lg:block xl:-right-12" />
            </div>
          </div>
        </section>

        {/* Built on */}
        <section className="border-y border-line bg-canvas">
          <div className="mx-auto flex max-w-[1200px] flex-wrap items-center justify-center gap-x-10 gap-y-3 px-5 py-6 text-[14px] text-ink-2">
            <span className="font-medium text-ink">Built around</span>
            <span>LeetCode sync</span><span>NeetCode 150</span><span>Blind 75</span><span>Spaced repetition</span><span>Mock interviews</span>
          </div>
        </section>

        {/* How it works */}
        <section id="how" className="scroll-mt-20 py-20 sm:py-24">
          <div className="mx-auto max-w-[1200px] px-5">
            <Reveal className="mx-auto max-w-[640px] text-center">
              <h2 className="font-display text-[32px] font-bold tracking-tight sm:text-[40px]">How it works</h2>
              <p className="mt-3 text-[17px] text-ink-2">Set it up once. After that, it keeps up with you.</p>
            </Reveal>
            <ol className="mt-12 grid gap-6 md:grid-cols-3">
              {STEPS.map((s, i) => (
                <Reveal as="li" key={s.title} delay={i * 110} className="card lift relative p-7">
                  <span className="absolute right-6 top-6 font-display text-4xl font-bold text-primary/15">{i + 1}</span>
                  <span className="grid size-11 place-items-center rounded-xl bg-primary-container text-primary"><s.icon className="size-5" /></span>
                  <h3 className="mt-5 text-lg font-semibold">{s.title}</h3>
                  <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{s.body}</p>
                </Reveal>
              ))}
            </ol>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="scroll-mt-20 bg-gradient-to-b from-canvas to-surface py-20 sm:py-24">
          <div className="mx-auto max-w-[1200px] space-y-24 px-5 sm:space-y-28">
            <Feature eyebrow="Notes" icon={<NotebookPen className="size-4" />} title="Notes you can actually use later"
              body="Every problem gets a page: approach, complexity, key insights, pitfalls and your code, in a template that keeps you honest."
              points={["Autosaves as you type, with Markdown", "Voice notes: say your approach, it fills in the section", "Mistake log shows the errors you repeat most", "Read the notes your friends shared on the same problem"]}
              img="/landing/notes.webp" alt="Problem page with approach, complexity, mistake log and friends' notes" />
            <Feature flip eyebrow="Revision" icon={<History className="size-4" />} title="Revise before you forget"
              body="Solved problems come back at growing gaps: 1, 3, 7, 14, 30, 60 and 120 days. A focused session hides your notes until you've tried to recall."
              points={["Rate each one Hard, OK or Easy to set the next gap", "Daily queue with what's coming up", "Reminders when revisions are due"]}
              img="/landing/revision.webp" alt="Revision queue with three problems due" />
            <Feature eyebrow="Learn" icon={<MapIcon className="size-4" />} title="Always know what to learn next"
              body="A skill map of 18 patterns, laid out like the NeetCode roadmap, shows where you're strong and what you're ready for."
              points={["Blind 75 and NeetCode 150 tracked automatically", "A video explanation for every problem", "Discover picks problems from your weakest topics"]}
              img="/landing/skillmap.webp" alt="Skill map with topics marked learning, strong and ready" />
            <Feature flip eyebrow="Plan" icon={<CalendarDays className="size-4" />} title="Plan the run-up to your interview"
              body="Set your interview date and focus topics, and CodeAtlas fills the days in between. Tasks tick themselves off as you solve."
              points={["Week board with drag and drop, plus a month view", "Monthly goals with a pace marker", "Countdown that keeps the end date in sight"]}
              img="/landing/planner.webp" alt="Planner with interview countdown, monthly goals and a week of tasks" />
            <Feature eyebrow="Practise" icon={<Mic className="size-4" />} title="Practise under real pressure"
              body="Timed mock interviews pick problems from your focus topics. Mark how each went, rate yourself, and watch your score improve."
              points={["Phone screen, onsite and hard-mode presets", "Score trend, solve rate by difficulty, most-missed topics", "Missed problems go straight into tomorrow's plan"]}
              img="/landing/mock.webp" alt="Mock interview setup with score history" />
            <Feature flip eyebrow="Friends" icon={<Swords className="size-4" />} title="Better with friends"
              body="Add friends to see what they're solving, compete on leaderboards, and challenge them to a race."
              points={["Challenges like 5 Medium problems in 7 days", "Weekly and all-time leaderboards", "Share notes with friends or with anyone via a link"]}
              img="/landing/challenges.webp" alt="Challenges page with progress bars for each friend" />
          </div>
        </section>

        {/* Extras */}
        <section className="py-20 sm:py-24">
          <div className="mx-auto max-w-[1200px] px-5">
            <Reveal><h2 className="text-center font-display text-[32px] font-bold tracking-tight sm:text-[40px]">And the rest of the toolkit</h2></Reveal>
            <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {EXTRAS.map((e, i) => (
                <Reveal key={e.title} delay={(i % 3) * 90} className="card lift p-6">
                  <e.icon className="size-5 text-primary" />
                  <h3 className="mt-4 font-semibold">{e.title}</h3>
                  <p className="mt-1.5 text-[14px] leading-relaxed text-ink-2">{e.body}</p>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* Extension */}
        <section id="extension" className="scroll-mt-20 px-5">
          <Reveal className="mx-auto grid max-w-[1200px] items-center gap-8 rounded-3xl bg-[#17171d] px-7 dark:bg-surface-2 dark:ring-1 dark:ring-line py-12 text-white sm:px-12 lg:grid-cols-[1.2fr_1fr]">
            <div>
              <p className="text-[13px] font-semibold uppercase tracking-wide text-brand-soft">Chrome extension</p>
              <h2 className="mt-3 font-display text-[28px] font-bold leading-tight tracking-tight sm:text-[34px]">Your whole LeetCode history, in one click</h2>
              <p className="mt-3 text-[16px] leading-relaxed text-white/70">LeetCode's public profile only shows your last 20 solves. The extension uses the session already in your browser to import everything you've ever solved, with dates, then saves each new Accepted as you go.</p>
              <div className="mt-6 flex flex-wrap gap-3">
                <a href={`${REPO}/releases`} target="_blank" rel="noreferrer" className="btn h-11 bg-white px-5 text-[14px] font-semibold text-[#17171d] hover:bg-white/90">Download the extension <ExternalLink className="size-4" /></a>
              </div>
            </div>
            <ul className="space-y-3 text-[15px]">
              {["Full history import with first-accepted dates", "Quick note right after an Accepted", "Status: solved, needs revision or hard concept", "Your LeetCode password and cookies never leave your browser"].map((p) => (
                <li key={p} className="flex gap-3 rounded-xl bg-white/5 px-4 py-3"><Check className="mt-0.5 size-4 shrink-0 text-brand-soft" />{p}</li>
              ))}
            </ul>
          </Reveal>
        </section>

        {/* Final CTA */}
        <section className="py-24 text-center">
          <Reveal className="mx-auto max-w-[680px] px-5">
            <h2 className="font-display text-[34px] font-bold tracking-tight sm:text-[44px]">Your next interview is closer than it looks</h2>
            <p className="mt-4 text-[17px] text-ink-2">Connect LeetCode in a minute and see everything you've solved, organised.</p>
            <div className="mt-8 flex flex-wrap justify-center gap-3">
              <Link to="/signup" className="btn-primary h-12 px-6 text-[15px]">Create your free account <ChevronRight className="size-4" /></Link>
              <TryDemoButton className="btn-secondary h-12 px-6 text-[15px]" label="Look around first" />
            </div>
          </Reveal>
        </section>
      </main>

      <footer className="border-t border-line bg-canvas">
        <div className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-x-6 gap-y-3 px-5 py-8 text-[13px] text-ink-2">
          <Logo />
          <span>Built by Hemant Mhalsekar</span>
          <a href={REPO} target="_blank" rel="noreferrer" className="hover:text-ink">Source on GitHub</a>
          <Link to="/privacy" className="hover:text-ink">Privacy</Link>
          <span className="sm:ml-auto">Roadmap and videos from NeetCode. Not affiliated with LeetCode.</span>
        </div>
      </footer>
    </div>
  );
}

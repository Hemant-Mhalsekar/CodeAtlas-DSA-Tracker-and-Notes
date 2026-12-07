<div align="center">

# CodeAtlas

**Track every DSA problem you solve, keep your streak alive, and (soon) turn each one into a note you'll actually revise before interviews.**

[![Live site](https://img.shields.io/badge/live-codeatlas--dsa--tracker--and--notes.vercel.app-6440D6?style=flat-square)](https://codeatlas-dsa-tracker-and-notes.vercel.app)
[![CI](https://github.com/Hemant-Mhalsekar/CodeAtlas-DSA-Tracker-and-Notes/actions/workflows/ci.yml/badge.svg)](https://github.com/Hemant-Mhalsekar/CodeAtlas-DSA-Tracker-and-Notes/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React_19-20232A?style=flat-square&logo=react&logoColor=61DAFB)
![Node.js](https://img.shields.io/badge/Express_5-339933?style=flat-square&logo=nodedotjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white)

**[Try it live →](https://codeatlas-dsa-tracker-and-notes.vercel.app)**

![CodeAtlas dashboard](docs/screenshots/dashboard.webp)

</div>

## Why CodeAtlas?

LeetCode tells you *how many* problems you've solved. It doesn't help you remember *how* you solved them, or when to look at them again. CodeAtlas pulls in your LeetCode progress automatically and is growing into a place for notes, spaced-repetition revision, study plans and friendly competition, all aimed at interview prep.

It connects to your **public** LeetCode profile. It never asks for your LeetCode password or session.

## Features

### Available now

> **Try it without signing up:** open the [live site](https://codeatlas-dsa-tracker-and-notes.vercel.app) and click **Try the demo**. You get a private sample account (deleted after 24 hours) with progress, notes, a planner, mock interviews and friends already filled in.


- **Accounts:** sign up with email and password, or continue with Google
- **LeetCode connection:** link your username and prove you own it with a one-time code in your LeetCode profile summary
- **Automatic sync:** solved counts, your daily submission calendar and recent accepted problems, refreshed every 6 hours
- **Dashboard:** totals by difficulty, current and longest streak, a 12-month activity heatmap, weekly chart, difficulty split and recent activity
- **Problem tracker:** search by title, number or notes; filter by difficulty, status, topic or favorites; sort; mark *Needs Revision* or *Hard Concept*
- **Log anything:** add a LeetCode problem by link, or a problem from another platform or a book
- **Responsive:** works on phones as well as desktops
- **Notes:** a page per problem with Approach, Time and Space complexity, Key insights, Pitfalls and a Code snippet; Markdown supported, autosaves as you type
- **Voice notes:** speak your approach into any section (Chrome and Edge), with clean-up for terms like "o of n" → O(n) and "hash map" → HashMap
- **Mistake log:** tag what went wrong (off-by-one, TLE, missed edge case…); the dashboard shows your most common mistakes
- **Revision:** spaced repetition (1, 3, 7, 14, 30, 60, 120 days). A focused session hides your notes until you've tried to recall, then you rate Hard / OK / Easy
- **Friends & leaderboards:** add friends, see what they're solving, and compete weekly or all-time (the global board shows verified LeetCode accounts with public profiles)
- **Public profiles & sharing:** a shareable profile page, and a weekly progress card to post on LinkedIn; privacy toggles in Settings
- **Skill map:** 18 patterns laid out like the NeetCode roadmap, each marked Strong, Learning, Ready or Locked from what you've solved, with recommended problems and videos
- **Problem sheets:** Blind 75 and NeetCode 150, tracked automatically, grouped by pattern with a video for every problem
- **Discover:** what to solve next, from your weakest topics, newly unlocked topics, your sheets and your friends
- **Planner:** a weekly board and monthly calendar; add problems, topics, revision slots or your own tasks, drag them between days, and tasks tick themselves when you solve or revise
- **Monthly goals:** targets for total, Easy/Medium/Hard or a single topic, with a pace marker that shows if you're ahead, on track or behind
- **Interview countdown:** set the date and focus topics, then auto-plan the days in between from those topics
- **Focus timer:** Pomodoro (25/5/15, adjustable) linked to a problem; it keeps running across pages, shows in the top bar, and logs focus time per problem
- **Reminders:** an in-app bell for revisions due, today's plan, a streak at risk, goals falling behind, the interview approaching and friend requests
- **Weekly report:** Monday-to-Sunday summary of solves, active days, revisions, focus time, plan completion, topics, mistakes, contests and friends, with plain-language highlights you can copy and share; browse past weeks
- **Contests:** your LeetCode contest rating, global rank, rating chart and past results (rank, solved, time, rating change), upcoming contests with a one-click "Add to planner", and friends ranked by rating
- **Friend challenges:** race friends to a target (e.g. 5 Medium problems in 7 days, or 6 Graphs problems in 10 days); live progress bars, a feed of who solved what, and a winner: first to the target, or the most solved at the end
- **Shared notes:** share a problem's notes with friends or with anyone who has the link (read-only, no account needed for public links); friends' notes on the same problem show up next to yours, and public notes are listed on your profile
- **Mock interviews:** timed rounds (phone screen, onsite, senior loop, hard mode, or your own mix) with problems picked from your weak or focus topics, skipping ones you've solved or seen recently; mark each problem, keep scratch notes, rate yourself, and track your score, solve rate by difficulty and most-missed topics over time
- **Email and push reminders:** an optional daily digest at the hour you choose (in your timezone), only on days with something to do, by email and/or browser push; plus a weekly report email every Monday; one-click unsubscribe
- **Chrome extension:** imports every problem you've ever solved (with first-accepted dates), and saves each new **Accepted** solve automatically with a quick note and status

### Roadmap

- [x] **Phase 1: Core** (accounts, LeetCode sync, dashboard, tracker)
- [x] **Phase 2: Chrome extension** (import your full LeetCode history, capture each new "Accepted" with a quick note)
- [x] **Phase 3: Notes and revision** (structured notes, voice notes, mistake log, spaced-repetition queue)
- [x] **Phase 4: Social and discovery** (friends, leaderboards, skill map, problem sheets like Blind 75, suggestions)
- [x] **Phase 5: Planning and focus** (planner calendar, monthly goals, interview countdown, Pomodoro timer, reminders)
- [ ] **Phase 6: Extras**: weekly report ✅, contest tracking ✅, friend challenges ✅, shared notes ✅, mock interviews ✅, email and push reminders ✅; next: AI helpers

## Screenshots

| Problem tracker | Connect LeetCode |
| --- | --- |
| ![Problems](docs/screenshots/problems.webp) | ![Connect LeetCode](docs/screenshots/connect.webp) |

| Charts and recent activity | Login | Mobile |
| --- | --- | --- |
| ![Charts](docs/screenshots/dashboard-charts.webp) | ![Login](docs/screenshots/login.webp) | ![Mobile](docs/screenshots/mobile.webp) |

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS 4, TanStack Query, React Router 7, Recharts |
| Backend | Node.js 22, Express 5, TypeScript, Zod validation |
| Database | PostgreSQL with Drizzle ORM and SQL migrations |
| Auth | JWT in an httpOnly cookie, bcrypt, Google OAuth (Passport), rate limiting |
| Jobs | node-cron in the server, plus a scheduled GitHub Action that wakes the server and runs the sync |
| Extension | Chrome Manifest V3, TypeScript, esbuild, Shadow DOM overlay |
| Testing and CI | Vitest + Supertest against a real Postgres database, GitHub Actions |
| Hosting | Vercel (website), Render (API), Neon (Postgres) |

## Architecture

```mermaid
flowchart LR
  U[Browser] -->|pages| V[Vercel<br/>React app]
  U -->|/api/*| V
  V -->|rewrite /api| R[Render<br/>Express API]
  R --> DB[(Neon<br/>PostgreSQL)]
  R -->|public GraphQL| LC[LeetCode]
  R -->|OAuth| G[Google]
  GH[GitHub Actions<br/>every 6h] -->|POST /api/internal/sync-all| R
```

- The website forwards every `/api` request to the API through a Vercel rewrite. The browser sees a single origin, so the login cookie is first-party (`httpOnly`, `Secure`, `SameSite=Lax`) and there's no CORS setup to get wrong.
- Every call to LeetCode lives in one file (`server/src/services/leetcode.ts`). LeetCode has no official API, so if its public GraphQL endpoint changes, the fix happens in one place.
- **Data model:** a shared `problems` catalog, a per-user `user_problems` table (status, favorite, notes and revision fields), and a `leetcode_snapshots` table caching each user's LeetCode totals and calendar.

### How the numbers are calculated

- **Totals:** your LeetCode profile's counts, which include everything solved before you joined, plus problems you logged from other sources.
- **Heatmap and streaks:** LeetCode's daily submission calendar, plus your own logged solves, counted in UTC days like LeetCode does. Your current streak isn't shown as broken until a full day passes with no submission.
- **Individual problems:** LeetCode shares only the ~20 most recent accepted problems publicly. The Chrome extension imports the full list using your own logged-in LeetCode session in your browser; a problem it can't find a date for shows as "Date unknown".

## Run it locally

Requirements: **Node 22** and **PostgreSQL** (`brew install postgresql@16 && brew services start postgresql@16`, or a free [Neon](https://neon.tech) database).

```bash
git clone https://github.com/Hemant-Mhalsekar/CodeAtlas-DSA-Tracker-and-Notes.git
cd CodeAtlas-DSA-Tracker-and-Notes
npm install

cp server/.env.example server/.env     # then set DATABASE_URL and JWT_SECRET
createdb codeatlas                     # skip if using Neon
npm run db:migrate

npm run db:seed -w server              # optional demo account: demo@codeatlas.dev / password123
npm run dev                            # API on :4000, website on http://localhost:5173
```

Other useful commands:

```bash
npm test                                         # server tests (needs a codeatlas_test database)
npm run typecheck                                # both packages
npm run lc:check -w server -- <leetcode-username>   # check LeetCode's API still answers as expected
```

Google login is optional locally: add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` to `server/.env`, with the redirect URI `http://localhost:5173/api/auth/google/callback`.

## Credits

Problem sheets, pattern categories and video links come from the open-source [neetcode-gh/leetcode](https://github.com/neetcode-gh/leetcode) repository; the skill map follows the [NeetCode roadmap](https://neetcode.io/roadmap).

## Chrome extension

The extension lives in [`extension/`](extension/) (Manifest V3, TypeScript, built with esbuild).

**Install:**

1. Download `codeatlas-extension.zip` from the [latest release](https://github.com/Hemant-Mhalsekar/CodeAtlas-DSA-Tracker-and-Notes/releases/latest) and unzip it.
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and pick the folder.
3. In CodeAtlas go to **Settings → Connect extension**.
4. Click the CodeAtlas icon in Chrome's toolbar and press **Import history**.

**How it works:**

- The website hands the extension a revocable token (only a hash is stored on the server).
- On leetcode.com, the extension reads your solved list and submission dates with your own session. Read-only: nothing is sent to LeetCode, and your LeetCode cookies never leave your browser.
- LeetCode's internal API changes from time to time, so the importer tries several methods in order.

**Develop:** run `npm run watch -w extension`, load `extension/dist` unpacked, and reload it after changes. Build against a local site with `CODEATLAS_URL=http://localhost:5173 npm run build -w extension` (localhost is always allowed too).

**Release:** bump `extension/package.json` version, then push a tag like `extension-v0.1.0`. The workflow builds the zip and attaches it to a GitHub release.

## Deployment

Free tiers of Neon, Render and Vercel. The full walkthrough is in **[DEPLOY.md](DEPLOY.md)**. Render is configured by [`render.yaml`](render.yaml), and pushes to `main` deploy automatically.

## Project structure

```
server/
  src/routes/          auth, leetcode, problems, stats, internal
  src/services/        leetcode (API client), sync, stats, streaks
  src/db/schema.ts     database tables
  drizzle/             SQL migrations
  test/                API and unit tests
web/
  src/pages/           Login, Signup, Connect, Dashboard, Problems, Settings
  src/components/      layout, charts, shared UI, extension card
extension/
  src/background.ts    connection, API calls, import orchestration
  src/leetcode/        LeetCode reader (with fallbacks), importer, Accepted capture + note overlay
  src/bridge.ts        lets the CodeAtlas site detect and connect the extension
  src/popup.ts         toolbar popup
.github/workflows/     CI and scheduled sync
```

## Author

Built by **Hemant Mhalsekar**: [GitHub](https://github.com/Hemant-Mhalsekar)

If you find a bug or have an idea, [open an issue](https://github.com/Hemant-Mhalsekar/CodeAtlas-DSA-Tracker-and-Notes/issues).

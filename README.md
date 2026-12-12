<div align="center">

<img src="web/public/favicon.svg" width="64" alt="CodeAtlas logo" />

# CodeAtlas

**Turn LeetCode grinding into interview readiness.**

Sync every problem you solve, keep notes you'll actually use, revise before you forget, and plan the weeks until your interview.

[![Live site](https://img.shields.io/badge/live-codeatlas--dsa--tracker--and--notes.vercel.app-6440D6?style=flat-square)](https://codeatlas-dsa-tracker-and-notes.vercel.app)
[![CI](https://github.com/Hemant-Mhalsekar/CodeAtlas-DSA-Tracker-and-Notes/actions/workflows/ci.yml/badge.svg)](https://github.com/Hemant-Mhalsekar/CodeAtlas-DSA-Tracker-and-Notes/actions/workflows/ci.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React_19-20232A?style=flat-square&logo=react&logoColor=61DAFB)
![Express](https://img.shields.io/badge/Express_5-339933?style=flat-square&logo=nodedotjs&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![Flutter](https://img.shields.io/badge/Flutter-02569B?style=flat-square&logo=flutter&logoColor=white)

**[Open CodeAtlas](https://codeatlas-dsa-tracker-and-notes.vercel.app)** · **[Try the demo](https://codeatlas-dsa-tracker-and-notes.vercel.app)** (no sign-up) · **[Android app](https://codeatlas-dsa-tracker-and-notes.vercel.app/app)** · **[Chrome extension](https://github.com/Hemant-Mhalsekar/CodeAtlas-DSA-Tracker-and-Notes/releases/latest)**

<br />

<img src="docs/screenshots/dashboard.webp" alt="CodeAtlas dashboard" width="900" />

</div>

## Why

LeetCode tells you *how many* problems you've solved. It doesn't help you remember *how* you solved them, or when to look at them again. CodeAtlas does, using only your **public** LeetCode profile. It never asks for your LeetCode password.

## What it does

- **Syncs your LeetCode progress** automatically. The Chrome extension imports your full history and saves each new Accepted with a quick note.
- **Notes that make sense later:** approach, complexity, insights, pitfalls and code for every problem, plus a mistake log. Or just **explain your solution out loud** and CodeAtlas writes the notes for you.
- **An AI coach** that won't spoil the problem: a nudge, a bigger hint or the approach (never full code), why a pattern fits, a review of your notes, and a coach for the mistakes you keep making. Answers for the NeetCode 150 are ready instantly.
- **Spaced-repetition revision** brings problems back at 1, 3, 7, 14, 30, 60 and 120 days, as flashcards or quizzes made from your own notes.
- **Knows what to learn next:** a skill map of 18 patterns, **topic tracks** that take you through one pattern from Easy to Hard, Blind 75 and NeetCode 150 tracking, and a video for every problem.
- **Plans your prep:** weekly planner, monthly goals, interview countdown, focus timer, and daily reminders by email or push.
- **Practise under pressure:** timed mock interviews with a score history, plus LeetCode contest tracking.
- **Better with friends:** a **weekly topic challenge** for everyone, friend challenges, leaderboards and shared notes.
- **Android app:** today's plan, revision, notes, voice notes, the AI coach, topic tracks, reminders and a home-screen widget that keeps itself up to date. Light and dark themes. [Get the app](https://codeatlas-dsa-tracker-and-notes.vercel.app/app).
- **Show it off:** 30 achievements to unlock, and a live stats card for your GitHub README.
- **Company prep:** problems reported at 38 companies (Google, Amazon, Meta…), your progress on each, and a one-click plan for the weeks before an interview.
- **Quick to use, easy to leave:** LeetCode's daily question on your dashboard, a ⌘K command palette, and one-click export of your notes (Markdown), problems (CSV) or everything (JSON).
- **Tell us what's wrong:** a Feedback page for bugs and ideas, with replies by email.

## A quick look

| Notes | Revision |
| --- | --- |
| ![Problem notes with approach, complexity and mistake log](docs/screenshots/notes.webp) | ![Revision queue](docs/screenshots/revision.webp) |
| **Skill map** | **Planner** |
| ![Skill map of 18 patterns](docs/screenshots/skillmap.webp) | ![Planner with interview countdown and monthly goals](docs/screenshots/planner.webp) |
| **Mock interviews** | **Friend challenges** |
| ![Mock interview setup and score history](docs/screenshots/mock.webp) | ![Challenges with friends' progress](docs/screenshots/challenges.webp) |

<details>
<summary><b>More screenshots</b>: weekly report, contests, the website on a phone, landing page</summary>

| Weekly report | Contests |
| --- | --- |
| ![Weekly report](docs/screenshots/report.webp) | ![Contest rating and history](docs/screenshots/contests.webp) |

<p align="center">
  <img src="docs/screenshots/mobile.webp" width="260" alt="The CodeAtlas website on a phone" />
  &nbsp;&nbsp;
  <img src="docs/screenshots/landing.webp" width="560" alt="CodeAtlas landing page" />
</p>

</details>

## How it works

1. **Connect LeetCode.** Enter your username and prove it's yours with a one-time code in your profile summary.
2. **Solve as usual.** Stats sync every 6 hours, and the extension captures each Accepted with a quick note.
3. **Revise and plan.** Your revision queue, planner and reminders keep you on track until interview day.

## Tech stack

| | |
| --- | --- |
| **Website** | React 19, TypeScript, Vite, Tailwind CSS 4, TanStack Query, React Router 7, Recharts |
| **API** | Node.js 22, Express 5, Zod, Drizzle ORM, PostgreSQL |
| **Android app** | Flutter (Dart), built and signed in GitHub Actions; native home-screen widget with WorkManager |
| **Extension** | Chrome Manifest V3, TypeScript, esbuild |
| **AI** | Any OpenAI-compatible API; NVIDIA's API catalog by default, with shared answers and a per-minute limit |
| **Auth** | JWT in an httpOnly cookie, bcrypt, Google OAuth; the admin page adds an authenticator-app code |
| **Notifications** | Brevo email, Web Push (VAPID), hourly GitHub Action |
| **Testing & hosting** | Vitest + Supertest on a real Postgres, GitHub Actions; Vercel, Render and Neon |

```mermaid
flowchart LR
  U[Browser] --> V[Vercel<br/>React app]
  X[Chrome extension] --> V
  A[Android app] --> V
  V -->|/api rewrite| R[Render<br/>Express API]
  R --> DB[(Neon<br/>PostgreSQL)]
  R -->|public GraphQL| LC[LeetCode]
  R --> AI[NVIDIA<br/>AI models]
  R --> M[Brevo<br/>email]
  GH[GitHub Actions] -->|sync every 6h,<br/>reminders hourly,<br/>builds the APK| R
```

The website forwards `/api` to the API through a Vercel rewrite, so the login cookie stays first-party and there's no CORS to configure. Every call to LeetCode lives in one file, [`server/src/services/leetcode.ts`](server/src/services/leetcode.ts), since LeetCode has no official API.

## Run it locally

Needs **Node 22** and **PostgreSQL**.

```bash
git clone https://github.com/Hemant-Mhalsekar/CodeAtlas-DSA-Tracker-and-Notes.git
cd CodeAtlas-DSA-Tracker-and-Notes
npm install
cp server/.env.example server/.env    # set DATABASE_URL and JWT_SECRET
npm run db:migrate
npm run db:seed -w server             # optional: demo@codeatlas.dev / password123
npm run dev                           # http://localhost:5173
```

`npm test` runs the server and extension tests (the server tests need a `codeatlas_test` database). The Android app lives in `flutter_app/`; GitHub Actions builds it, and pushing a tag like `app-v2.4.1` publishes a signed APK.

Everything else is optional and switched off until you add its key in `server/.env`: Google login, email (`BREVO_API_KEY`), push, the AI coach (`NVIDIA_API_KEY`) and the admin page (`ADMIN_USER_IDS`). Deploying your own copy on free tiers is covered step by step in **[DEPLOY.md](DEPLOY.md)**, and the extension's install and release steps in **[extension/README.md](extension/README.md)**.

<details>
<summary><b>How the numbers are calculated</b></summary>

- **Totals** come from your LeetCode profile (everything you've solved, even before joining), plus problems you log from other sources.
- **Heatmap and streaks** use LeetCode's daily submission calendar in UTC days, like LeetCode does. A streak isn't shown as broken until a full day passes without a submission.
- **Individual problems:** LeetCode only shows your ~20 most recent solves publicly. The extension imports the rest from your own logged-in session, in your browser.

</details>

## Credits

AI answers come from models in NVIDIA's API catalog. Problem sheets, patterns and video links come from the open-source [neetcode-gh/leetcode](https://github.com/neetcode-gh/leetcode) repository, and the skill map follows the [NeetCode roadmap](https://neetcode.io/roadmap). Company tags come from [leetcode-company-wise-problems-2022](https://github.com/hxu296/leetcode-company-wise-problems-2022) by Huan Xu (MIT). CodeAtlas isn't affiliated with LeetCode.

## Author

Built by **[Hemant Mhalsekar](https://github.com/Hemant-Mhalsekar)**. Found a bug or have an idea? Use **Feedback** in the app or on the website, or [open an issue](https://github.com/Hemant-Mhalsekar/CodeAtlas-DSA-Tracker-and-Notes/issues).

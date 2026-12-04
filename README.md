# CodeAtlas — DSA Tracker and Notes

Track every coding problem you solve, see your streaks and progress, and (soon) keep notes and revise them before interviews. CodeAtlas connects to your public LeetCode profile — it never asks for your LeetCode password.

**Status:** Phase 1 (core) — accounts, LeetCode sync, dashboard, problem tracker.

## What works now

- Sign up / log in with email and password, or Google (optional)
- Connect a LeetCode username, verify you own it (one-time code in your profile summary)
- Automatic sync every 6 hours: solved counts, daily submission calendar, ~20 most recent accepted problems
- Dashboard: totals by difficulty, current / longest streak, 12-month heatmap, weekly chart, difficulty split, recent activity
- Problem list: search, filter (difficulty, status, topic, favorites), sort, mark status, favorite, remove
- Log problems by hand: a LeetCode link, or any problem from another platform or a book

Coming next: Chrome extension (full history import), notes + voice notes, spaced-repetition revision, friends and leaderboards, planner. See the product summary for the full plan.

## Tech stack

| Part | Stack |
| --- | --- |
| `web/` | React 19, Vite, TypeScript, Tailwind CSS 4, TanStack Query, React Router, Recharts |
| `server/` | Node 22, Express 5, TypeScript, Drizzle ORM, PostgreSQL, Zod, JWT (httpOnly cookie), Passport Google OAuth, node-cron |
| Tests | Vitest + Supertest against a real Postgres database; GitHub Actions CI |

## Run it locally

You need **Node 22** and **PostgreSQL** (e.g. `brew install postgresql@16 && brew services start postgresql@16`, or a free [Neon](https://neon.tech) database).

```bash
npm install

# 1. Configure the server
cp server/.env.example server/.env
#    then edit server/.env: set DATABASE_URL and JWT_SECRET

# 2. Create the database and tables
createdb codeatlas            # skip if using Neon
npm run db:migrate

# 3. (Optional) demo account with sample data: demo@codeatlas.dev / password123
npm run db:seed -w server

# 4. Start the API (port 4000) and website (port 5173)
npm run dev
```

Open http://localhost:5173.

### Check the LeetCode connection

LeetCode has no official API; CodeAtlas uses the public GraphQL endpoint its website uses. To confirm it still answers the way we expect:

```bash
npm run lc:check -w server -- <your-leetcode-username>
```

### Tests

```bash
createdb codeatlas_test
npm test          # server tests (uses codeatlas_test, or TEST_DATABASE_URL)
npm run typecheck
```

### Google login (optional)

Create an OAuth client in Google Cloud → Credentials. Authorized redirect URI: `http://localhost:5173/api/auth/google/callback`. Put the ID and secret in `server/.env`. The button appears automatically once they're set.

## Project structure

```
server/
  src/db/schema.ts        database tables (Drizzle)
  src/routes/             auth, leetcode, problems, stats
  src/services/leetcode.ts  the only code that talks to LeetCode
  src/services/sync.ts    pulls public LeetCode data into the database
  src/services/stats.ts   dashboard numbers, streaks, heatmap
  drizzle/                SQL migrations (generate with `npm run db:generate`)
  test/                   API + unit tests
web/
  src/pages/              Login, Signup, Connect, Dashboard, Problems, Settings
  src/components/         layout, charts, shared UI
```

## How the data works

- **LeetCode totals** come from your LeetCode profile, so they include problems solved before you joined CodeAtlas.
- **Problems logged by hand** from other platforms are added on top.
- **Individual problems**: LeetCode only shares the last ~20 accepted problems publicly, so the list grows from the day you connect. The Chrome extension (phase 2) will import your full history.
- **Days** are UTC calendar days, the same as LeetCode's own calendar.

## Deploying (planned)

- Database: Neon (set `DATABASE_URL`, run `npm run db:migrate:prod -w server` after building)
- API: Render web service — build `npm ci && npm run build -w server`, start `npm start -w server`
- Website: Vercel, root `web/`. Edit `web/vercel.json` to point `/api` at your Render URL so the login cookie stays first-party.

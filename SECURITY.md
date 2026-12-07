# Security

## Reporting a problem

If you find a security issue, please **don't open a public issue**. Use GitHub's private [**Report a vulnerability**](https://github.com/Hemant-Mhalsekar/CodeAtlas-DSA-Tracker-and-Notes/security/advisories/new) form instead, with steps to reproduce. I'll reply as soon as I can.

## How CodeAtlas protects your account

**Your LeetCode account**
- CodeAtlas only reads your *public* LeetCode profile. It never asks for your LeetCode password or session cookie.
- The Chrome extension reads your solved list inside your own browser. Your LeetCode cookies never leave it.
- A LeetCode username only counts as verified after you put a one-time code in your LeetCode profile. A username sent by the extension is linked but never treated as proof.

**Sign-in and sessions**
- Passwords are hashed with bcrypt. Sessions are signed tokens (HS256) in an `httpOnly`, `Secure`, `SameSite=Lax` cookie that page scripts can't read.
- Google sign-in uses an OAuth `state` check and only accepts Google-verified email addresses.
- **Settings → Security** has *Log out everywhere* (invalidates every existing session) and *Delete account* (removes everything, immediately).
- Login, sign-up, LeetCode linking, the demo and the API as a whole are rate limited.

**Your data**
- Every request that touches a problem, note, plan, goal, challenge or mock interview checks that it belongs to you.
- Notes are rendered without HTML, and links only open `http(s)` addresses, so note text can't run scripts.
- Shared notes are private by default. Friends-only notes need a logged-in friend, and public links can be turned off at any time.
- Problem details sent by users are cleaned, and LeetCode problems first seen through an import are re-checked against LeetCode.

**The Chrome extension**
- It talks only to leetcode.com and the CodeAtlas site. Release builds don't trust `localhost`.
- Its connection token is revocable, stored only as a hash on the server, and limited to the extension's own routes plus saving a quick note. It can't read your notes, change sharing or touch your account.
- Messages inside the extension are only accepted from the part that should send them, and the note box on LeetCode is a closed Shadow DOM.

**The website and API**
- Strict security headers: a Content Security Policy (no inline or third-party scripts), no framing, `nosniff`, HSTS, and a tight Permissions Policy (microphone only for voice notes).
- Push notifications are only sent to real browser push services.
- Scheduled jobs use a shared secret compared in constant time. Secrets live in the hosting providers' settings, never in the repository.

## Known limits

- Leaderboards include problems people log by hand (and through the extension) as well as LeetCode's own numbers, so they're partly on the honour system. Only verified LeetCode accounts appear on the global board.
- The free Render plan sleeps when idle, so the first request after a while can be slow.

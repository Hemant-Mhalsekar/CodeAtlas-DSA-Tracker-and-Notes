# Chrome Web Store listing

Everything the Web Store dashboard asks for, ready to paste. Upload
`codeatlas-extension-store.zip`, built with `npm run zip:store -w extension`. Don't load that zip unpacked: it has no fixed key.
Images are in `extension/store/`.

## Store listing

**Name:** CodeAtlas — LeetCode Tracker & Notes

**Summary (132 characters max):**
Track LeetCode progress in CodeAtlas: import your history, note every Accepted solve, and see your notes on problem pages.

**Category:** Education (or Productivity) · **Language:** English

**Description:**

CodeAtlas turns your LeetCode practice into a plan you can follow: notes, spaced revision, a skill map, goals, friends and more. This extension connects LeetCode to your CodeAtlas account.

• Import your full history: every problem you've solved, with dates, in one click (LeetCode's public profile only shows the last 20).
• Never lose a solve: each new Accepted submission is saved to CodeAtlas automatically.
• Note while it's fresh: a small box opens after Accepted for the approach, the trick or what tripped you up. Pick patterns, mark it for revision, and preview Markdown.
• See your notes later: a CodeAtlas button on every problem page shows when you solved it, when it's due for revision, and your note.
• Keep your solution: optionally save the code of each Accepted submission to the note (off by default).
• Today at a glance: solves today, your streak, revisions due and today's plan, right in the popup.

Free, no ads, open source: https://github.com/Hemant-Mhalsekar/CodeAtlas-DSA-Tracker-and-Notes
You need a free CodeAtlas account: https://codeatlas-dsa-tracker-and-notes.vercel.app
Not affiliated with LeetCode.

**Images** (`extension/store/`):
- Icon 128×128: `static/icons/icon128.png`
- Screenshots 1280×800: `screenshot-1-note.png`, `screenshot-2-popup.png`, `screenshot-3-problem.png`
- Small promo tile 440×280: `promo-small.png`

## Privacy practices

**Single purpose:** Sync the user's LeetCode practice (solved problems and notes) with their CodeAtlas account.

**Permission justifications:**
- `storage`: keeps the connection token, the user's CodeAtlas username, import progress and settings on the device.
- Host `https://leetcode.com/*`: reads the signed-in user's solved problems through LeetCode's own pages and API (same session the user is logged in with), detects Accepted results, and shows the note box and CodeAtlas button on problem pages.
- Host `https://codeatlas-dsa-tracker-and-notes.vercel.app/*`: lets the CodeAtlas website hand the extension a connection token, and sends solves and notes to the user's account.

**Remote code:** No. All code ships in the package.

**Data usage (tick these):**
- Personally identifiable information: yes (CodeAtlas username; LeetCode username).
- Website content: yes (titles, difficulty, tags and solve dates of the user's solved LeetCode problems; the notes they type; and, only when the user turns on "Save my accepted code" or presses "Import my accepted code", the code of their own Accepted submissions).
- Not collected: health, financial, authentication info (the extension never reads LeetCode passwords or cookies), personal communications, location, web history, user activity outside leetcode.com.

**Certify:** data isn't sold, isn't used for unrelated purposes, isn't used for creditworthiness.

**Privacy policy URL:** https://codeatlas-dsa-tracker-and-notes.vercel.app/privacy

## Publishing steps

1. Register at https://chrome.google.com/webstore/devconsole (one-time $5 fee).
2. **New item** → upload `codeatlas-extension-store.zip`.
3. Fill in the listing, privacy and distribution tabs from this file. Visibility: Public (or Unlisted to start).
4. Submit for review (usually a few days).
5. After approval: **Package → View public key**. Put that key (the part between the BEGIN/END lines, on one line) into `extension/public-key.txt` and release a new version. GitHub copies then share the store ID. That changes their ID once, so anyone on a GitHub copy reinstalls and reconnects one last time (or simply moves to the store version).

Store installs update automatically, and the update alert in the popup only shows for GitHub copies.

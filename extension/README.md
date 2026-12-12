# CodeAtlas Chrome extension

Connects LeetCode to CodeAtlas. Manifest V3, TypeScript, built with esbuild.

- **Import history:** every problem you've ever solved, with dates.
- **Note on Accepted:** each new Accepted is saved automatically, and a small box opens for the status (solved / needs revision / hard concept), a note (Markdown, with preview) and patterns.
- **Notes on problem pages:** a CodeAtlas button on LeetCode problems shows when you solved it, when it's due for revision, and your note. It can be turned off in the popup.
- **Save your code (optional):** turn on "Save my accepted code" in the popup and each Accepted solution is stored in the problem's note. It never overwrites code you already keep there; the note box offers to replace it instead. **Import my accepted code** in the popup does the same for your whole history at once.
- **Popup:** the problem you're on, solves today, streak, revisions due and what's left of today's plan. Import, settings and the account are behind the gear.
- **Update alerts:** copies installed from GitHub show a badge and a note in the popup when a new version is out.

## Install

1. Download `codeatlas-extension.zip` from the [latest release](https://github.com/Hemant-Mhalsekar/CodeAtlas-DSA-Tracker-and-Notes/releases/latest) and unzip it into a folder you'll keep.
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and pick that folder.
3. In CodeAtlas, go to **Settings → Connect extension**.
4. Click the CodeAtlas icon in Chrome's toolbar and press **Import history**.

## Update

Every GitHub build has the same extension ID (from the fixed key in `public-key.txt`), so a new version replaces the old one and you stay connected. Unzip the new version into the same folder and press **Reload CodeAtlas** in the popup, or use **Load unpacked** on the new folder. Versions before 0.2.0 had no fixed ID: remove them once.

## How it works

- The website gives the extension a revocable token. Only a hash of it is stored on the server, and you can disconnect it from Settings.
- On leetcode.com, the extension reads your solved list and submission dates using your own logged-in session. It's read-only: nothing is sent to LeetCode, and your LeetCode cookies never leave your browser.
- LeetCode's internal API changes from time to time, so the importer tries several methods in order.

## Develop

```bash
npm run watch -w extension     # rebuilds extension/dist on change
```

Load `extension/dist` as an unpacked extension and reload it after changes. Watch mode also trusts the local site at `http://localhost:5173`; for a one-off local build use `CODEATLAS_DEV=1 npm run build -w extension`. Release builds only trust the live site. `CODEATLAS_TEST=1` opens the note box's shadow root so automated UI tests can reach it; never ship that build.

## Release

Bump the version in `extension/package.json` (and add a line to `WHATS_NEW` in `src/shared.ts`), then push a tag like `extension-v0.2.0`. The release workflow attaches `codeatlas-extension.zip` to a GitHub release. The Web Store upload is built by hand with `npm run zip:store -w extension`; it has no fixed key, so never load it unpacked. Store listing text, permission notes and images: [STORE.md](STORE.md) and `store/`.

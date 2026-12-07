# CodeAtlas Chrome extension

Imports every problem you've ever solved on LeetCode (with first-accepted dates) and saves each new **Accepted** to CodeAtlas with a quick note and status. Manifest V3, TypeScript, built with esbuild.

## Install

1. Download `codeatlas-extension.zip` from the [latest release](https://github.com/Hemant-Mhalsekar/CodeAtlas-DSA-Tracker-and-Notes/releases/latest) and unzip it.
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked**, and pick the unzipped folder.
3. In CodeAtlas, go to **Settings → Connect extension**.
4. Click the CodeAtlas icon in Chrome's toolbar and press **Import history**.

## How it works

- The website gives the extension a revocable token. Only a hash of it is stored on the server, and you can disconnect it from Settings.
- On leetcode.com, the extension reads your solved list and submission dates using your own logged-in session. It's read-only: nothing is sent to LeetCode, and your LeetCode cookies never leave your browser.
- LeetCode's internal API changes from time to time, so the importer tries several methods in order.

## Develop

```bash
npm run watch -w extension     # rebuilds extension/dist on change
```

Load `extension/dist` as an unpacked extension and reload it after changes. Watch mode also trusts the local site at `http://localhost:5173`; for a one-off local build use `CODEATLAS_DEV=1 npm run build -w extension`. Release builds only trust the live site.

## Release

Bump the version in `extension/package.json`, then push a tag like `extension-v0.1.1`. The release workflow builds the zip and attaches it to a GitHub release.

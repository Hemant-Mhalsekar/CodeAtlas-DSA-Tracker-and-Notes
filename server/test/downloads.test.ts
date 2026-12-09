import { describe, expect, it } from "vitest";
import { latestAppRelease } from "../src/routes/downloads.js";

const rel = (tag: string, extra: object = {}) => ({
  tag_name: tag,
  html_url: `https://github.com/x/releases/${tag}`,
  assets: [{ name: tag.startsWith("app") ? "codeatlas.apk" : "codeatlas-extension.zip", browser_download_url: `https://dl/${tag}` }],
  ...extra,
});

describe("latestAppRelease", () => {
  it("picks the newest app release and ignores extension releases", () => {
    const latest = latestAppRelease([rel("extension-v0.4.0"), rel("app-v1.0.0"), rel("app-v1.2.0"), rel("app-v1.10.0"), rel("app-v2.0.0", { prerelease: true })]);
    expect(latest).toEqual({ version: "1.10.0", downloadUrl: "https://dl/app-v1.10.0", notesUrl: "https://github.com/x/releases/app-v1.10.0" });
  });

  it("skips releases without the APK and returns null when there are none", () => {
    expect(latestAppRelease([rel("extension-v0.4.0"), { tag_name: "app-v1.0.0", assets: [] }])).toBeNull();
  });
});

describe("appVersionsFromRefs", () => {
  it("reads app tags from a git refs listing, newest first", async () => {
    const { appVersionsFromRefs } = await import("../src/routes/downloads.js");
    const refs = [
      "001e# service=git-upload-pack",
      "003f94e1e3f1 refs/heads/main",
      "003f94e1e3f1 refs/tags/app-v1.0.0",
      "003f0089edf7 refs/tags/app-v1.10.0",
      "003f344f6c99 refs/tags/app-v1.2.0",
      "003f344f6c99 refs/tags/app-v1.2.0^{}",
      "003f11111111 refs/tags/extension-v0.4.0",
      "003f22222222 refs/tags/app-v2.0.0-beta",
    ].join("\n");
    expect(appVersionsFromRefs(refs)).toEqual(["1.10.0", "1.2.0", "1.0.0"]);
  });
});

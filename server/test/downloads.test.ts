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

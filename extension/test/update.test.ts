import { describe, expect, it } from "vitest";
import { compareVersions, latestExtensionRelease, problemSlugFromPath } from "../src/shared";
import { renderMarkdown } from "../src/markdown";
import { suggestPatterns } from "../src/leetcode/overlay";

describe("versions", () => {
  it("compares numerically", () => {
    expect(compareVersions("0.2.0", "0.1.1")).toBe(1);
    expect(compareVersions("0.1.10", "0.1.9")).toBe(1);
    expect(compareVersions("0.1.1", "0.1.1")).toBe(0);
    expect(compareVersions("0.1", "0.1.0")).toBe(0);
    expect(compareVersions("1.0.0", "1.0.1")).toBe(-1);
  });

  it("picks the newest published extension release", () => {
    const zip = (v: string) => [{ name: "codeatlas-extension.zip", browser_download_url: `https://x/${v}.zip` }];
    const best = latestExtensionRelease([
      { tag_name: "extension-v0.1.1", assets: zip("0.1.1"), html_url: "https://r/0.1.1" },
      { tag_name: "extension-v0.3.0", draft: true, assets: zip("0.3.0") },
      { tag_name: "extension-v0.2.5", prerelease: true, assets: zip("0.2.5") },
      { tag_name: "v9.9.9" },
      { tag_name: "extension-v0.2.0", assets: zip("0.2.0"), html_url: "https://r/0.2.0" },
    ]);
    expect(best).toEqual({ version: "0.2.0", downloadUrl: "https://x/0.2.0.zip", notesUrl: "https://r/0.2.0" });
    expect(latestExtensionRelease([])).toBeNull();
  });

  it("still reads problem slugs", () => {
    expect(problemSlugFromPath("/problems/two-sum/description/")).toBe("two-sum");
  });
});

describe("note preview", () => {
  it("renders the supported Markdown", () => {
    const html = renderMarkdown("Use a **hash map**, then `O(n)`.\n\n- one\n- two\n\n```python\nfor x in y: pass\n```");
    expect(html).toContain("<strong>hash map</strong>");
    expect(html).toContain("<code>O(n)</code>");
    expect(html).toContain("<ul><li>one</li><li>two</li></ul>");
    expect(html).toMatch(/^.*<pre class="hl"><code>.*for.*<\/code><\/pre>$/s);
    expect(html).toContain('<span class="token keyword">for</span>');
  });

  it("highlights code fences without letting code become HTML", () => {
    const html = renderMarkdown("```java\nString s = \"<img src=x onerror=alert(1)>\";\n```");
    expect(html).toContain('class="token');
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
  });

  it("never lets note text become HTML", () => {
    const html = renderMarkdown('<img src=x onerror=alert(1)> [x](javascript:alert(1)) [ok](https://a.dev/"onmouseover=1)');
    expect(html).not.toContain("<img");
    expect(html).not.toContain('href="javascript');
    expect(html).not.toMatch(/href="[^"]*"onmouseover/);
    expect(html).toContain("&lt;img");
  });
});

describe("pattern suggestions", () => {
  it("puts the user's patterns first, then tags, without duplicates", () => {
    const s = suggestPatterns(["Sliding Window"], ["Hash Table", "sliding window", "String"]);
    expect(s.slice(0, 3)).toEqual(["Sliding Window", "Hash Table", "String"]);
    expect(s.length).toBe(10);
    expect(new Set(s.map((x) => x.toLowerCase())).size).toBe(s.length);
  });
});

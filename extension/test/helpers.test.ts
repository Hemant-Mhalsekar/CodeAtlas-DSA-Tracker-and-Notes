import { describe, expect, it } from "vitest";
import { toDifficulty, toMillis } from "../src/shared";
import { isAcceptedText, problemSlugFromPath } from "../src/leetcode/capture";

describe("LeetCode value parsing", () => {
  it("normalises difficulty from names and REST levels", () => {
    expect(toDifficulty("Easy")).toBe("EASY");
    expect(toDifficulty("MEDIUM")).toBe("MEDIUM");
    expect(toDifficulty(3)).toBe("HARD");
    expect(toDifficulty(2)).toBe("MEDIUM");
    expect(toDifficulty(undefined)).toBe("EASY");
  });

  it("turns LeetCode timestamps into milliseconds", () => {
    expect(toMillis("1700000000")).toBe(1700000000000);
    expect(toMillis(1700000000)).toBe(1700000000000);
    expect(toMillis(1700000000123)).toBe(1700000000123);
    expect(toMillis("2024-03-04T05:06:07Z")).toBe(Date.UTC(2024, 2, 4, 5, 6, 7));
    expect(toMillis(null)).toBeNull();
    expect(toMillis("")).toBeNull();
    expect(toMillis("not a date")).toBeNull();
  });
});

describe("Accepted detection", () => {
  it("reads the problem slug from LeetCode URLs", () => {
    expect(problemSlugFromPath("/problems/two-sum/")).toBe("two-sum");
    expect(problemSlugFromPath("/problems/two-sum/submissions/1234567/")).toBe("two-sum");
    expect(problemSlugFromPath("/problems/lru-cache/description/")).toBe("lru-cache");
    expect(problemSlugFromPath("/problemset/")).toBeNull();
    expect(problemSlugFromPath("/u/hemant/")).toBeNull();
  });

  it("only treats a real Accepted result as accepted", () => {
    expect(isAcceptedText("Accepted")).toBe(true);
    expect(isAcceptedText(" Accepted 63 / 63 testcases passed")).toBe(true);
    expect(isAcceptedText("Wrong Answer")).toBe(false);
    expect(isAcceptedText("Not Accepted")).toBe(false);
    expect(isAcceptedText(null)).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { addDays, calendarToDays, computeStreaks, startOfWeek } from "../src/services/streaks.js";

const days = (...list: string[]) => new Map(list.map((d) => [d, 1]));

describe("computeStreaks", () => {
  it("counts a streak that includes today", () => {
    expect(computeStreaks(days("2026-12-02", "2026-12-03", "2026-12-04"), "2026-12-04")).toEqual({ current: 3, longest: 3, activeDays: 3 });
  });

  it("keeps the streak alive when today has no solve yet", () => {
    expect(computeStreaks(days("2026-12-02", "2026-12-03"), "2026-12-04").current).toBe(2);
  });

  it("breaks the streak after a missed day", () => {
    expect(computeStreaks(days("2026-12-01", "2026-12-02"), "2026-12-04").current).toBe(0);
  });

  it("finds the longest run across gaps and month boundaries", () => {
    const s = computeStreaks(days("2026-10-30", "2026-10-31", "2026-11-01", "2026-11-02", "2026-11-10", "2026-12-04"), "2026-12-04");
    expect(s).toEqual({ current: 1, longest: 4, activeDays: 6 });
  });

  it("ignores zero-count days", () => {
    const m = new Map([["2026-12-03", 0], ["2026-12-04", 2]]);
    expect(computeStreaks(m, "2026-12-04")).toEqual({ current: 1, longest: 1, activeDays: 1 });
  });
});

describe("date helpers", () => {
  it("maps LeetCode calendar timestamps to UTC days", () => {
    expect([...calendarToDays({ "1796342400": 3 })]).toEqual([["2026-12-04", 3]]);
  });

  it("finds Monday of the week", () => {
    expect(startOfWeek("2026-12-04")).toBe("2026-11-30"); // Friday -> Monday
    expect(startOfWeek("2026-12-06")).toBe("2026-11-30"); // Sunday -> Monday
    expect(startOfWeek("2026-11-30")).toBe("2026-11-30");
    expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
  });
});

import { beforeEach, describe, expect, it } from "vitest";
import { levelFor, NEETCODE, topicsForProblem } from "../src/services/learn.js";
import { TOPICS } from "../src/data/topics.js";
import { installFakeLeetCode, resetDb, signedInAgent } from "./helpers.js";

describe("topic rules", () => {
  it("has the NeetCode data and a pattern for every topic", () => {
    expect(NEETCODE.filter((p) => p.blind75)).toHaveLength(75);
    expect(NEETCODE.filter((p) => p.nc150)).toHaveLength(150);
    for (const t of TOPICS) expect(NEETCODE.some((p) => p.pattern === t.pattern)).toBe(true);
    for (const t of TOPICS) for (const p of t.prereqs) expect(TOPICS.some((x) => x.id === p)).toBe(true);
  });

  it("maps problems to topics by NeetCode pattern, else by tags", () => {
    expect(topicsForProblem("two-sum", []).map((t) => t.id)).toEqual(["arrays-hashing"]);
    expect(topicsForProblem("other-aggressive-cows", ["Binary Search", "Array"]).map((t) => t.id)).toEqual(["binary-search"]);
    expect(topicsForProblem("other-x", ["Array"]).map((t) => t.id)).toEqual(["arrays-hashing"]);
    expect(topicsForProblem("other-y", [], ["Sliding Window"]).map((t) => t.id)).toEqual(["sliding-window"]);
  });

  it("levels", () => {
    expect(levelFor(0, 6, false)).toBe("locked");
    expect(levelFor(0, 6, true)).toBe("ready");
    expect(levelFor(2, 6, true)).toBe("learning");
    expect(levelFor(4, 6, false)).toBe("strong");
  });
});

describe("learn API", () => {
  beforeEach(async () => {
    await resetDb();
    const lc = installFakeLeetCode();
    lc.questions["two-sum"] = { frontendId: "1", title: "Two Sum", slug: "two-sum", difficulty: "EASY", tags: ["Array", "Hash Table"] };
    lc.questions["valid-anagram"] = { frontendId: "242", title: "Valid Anagram", slug: "valid-anagram", difficulty: "EASY", tags: ["Hash Table"] };
  });

  it("skill map, sheets and discover reflect solved problems", async () => {
    const a = await signedInAgent();
    await a.post("/api/problems").send({ leetcode: "two-sum" }).expect(201);
    await a.post("/api/problems").send({ leetcode: "valid-anagram" }).expect(201);

    const skills = (await a.get("/api/learn/skills").expect(200)).body;
    const ah = skills.topics.find((t: { id: string }) => t.id === "arrays-hashing");
    expect(ah).toMatchObject({ solved: 2, total: 9, level: "learning" });
    expect(ah.recommended.every((p: { solved: boolean }) => !p.solved)).toBe(true);
    expect(ah.resources[0].url).toMatch(/^https:\/\/www\.youtube\.com\/watch\?v=/);
    expect(skills.topics.find((t: { id: string }) => t.id === "two-pointers").level).toBe("ready");
    expect(skills.topics.find((t: { id: string }) => t.id === "trees").level).toBe("locked");

    const sheets = (await a.get("/api/learn/sheets").expect(200)).body.sheets;
    expect(sheets.map((s: { id: string; solved: number; total: number }) => [s.id, s.solved, s.total])).toEqual([["blind-75", 2, 75], ["neetcode-150", 2, 150]]);

    const blind = (await a.get("/api/learn/sheets/blind-75").expect(200)).body;
    expect(blind.groups[0].pattern).toBe("Arrays & Hashing");
    expect(blind.groups[0].problems.find((p: { slug: string }) => p.slug === "two-sum")).toMatchObject({ solved: true });
    await a.get("/api/learn/sheets/nope").expect(404);

    const d = (await a.get("/api/learn/discover").expect(200)).body;
    expect(d.weak.length).toBeGreaterThan(0);
    expect(d.weak.every((p: { slug: string }) => !["two-sum", "valid-anagram"].includes(p.slug))).toBe(true);
    expect(d.explore.map((t: { id: string }) => t.id)).toContain("two-pointers");
    expect(d.sheetNext).toHaveLength(2);

    const list = (await a.get("/api/problems").expect(200)).body.items;
    const learn = (await a.get(`/api/learn/problems/${list.find((i: { problem: { slug: string } }) => i.problem.slug === "two-sum").id}`).expect(200)).body;
    expect(learn.video.url).toMatch(/youtube\.com\/watch/);
    expect(learn.inSheets.map((s: { id: string }) => s.id)).toEqual(["blind-75", "neetcode-150"]);
    expect(learn.links[0].url).toBe("https://leetcode.com/problems/two-sum/editorial/");
  });
});

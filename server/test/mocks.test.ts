import { beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "../src/db/index.js";
import { mockInterviews, problems, userProblems, users, type MockProblem } from "../src/db/schema.js";
import { pickProblems, scoreMock } from "../src/services/mocks.js";
import { NEETCODE } from "../src/services/learn.js";
import { installFakeLeetCode, resetDb, signedInAgent } from "./helpers.js";

beforeEach(async () => {
  await resetDb();
  installFakeLeetCode();
});

const uid = async (u: string) => (await db.query.users.findFirst({ where: eq(users.username, u) }))!.id;

describe("mock interviews", () => {
  it("start → mark problems → finish with a score; one active at a time", async () => {
    const a = await signedInAgent("alice");
    const m = (await a.post("/api/mocks").send({ minutes: 60, count: 2, level: "MEDIUM_HARD", topics: ["graphs"] }).expect(201)).body;
    expect(m.status).toBe("ACTIVE");
    expect(m.problems.map((p: { difficulty: string }) => p.difficulty)).toEqual(["MEDIUM", "HARD"]);
    expect(m.problems.every((p: { topic: string; outcome: string; url: string }) => p.topic === "Graphs" && p.outcome === "PENDING" && p.url.startsWith("https://leetcode.com/problems/"))).toBe(true);
    expect(Date.parse(m.endsAt) - Date.parse(m.startedAt)).toBe(60 * 60e3);
    expect((await a.post("/api/mocks").send({ minutes: 45, count: 1, level: "MEDIUM" }).expect(409)).body.code).toBe("mock_active");
    expect((await a.get("/api/mocks").expect(200)).body.active.id).toBe(m.id);

    const after = (await a.patch(`/api/mocks/${m.id}/problems/0`).send({ outcome: "SOLVED", notes: "BFS from every ocean cell" }).expect(200)).body;
    expect(after.problems[0]).toMatchObject({ outcome: "SOLVED", notes: "BFS from every ocean cell" });
    expect(after.problems[0].doneAtSec).toBeGreaterThanOrEqual(0);
    await a.patch(`/api/mocks/${m.id}/problems/5`).send({ outcome: "SOLVED" }).expect(404);

    // problem 2 left unmarked → counts as not solved
    const done = (await a.post(`/api/mocks/${m.id}/finish`).send({ ratings: { problemSolving: 4, communication: 3, code: 4, complexity: 5 }, reflection: "Rushed the Hard one." }).expect(200)).body;
    expect(done.status).toBe("FINISHED");
    expect(done.problems[1].outcome).toBe("UNSOLVED");
    expect(done.score).toBe(Math.round(0.5 * 60 + (16 / 20) * 40)); // 62
    await a.patch(`/api/mocks/${m.id}/problems/1`).send({ outcome: "SOLVED" }).expect(400);
    await a.post(`/api/mocks/${m.id}/finish`).send({ ratings: { problemSolving: 4, communication: 3, code: 4, complexity: 5 } }).expect(400);

    const list = (await a.get("/api/mocks").expect(200)).body;
    expect(list.active).toBeNull();
    expect(list.history).toHaveLength(1);
    expect(list.stats).toMatchObject({ count: 1, avgScore: 62, bestScore: 62 });
    expect(list.stats.byDifficulty.find((d: { difficulty: string }) => d.difficulty === "HARD")).toMatchObject({ attempted: 1, solved: 0 });
    expect(list.stats.weakTopics[0]).toMatchObject({ topic: "Graphs", missed: 1, total: 2 });

    // others can't see it; the owner can delete it
    const b = await signedInAgent("bob");
    await b.get(`/api/mocks/${m.id}`).expect(404);
    await a.delete(`/api/mocks/${m.id}`).expect(200);
    expect((await a.get("/api/mocks")).body.history).toEqual([]);
  });

  it("skips solved and recently used problems when it can", async () => {
    await signedInAgent("alice");
    const me = await uid("alice");
    const graphsMedium = NEETCODE.filter((p) => p.pattern === "Graphs" && p.difficulty === "MEDIUM" && !p.premium);
    // solve all but one graphs medium
    const keep = graphsMedium[0];
    for (const p of graphsMedium.slice(1)) {
      const [row] = await db.insert(problems).values({ slug: p.slug, title: p.title, difficulty: p.difficulty, tags: [] }).returning();
      await db.insert(userProblems).values({ userId: me, problemId: row.id, solvedAt: new Date() });
    }
    const first = await pickProblems(me, "MEDIUM", 1, ["graphs"], false);
    expect(first[0].slug).toBe(keep.slug);
    // once used in a mock, the next pick falls back to a solved graphs problem rather than repeating it
    await db.insert(mockInterviews).values({ userId: me, minutes: 45, level: "MEDIUM", problems: first });
    const second = await pickProblems(me, "MEDIUM", 1, ["graphs"], false);
    expect(second[0].slug).not.toBe(keep.slug);
    expect(second[0].topic).toBe("Graphs");
    // three different problems, never the same one twice
    const three = await pickProblems(me, "MEDIUM", 3, [], true);
    expect(new Set(three.map((p) => p.slug)).size).toBe(3);
  });

  it("scores outcomes (60%) and the self-review (40%)", () => {
    const p = (outcome: MockProblem["outcome"]): MockProblem => ({ slug: "x", title: "x", difficulty: "MEDIUM", topic: "t", outcome, doneAtSec: null, notes: "" });
    const five = { problemSolving: 5, communication: 5, code: 5, complexity: 5 };
    const one = { problemSolving: 1, communication: 1, code: 1, complexity: 1 };
    expect(scoreMock([p("SOLVED"), p("SOLVED")], five)).toBe(100);
    expect(scoreMock([p("UNSOLVED")], one)).toBe(8);
    expect(scoreMock([p("SOLVED"), p("PARTIAL"), p("UNSOLVED")], five)).toBe(70);
  });
});

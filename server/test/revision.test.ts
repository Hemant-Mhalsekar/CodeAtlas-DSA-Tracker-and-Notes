import { beforeEach, describe, expect, it } from "vitest";
import { nextStep, previewIntervals, schedule } from "../src/services/revision.js";
import { installFakeLeetCode, resetDb, signedInAgent } from "./helpers.js";

describe("spaced repetition rules", () => {
  it("moves along the interval ladder", () => {
    expect(nextStep(0, "OK")).toBe(1);
    expect(nextStep(0, "EASY")).toBe(2);
    expect(nextStep(4, "HARD")).toBe(0);
    expect(nextStep(6, "EASY")).toBe(6); // capped at the top
    expect(nextStep(-3, "OK")).toBe(1); // bad input is clamped
  });

  it("schedules the next review from the new step", () => {
    const now = new Date("2026-12-05T10:00:00Z");
    expect(schedule(0, "OK", now)).toEqual({ step: 1, intervalDays: 3, nextReviewAt: new Date("2026-12-08T10:00:00Z") });
    expect(schedule(2, "HARD", now).nextReviewAt).toEqual(new Date("2026-12-06T10:00:00Z"));
    expect(previewIntervals(0)).toEqual({ HARD: 1, OK: 3, EASY: 7 });
    expect(previewIntervals(5)).toEqual({ HARD: 1, OK: 120, EASY: 120 });
  });
});

describe("notes, mistakes and revision API", () => {
  beforeEach(async () => {
    await resetDb();
    installFakeLeetCode();
  });

  async function withProblem() {
    const agent = await signedInAgent();
    const { body } = await agent.post("/api/problems").send({ title: "Longest Substring", difficulty: "MEDIUM", tags: ["Sliding Window"] }).expect(201);
    return { agent, id: body.id as string };
  }

  it("saves the structured note by merging fields, and searches inside it", async () => {
    const { agent, id } = await withProblem();
    await agent.patch(`/api/problems/${id}`).send({ note: { approach: "Sliding window with a last-seen map", timeComplexity: "O(n)" } }).expect(200);
    const res = await agent.patch(`/api/problems/${id}`).send({ note: { pitfalls: "Use max() when jumping left", timeComplexity: "" } }).expect(200);
    expect(res.body.note).toEqual({ approach: "Sliding window with a last-seen map", pitfalls: "Use max() when jumping left" });

    expect((await agent.get("/api/problems?q=last-seen").expect(200)).body.total).toBe(1);
    expect((await agent.get("/api/problems?hasNotes=true").expect(200)).body.total).toBe(1);

    const bad = await agent.patch(`/api/problems/${id}`).send({ note: { notAField: "x" } });
    expect(bad.status).toBe(400);
  });

  it("stores mistake tags, filters by them and counts them on the dashboard", async () => {
    const { agent, id } = await withProblem();
    const other = (await agent.post("/api/problems").send({ title: "Two Sum", difficulty: "EASY" }).expect(201)).body.id;
    await agent.patch(`/api/problems/${id}`).send({ mistakes: ["Off-by-one", "TLE", "Off-by-one"] }).expect(200);
    await agent.patch(`/api/problems/${other}`).send({ mistakes: ["Off-by-one"] }).expect(200);

    const list = (await agent.get("/api/problems?mistake=TLE").expect(200)).body;
    expect(list.total).toBe(1);
    expect(list.mistakes).toEqual(["Off-by-one", "TLE"]);
    const dash = (await agent.get("/api/stats/dashboard").expect(200)).body;
    expect(dash.mistakes).toEqual([{ tag: "Off-by-one", count: 2 }, { tag: "TLE", count: 1 }]);
    expect(dash.notesCount).toBe(0);
  });

  it("queues a problem when it's marked for revision, and reviews move it along", async () => {
    const { agent, id } = await withProblem();
    expect((await agent.get("/api/revision/queue").expect(200)).body.due).toHaveLength(0);

    await agent.patch(`/api/problems/${id}`).send({ status: "NEED_REVISION" }).expect(200);
    const queue = (await agent.get("/api/revision/queue").expect(200)).body;
    expect(queue.due).toHaveLength(1);
    expect(queue.due[0].intervals).toEqual({ HARD: 1, OK: 3, EASY: 7 });
    expect((await agent.get("/api/stats/dashboard").expect(200)).body.revision.dueCount).toBe(1);

    const reviewed = (await agent.post(`/api/revision/${id}/review`).send({ rating: "EASY" }).expect(200)).body;
    expect(reviewed).toMatchObject({ intervalDays: 7, confidence: 2, reviewCount: 1, status: "SOLVED" });
    expect(new Date(reviewed.nextReviewAt).getTime()).toBeGreaterThan(Date.now() + 6.9 * 864e5);

    const after = (await agent.get("/api/revision/queue").expect(200)).body;
    expect(after.due).toHaveLength(0);
    expect(after.reviewedToday).toBe(1);
    expect(after.upcoming).toHaveLength(1);

    const detail = (await agent.get(`/api/problems/${id}`).expect(200)).body;
    expect(detail.reviews).toHaveLength(1);
    expect(detail.reviews[0]).toMatchObject({ rating: "EASY", intervalDays: 7 });
    expect(detail.intervals).toEqual({ HARD: 1, OK: 14, EASY: 30 });
  });

  it("a hard recall flags the problem and brings it back tomorrow", async () => {
    const { agent, id } = await withProblem();
    await agent.post(`/api/revision/${id}/schedule`).send({}).expect(200);
    const r = (await agent.post(`/api/revision/${id}/review`).send({ rating: "HARD" }).expect(200)).body;
    expect(r).toMatchObject({ intervalDays: 1, confidence: 0, status: "NEED_REVISION" });
  });

  it("can schedule for later and remove from the queue", async () => {
    const { agent, id } = await withProblem();
    const later = (await agent.post(`/api/revision/${id}/schedule`).send({ inDays: 5 }).expect(200)).body;
    expect(new Date(later.nextReviewAt).getTime()).toBeGreaterThan(Date.now() + 4.9 * 864e5);
    expect((await agent.get("/api/problems?due=true").expect(200)).body.total).toBe(0);
    const removed = (await agent.delete(`/api/revision/${id}`).expect(200)).body;
    expect(removed.nextReviewAt).toBeNull();
    await agent.post(`/api/revision/${id}/review`).send({ rating: "MAYBE" }).expect(400);
  });

  it("keeps other users out", async () => {
    const { id } = await withProblem();
    const bob = await signedInAgent("bob");
    await bob.post(`/api/revision/${id}/review`).send({ rating: "OK" }).expect(404);
    await bob.post(`/api/revision/${id}/schedule`).send({}).expect(404);
  });
});

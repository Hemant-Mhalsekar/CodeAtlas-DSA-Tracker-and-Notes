import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { app, installFakeLeetCode, resetDb, signedInAgent } from "./helpers.js";

beforeEach(async () => {
  await resetDb();
  installFakeLeetCode();
});

describe("flashcard decks", () => {
  it("groups your problems into decks and serves cards for each", async () => {
    const agent = await signedInAgent("hemant");
    const a = (await agent.post("/api/problems").send({ title: "Ring sum", difficulty: "EASY", source: "OTHER", notes: "use a hash map" }).expect(201)).body;
    const b = (await agent.post("/api/problems").send({ title: "Tree walk", difficulty: "HARD", source: "OTHER" }).expect(201)).body;
    await agent.patch(`/api/problems/${a.id}`).send({ favorite: true, patterns: ["Sliding Window"], mistakes: ["Off-by-one"] }).expect(200);
    await agent.patch(`/api/problems/${b.id}`).send({ status: "HARD_CONCEPT" }).expect(200);

    const decks = (await agent.get("/api/revision/decks").expect(200)).body;
    const main = Object.fromEntries(decks.main.map((d: { id: string; count: number }) => [d.id, d.count]));
    expect(main).toMatchObject({ all: 2, favorites: 1, hard: 1, due: 1 }); // HARD_CONCEPT puts it in today's queue
    expect(decks.withNotes).toBe(1);
    expect(decks.mistakes).toEqual([{ id: "mistake:Off-by-one", name: "Off-by-one", count: 1 }]);
    expect(decks.topics.find((t: { id: string }) => t.id === "topic:sliding-window")).toMatchObject({ name: "Sliding Window", count: 1 });

    const fav = (await agent.get("/api/revision/cards?deck=favorites").expect(200)).body;
    expect(fav.cards).toHaveLength(1);
    expect(fav.cards[0]).toMatchObject({ id: a.id, hasNote: true, intervals: expect.any(Object) });
    expect(fav.cards[0].problem.title).toBe("Ring sum");
    expect(fav.cards[0].topics).toContain("Sliding Window");

    const all = (await agent.get("/api/revision/cards?deck=all").expect(200)).body;
    expect(all.cards[0].id).toBe(a.id); // cards with notes first

    expect((await agent.get("/api/revision/cards?deck=topic:sliding-window").expect(200)).body.total).toBe(1);
    expect((await agent.get("/api/revision/cards?deck=nope").expect(200)).body.cards).toEqual([]);
    await request(app).get("/api/revision/decks").expect(401);
  });
});

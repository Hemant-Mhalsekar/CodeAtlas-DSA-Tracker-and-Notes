import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { app, installFakeLeetCode, resetDb, signedInAgent } from "./helpers.js";

beforeEach(async () => {
  await resetDb();
  installFakeLeetCode();
});

type Agent = ReturnType<typeof request.agent>;
async function befriend(a: Agent, b: Agent, bName: string) {
  const r = (await a.post("/api/friends/requests").send({ username: bName }).expect(201)).body;
  await b.post(`/api/friends/requests/${r.requestId}/accept`).expect(200);
}
const addProblem = async (a: Agent, title = "Two Sum") =>
  (await a.post("/api/problems").send({ source: "OTHER", title, difficulty: "EASY" }).expect(201)).body;

describe("shared notes", () => {
  it("private → friends → public, with the right people able to read it", async () => {
    const a = await signedInAgent("alice");
    const b = await signedInAgent("bob");
    const c = await signedInAgent("carol");
    await befriend(a, b, "bob");
    const p = await addProblem(a);
    await a.patch(`/api/problems/${p.id}`).send({ note: { approach: "Hash map of value → index.", timeComplexity: "O(n)" }, mistakes: ["Off-by-one"] }).expect(200);
    expect((await a.get(`/api/problems/${p.id}`)).body).toMatchObject({ shareMode: "PRIVATE", shareToken: null });

    const shared = (await a.put(`/api/problems/${p.id}/share`).send({ mode: "FRIENDS" }).expect(200)).body;
    expect(shared.shareMode).toBe("FRIENDS");
    const token = shared.shareToken;
    expect(token).toMatch(/^[A-Za-z0-9_-]{12}$/);

    // friends only
    const view = (await b.get(`/api/shared/${token}`).expect(200)).body;
    expect(view).toMatchObject({ mode: "FRIENDS", isOwner: false, author: { username: "alice" }, note: { approach: "Hash map of value → index." }, problem: { title: "Two Sum" } });
    expect((await a.get(`/api/shared/${token}`).expect(200)).body).toMatchObject({ isOwner: true, myProblemId: p.id });
    expect(view.myProblemId).toBeNull(); // bob doesn't have this problem
    expect((await c.get(`/api/shared/${token}`).expect(403)).body.code).toBe("friends_only");
    expect((await request(app).get(`/api/shared/${token}`).expect(401)).body.code).toBe("login_required");

    // public: anyone; the token stays the same
    const pub = (await a.put(`/api/problems/${p.id}/share`).send({ mode: "PUBLIC" }).expect(200)).body;
    expect(pub.shareToken).toBe(token);
    await request(app).get(`/api/shared/${token}`).expect(200);
    await c.get(`/api/shared/${token}`).expect(200);

    // public profile lists it for everyone; friends-only notes only for friends
    expect((await request(app).get("/api/users/alice").expect(200)).body.sharedNotes.map((n: { token: string }) => n.token)).toEqual([token]);
    await a.put(`/api/problems/${p.id}/share`).send({ mode: "FRIENDS" }).expect(200);
    expect((await c.get("/api/users/alice")).body.sharedNotes).toEqual([]);
    expect((await b.get("/api/users/alice")).body.sharedNotes).toHaveLength(1);

    // private again: gone
    await a.put(`/api/problems/${p.id}/share`).send({ mode: "PRIVATE" }).expect(200);
    await b.get(`/api/shared/${token}`).expect(404);
    await a.get(`/api/shared/${token}`).expect(404);
    // only the owner can change sharing
    await b.put(`/api/problems/${p.id}/share`).send({ mode: "PUBLIC" }).expect(404);
  });

  it("lists friends' shared notes on the same problem", async () => {
    const a = await signedInAgent("alice");
    const b = await signedInAgent("bob");
    const c = await signedInAgent("carol");
    await befriend(a, b, "bob");
    await befriend(a, c, "carol");
    const lc = async (ag: Agent) => (await ag.post("/api/problems").send({ source: "OTHER", title: "Aggressive Cows", difficulty: "HARD" }).expect(201)).body;
    const mine = await lc(a);
    const bobs = await lc(b);
    const carols = await lc(c);
    expect(bobs.problem.id).toBe(mine.problem.id);
    await b.patch(`/api/problems/${bobs.id}`).send({ note: { approach: "- Binary search on the **answer**: lo - hi.", timeComplexity: "O(n log m)" } }).expect(200);
    await b.put(`/api/problems/${bobs.id}/share`).send({ mode: "FRIENDS" }).expect(200);
    await c.put(`/api/problems/${carols.id}/share`).send({ mode: "PUBLIC" }).expect(200); // shared but empty: hidden
    const other = await addProblem(b, "Something else");
    await b.patch(`/api/problems/${other.id}`).send({ notes: "unrelated" }).expect(200);
    await b.put(`/api/problems/${other.id}/share`).send({ mode: "PUBLIC" }).expect(200);

    const list = (await a.get(`/api/shared/for/${mine.id}`).expect(200)).body.notes;
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ author: { username: "bob" }, excerpt: "Binary search on the answer: lo - hi.", complexity: "O(n log m)" });
    await a.get(`/api/shared/for/${bobs.id}`).expect(404);
  });
});

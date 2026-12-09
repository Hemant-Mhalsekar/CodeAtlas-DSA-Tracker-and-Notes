import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { app, installFakeLeetCode, resetDb, signedInAgent } from "./helpers.js";

beforeEach(async () => {
  await resetDb();
  installFakeLeetCode();
});

const audio = Buffer.alloc(4000, 7);

describe("voice notes", () => {
  it("uploads, lists, plays and deletes voice notes on your own problems", async () => {
    const agent = await signedInAgent("hemant");
    const p = (await agent.post("/api/problems").send({ title: "Ring sum", difficulty: "EASY", source: "OTHER" }).expect(201)).body;

    const up = await agent.post(`/api/voice?problem=${p.id}&durationMs=4200`).set("Content-Type", "audio/mp4").send(audio).expect(201);
    expect(up.body).toMatchObject({ durationMs: 4200, mimeType: "audio/mp4", size: 4000 });
    expect(up.body.data).toBeUndefined();

    const list = (await agent.get(`/api/voice?problem=${p.id}`).expect(200)).body.items;
    expect(list).toHaveLength(1);

    const play = await agent.get(`/api/voice/${up.body.id}/audio`).buffer(true).parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => cb(null, Buffer.concat(chunks)));
    }).expect(200);
    expect(play.headers["content-type"]).toBe("audio/mp4");
    expect(Buffer.compare(play.body as Buffer, audio)).toBe(0);

    // Someone else can't see, play or delete it.
    const other = await signedInAgent("asha");
    await other.get(`/api/voice?problem=${p.id}`).expect(404);
    await other.get(`/api/voice/${up.body.id}/audio`).expect(404);
    await other.delete(`/api/voice/${up.body.id}`).expect(404);

    await agent.delete(`/api/voice/${up.body.id}`).expect(204);
    expect((await agent.get(`/api/voice?problem=${p.id}`).expect(200)).body.items).toEqual([]);
    await request(app).get(`/api/voice?problem=${p.id}`).expect(401);
  });

  it("rejects non-audio, empty and too-long recordings, and they go when the problem does", async () => {
    const agent = await signedInAgent("hemant");
    const p = (await agent.post("/api/problems").send({ title: "Ring sum", difficulty: "EASY", source: "OTHER" }).expect(201)).body;
    await agent.post(`/api/voice?problem=${p.id}&durationMs=4200`).set("Content-Type", "text/plain").send("hello there, this is not audio at all").expect(400);
    await agent.post(`/api/voice?problem=${p.id}&durationMs=4200`).set("Content-Type", "audio/mp4").send(Buffer.alloc(10)).expect(400);
    await agent.post(`/api/voice?problem=${p.id}&durationMs=${10 * 60_000}`).set("Content-Type", "audio/mp4").send(audio).expect(400);

    await agent.post(`/api/voice?problem=${p.id}&durationMs=4200`).set("Content-Type", "audio/mp4").send(audio).expect(201);
    await agent.delete(`/api/problems/${p.id}`).expect(204);
    await agent.get(`/api/voice?problem=${p.id}`).expect(404);
  });
});

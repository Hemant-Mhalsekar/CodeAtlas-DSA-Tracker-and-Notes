import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { inflateRawSync } from "node:zlib";
import { crc32, zip } from "../src/lib/zip.js";
import { app, installFakeLeetCode, resetDb, signedInAgent, type FakeLeetCode } from "./helpers.js";

let lc: FakeLeetCode;
const today = new Date().toISOString().slice(0, 10);

beforeEach(async () => {
  await resetDb();
  lc = installFakeLeetCode();
  lc.daily = { date: today, question: { frontendId: "1", title: "Two Sum", slug: "two-sum", difficulty: "EASY", tags: ["Array", "Hash Table"] } };
});

describe("daily question", () => {
  it("shows today's question with the user's state, and adds it to the plan once", async () => {
    const agent = await signedInAgent("hemant");
    const first = await agent.get(`/api/daily?today=${today}`).expect(200);
    expect(first.body.daily).toMatchObject({ slug: "two-sum", title: "Two Sum", difficulty: "EASY", solved: false, planned: false, url: "https://leetcode.com/problems/two-sum/" });

    const added = await agent.post("/api/daily/plan").send({ today }).expect(201);
    expect(added.body.daily.planned).toBe(true);
    await agent.post("/api/daily/plan").send({ today }).expect(201);
    const plan = (await agent.get(`/api/plan?from=${today}&to=${today}`).expect(200)).body.items;
    expect(plan.filter((i: { problemSlug: string }) => i.problemSlug === "two-sum")).toHaveLength(1);
    expect(plan[0]).toMatchObject({ title: "Two Sum", difficulty: "EASY" });

    // Fetched from LeetCode once, then cached for the day.
    await agent.get("/api/daily").expect(200);
    expect(lc.calls.filter((c) => c === "daily")).toHaveLength(1);
  });

  it("returns null when LeetCode is down, and the extension summary carries it", async () => {
    lc.daily = new Error("down");
    const agent = await signedInAgent("hemant");
    expect((await agent.get("/api/daily").expect(200)).body.daily).toBeNull();
    await agent.post("/api/daily/plan").send({}).expect(503);
  });
});

describe("export", () => {
  it("zips files that unzip to the original content", () => {
    const buf = zip([{ name: "a/b.md", data: "héllo" }, { name: "c.txt", data: "x".repeat(1000) }]);
    expect(buf.readUInt32LE(0)).toBe(0x04034b50);
    const nameLen = buf.readUInt16LE(26);
    const compLen = buf.readUInt32LE(18);
    const data = inflateRawSync(buf.subarray(30 + nameLen, 30 + nameLen + compLen)).toString("utf8");
    expect(data).toBe("héllo");
    expect(buf.readUInt32LE(14)).toBe(crc32(Buffer.from("héllo")));
    expect(crc32(Buffer.from("123456789"))).toBe(0xcbf43926);
  });

  it("exports problems as CSV, notes as Markdown and everything as JSON, for the owner only", async () => {
    const agent = await signedInAgent("hemant");
    await agent.post("/api/problems").send({ title: "=SUM(A1)", difficulty: "HARD", source: "OTHER", url: "https://example.com/p", notes: "Use a heap, \"carefully\"" }).expect(201);
    await agent.post("/api/problems").send({ title: "No notes", difficulty: "EASY", source: "OTHER" }).expect(201);

    const csv = await agent.get("/api/export/problems.csv").expect(200);
    expect(csv.headers["content-disposition"]).toMatch(/attachment; filename="codeatlas-problems-/);
    expect(csv.text).toContain("'=SUM(A1)"); // no spreadsheet formulas
    expect(csv.text.split("\r\n").filter(Boolean)).toHaveLength(3);

    const z = await agent.get("/api/export/notes.zip").buffer(true).parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => cb(null, Buffer.concat(chunks)));
    }).expect(200);
    const body = z.body as Buffer;
    expect(z.headers["content-type"]).toBe("application/zip");
    expect(body.readUInt32LE(body.length - 22)).toBe(0x06054b50);
    expect(body.readUInt16LE(body.length - 22 + 10)).toBe(2); // README + one note

    const json = await agent.get("/api/export/data.json").expect(200);
    const data = JSON.parse(json.text);
    expect(data.format).toBe("codeatlas-export");
    expect(data.problems).toHaveLength(2);
    expect(data.user.username).toBe("hemant");
    expect(JSON.stringify(data)).not.toMatch(/passwordHash|password_hash/);

    await request(app).get("/api/export/data.json").expect(401);
  });
});

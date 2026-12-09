import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";
import { db } from "../src/db/index.js";
import { users } from "../src/db/schema.js";
import { signSession } from "../src/lib/auth.js";
import { app, installFakeLeetCode, resetDb, signedInAgent } from "./helpers.js";

beforeEach(async () => {
  await resetDb();
  installFakeLeetCode();
});

const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });

describe("phone app sign-in", () => {
  it("logs in with email and password and uses the API with a bearer token", async () => {
    await request(app).post("/api/auth/signup").send({ email: "h@example.com", password: "password123", username: "hemant", displayName: "Hemant" }).expect(201);
    await request(app).post("/api/auth/app/login").send({ email: "h@example.com", password: "nope" }).expect(401);
    const { body } = await request(app).post("/api/auth/app/login").send({ email: "H@example.com", password: "password123" }).expect(200);
    expect(body.token).toBeTruthy();
    expect(body.user.username).toBe("hemant");
    expect((await request(app).get("/api/auth/me").set(bearer(body.token)).expect(200)).body.user.username).toBe("hemant");
    await request(app).get("/api/revision/decks").set(bearer(body.token)).expect(200);
    // Not allowed to mint extension tokens, and not usable as the website cookie.
    await request(app).post("/api/extension/token").set(bearer(body.token)).expect(401);
    await request(app).get("/api/auth/me").set("Cookie", `ca_session=${body.token}`).expect(401);
    // A website cookie token isn't an app token either.
    const user = await db.query.users.findFirst({ where: eq(users.username, "hemant") });
    await request(app).get("/api/auth/me").set(bearer(signSession(user!.id, user!.sessionVersion))).expect(401);
  });

  it("signs in with a one-time code from the website, and log-out-everywhere ends the app session", async () => {
    const agent = await signedInAgent("hemant");
    const { body: c } = await agent.post("/api/auth/app/code").expect(201);
    expect(c.code).toMatch(/^[A-Z2-9]{8}$/);
    await request(app).post("/api/auth/app/exchange").send({ code: "AAAAAAAA" }).expect(401);
    const { body } = await request(app).post("/api/auth/app/exchange").send({ code: `${c.code.slice(0, 4).toLowerCase()} ${c.code.slice(4)}` }).expect(200);
    await request(app).post("/api/auth/app/exchange").send({ code: c.code }).expect(401); // single use
    await request(app).get("/api/auth/me").set(bearer(body.token)).expect(200);
    await request(app).post("/api/auth/app/code").set(bearer(body.token)).expect(401); // the app can't mint codes

    await agent.post("/api/auth/logout-all").expect(204);
    await request(app).get("/api/auth/me").set(bearer(body.token)).expect(401);
  });
});

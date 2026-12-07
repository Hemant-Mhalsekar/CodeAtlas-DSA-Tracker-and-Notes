/**
 * Fills the local database with a demo account so you can try the UI without LeetCode.
 *   npm run db:seed -w server   ->  demo@codeatlas.dev / password123
 * Never run this against production. (The live site's "Try the demo" uses services/demo.ts directly.)
 */
import bcrypt from "bcryptjs";
import { eq, like, or } from "drizzle-orm";
import { db, pool } from "../db/index.js";
import { users } from "../db/schema.js";
import { createDemoAccount } from "../services/demo.js";

const email = "demo@codeatlas.dev";
// Remove the old seed account and every demo user (including the seed's sample friends).
await db.delete(users).where(or(eq(users.email, email), eq(users.isDemo, true), like(users.email, "%@demo.codeatlas.dev")));
await createDemoAccount({ email, username: "demo_coder", displayName: "Hemant", passwordHash: await bcrypt.hash("password123", 10), isDemo: false, expiresAt: null });
console.log(`Seeded ${email} / password123 (+ 4 demo friends)`);
await pool.end();

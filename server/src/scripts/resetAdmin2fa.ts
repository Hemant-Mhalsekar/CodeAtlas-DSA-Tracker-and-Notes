/**
 * Turns off an admin's two-step verification when they've lost their phone AND their backup
 * codes. Needs the production DATABASE_URL, so only someone with database access can do it.
 *
 *   DATABASE_URL="postgres://…" JWT_SECRET="…" npm run admin:reset-2fa -w server -- <username>
 *
 * Next time they open /admin they set it up again with a new QR code.
 */
import { eq } from "drizzle-orm";
import { db, pool } from "../db/index.js";
import { adminAudit, adminSecurity, users } from "../db/schema.js";

const username = process.argv[2]?.trim().toLowerCase();
if (!username) {
  console.error("Usage: npm run admin:reset-2fa -w server -- <username>");
  process.exit(1);
}
const user = await db.query.users.findFirst({ where: eq(users.username, username) });
if (!user) {
  console.error(`No user called ${username}.`);
  process.exit(1);
}
const gone = await db.delete(adminSecurity).where(eq(adminSecurity.userId, user.id)).returning({ id: adminSecurity.userId });
await db.insert(adminAudit).values({ adminId: user.id, adminUsername: user.username, action: "totp_reset_from_server", detail: "reset with the admin:reset-2fa script" });
console.log(gone.length ? `Two-step verification for ${username} is off. They'll set it up again on /admin.` : `${username} didn't have two-step verification set up.`);
await pool.end();

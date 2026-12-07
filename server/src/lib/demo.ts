import type { User } from "../db/schema.js";
import { HttpError } from "./http.js";

/** Demo accounts can try everything except actions that reach the real world (LeetCode, email, public links, real users). */
export function denyDemo(user: User, what: string) {
  if (user.isDemo) throw new HttpError(403, `${what} isn't available in the demo. Create a free account to use it.`, "demo_restricted");
}

/**
 * Quick check that LeetCode's API still answers the way CodeAtlas expects.
 * Run from your own computer:  npm run lc:check -w server -- <leetcode-username>
 */
import { httpLeetCodeClient as lc } from "../services/leetcode.js";

const username = process.argv[2];
if (!username) {
  console.error("Usage: npm run lc:check -w server -- <leetcode-username>");
  process.exit(1);
}

const profile = await lc.getProfile(username);
console.log("Profile:", { ...profile, calendar: `${Object.keys(profile.calendar).length} active days` });
const recent = await lc.getRecentAccepted(username, 5);
console.log("Recent accepted:", recent);
if (recent[0]) console.log("Question details:", await lc.getQuestion(recent[0].slug));

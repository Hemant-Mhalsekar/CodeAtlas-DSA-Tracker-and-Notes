/**
 * Public stats card for GitHub READMEs and portfolios: /api/card/<username>.svg
 *   ?theme=auto (default, follows the viewer's light/dark setting) | light | dark
 * Only for public, non-demo profiles. Cached for an hour.
 */
import { Router } from "express";
import { eq, sql } from "drizzle-orm";
import { db } from "../db/index.js";
import { problems, userProblems, users } from "../db/schema.js";
import { earnedAchievements, ACHIEVEMENTS } from "../services/achievements.js";
import { getSummaries, type Summary } from "../services/summaries.js";

export const cardRouter = Router();

const W = 480;
const H = 200;

const PALETTES = {
  light: { bg: "#ffffff", border: "#ececf1", ink: "#17171d", ink2: "#5d5e67", muted: "#85858f", track: "#ececf1", brand: "#7655e9", easy: "#008a3b", medium: "#b56100", hard: "#ba1a1a", chip: "#f1edff", chipInk: "#340098" },
  dark: { bg: "#17171b", border: "#2a2a33", ink: "#ececf1", ink2: "#a9a9b6", muted: "#7c7c89", track: "#2a2a33", brand: "#a78bfa", easy: "#3ecf7a", medium: "#f0a440", hard: "#ff6b6b", chip: "#2a2147", chipInk: "#d9ccff" },
};
type Theme = keyof typeof PALETTES;

const xml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);
const fmt = (n: number) => n.toLocaleString("en-US");
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

/** CSS custom properties for a palette, so one SVG can switch themes with a media query. */
const vars = (p: (typeof PALETTES)[Theme]) => Object.entries(p).map(([k, v]) => `--${k}:${v}`).join(";");

function themeStyle(theme: Theme | "auto") {
  if (theme === "auto") return `svg{${vars(PALETTES.light)}}@media (prefers-color-scheme: dark){svg{${vars(PALETTES.dark)}}}`;
  return `svg{${vars(PALETTES[theme])}}`;
}

const FONT = `-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif`;
const LOGO = `<g transform="translate(24 22)"><rect width="22" height="22" rx="6" fill="var(--brand)"/><path d="M6.2 11a4.8 4.8 0 1 1 4.8 4.8" fill="none" stroke="#fff" stroke-width="2.1" stroke-linecap="round"/><circle cx="11" cy="11" r="1.7" fill="#fff"/></g>`;

function frame(theme: Theme | "auto", title: string, body: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="t">
<title id="t">${xml(title)}</title>
<style>${themeStyle(theme)}
text{font-family:${FONT};fill:var(--ink)}
.h{font-size:15px;font-weight:700}.s{font-size:12px;fill:var(--muted)}.n{font-size:26px;font-weight:700}.l{font-size:11px;fill:var(--ink2)}
.v{font-size:13px;font-weight:700}.k{font-size:11px;fill:var(--muted)}.c{font-size:10.5px;font-weight:600;fill:var(--chipInk)}
@media (prefers-reduced-motion: no-preference){.ring{animation:r 1s ease-out both}.bar{animation:b .9s ease-out both;transform-box:fill-box;transform-origin:left}}
@keyframes r{from{stroke-dashoffset:${(2 * Math.PI * 38).toFixed(1)}}}@keyframes b{from{transform:scaleX(0)}}
</style>
<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="14" fill="var(--bg)" stroke="var(--border)"/>
${LOGO}
${body}
</svg>`;
}

function statsCard(theme: Theme | "auto", name: string, username: string, s: Summary, topics: string[], badges: number) {
  const r = 38;
  const circ = 2 * Math.PI * r;
  const total = s.easy + s.medium + s.hard;
  const shareOf = (n: number) => (total ? n / total : 0);
  // Ring: each difficulty's share of all solves, drawn as consecutive arcs.
  let offset = 0;
  const arcs = (["easy", "medium", "hard"] as const).map((k) => {
    const len = shareOf(s[k]) * circ;
    const arc = len > 0 ? `<circle class="ring" cx="0" cy="0" r="${r}" fill="none" stroke="var(--${k})" stroke-width="8" stroke-dasharray="${len.toFixed(2)} ${circ.toFixed(2)}" stroke-dashoffset="${(-offset).toFixed(2)}" transform="rotate(-90)"/>` : "";
    offset += len;
    return arc;
  }).join("");
  const bars = (["easy", "medium", "hard"] as const).map((k, i) => {
    const y = 78 + i * 30;
    const w = Math.max(total ? 4 : 0, Math.round(shareOf(s[k]) * 118));
    const label = k[0].toUpperCase() + k.slice(1);
    return `<text x="150" y="${y}" class="l">${label}</text><text x="268" y="${y}" class="l" text-anchor="end" style="font-weight:600;fill:var(--ink)">${fmt(s[k])}</text>
<rect x="150" y="${y + 6}" width="118" height="6" rx="3" fill="var(--track)"/>${w ? `<rect class="bar" x="150" y="${y + 6}" width="${w}" height="6" rx="3" fill="var(--${k})" style="animation-delay:${0.2 + i * 0.1}s"/>` : ""}`;
  }).join("");
  const stat = (y: number, value: string, label: string) => `<text x="300" y="${y}" class="v">${xml(value)}</text><text x="300" y="${y + 14}" class="k">${xml(label)}</text>`;
  let chipX = 300;
  const chips = topics.slice(0, 2).map((t) => {
    const label = clip(t, 16);
    const w = Math.round(label.length * 6.1 + 16);
    if (chipX + w > W - 18) return "";
    const g = `<rect x="${chipX}" y="159" width="${w}" height="20" rx="10" fill="var(--chip)"/><text x="${chipX + w / 2}" y="173" class="c" text-anchor="middle">${xml(label)}</text>`;
    chipX += w + 6;
    return g;
  }).join("");

  const body = `<text x="54" y="38" class="h">${xml(clip(name, 30))}</text><text x="${W - 24}" y="38" class="s" text-anchor="end">@${xml(clip(username, 22))}</text>
<g transform="translate(76 118)"><circle cx="0" cy="0" r="${r}" fill="none" stroke="var(--track)" stroke-width="8"/>${arcs}
<text x="0" y="6" class="n" text-anchor="middle">${fmt(s.totalSolved)}</text><text x="0" y="24" class="l" text-anchor="middle">solved</text></g>
${bars}
<line x1="286" y1="66" x2="286" y2="180" stroke="var(--border)"/>
${stat(80, `${fmt(s.currentStreak)} day${s.currentStreak === 1 ? "" : "s"}`, `streak · best ${fmt(s.longestStreak)}`)}
${stat(118, `${badges} / ${ACHIEVEMENTS.length}`, "achievements")}
${chips ? `<text x="300" y="152" class="k">top topics</text>${chips}` : stat(156, `${fmt(s.activeDays)}`, "active days")}`;
  return frame(theme, `${name}'s CodeAtlas stats: ${s.totalSolved} problems solved, ${s.currentStreak}-day streak`, body);
}

function messageCard(theme: Theme | "auto", message: string) {
  return frame(theme, message, `<text x="54" y="38" class="h">CodeAtlas</text><text x="${W / 2}" y="${H / 2 + 14}" class="s" text-anchor="middle" style="font-size:14px">${xml(message)}</text>`);
}

cardRouter.get("/:file", async (req, res) => {
  const theme = (["light", "dark"].includes(String(req.query.theme)) ? req.query.theme : "auto") as Theme | "auto";
  const username = String(req.params.file).replace(/\.svg$/i, "");
  res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
  // Embedded as an image on other sites (GitHub, portfolios).
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");

  const u = /^[A-Za-z0-9_-]{1,40}$/.test(username)
    ? await db.query.users.findFirst({ where: sql`lower(${users.username}) = lower(${username})` })
    : undefined;
  if (!u || u.isDemo || !u.profilePublic) {
    res.setHeader("Cache-Control", "public, max-age=300");
    res.status(404).send(messageCard(theme, u && !u.isDemo ? "This CodeAtlas profile is private." : "No CodeAtlas user with that name."));
    return;
  }
  const [summaries, tags, badges] = await Promise.all([
    getSummaries([u.id]),
    db.select({ tag: sql<string>`t`, count: sql<number>`count(*)::int` })
      .from(sql`${userProblems} join ${problems} on ${problems.id} = ${userProblems.problemId}, unnest(${problems.tags}) as t`)
      .where(eq(userProblems.userId, u.id)).groupBy(sql`t`).orderBy(sql`count(*) desc, t`).limit(2),
    earnedAchievements([u.id]),
  ]);
  res.setHeader("Cache-Control", "public, max-age=3600, s-maxage=3600");
  res.send(statsCard(theme, u.displayName || u.username, u.username, summaries.get(u.id)!, tags.map((t) => t.tag), badges.get(u.id)!.length));
});

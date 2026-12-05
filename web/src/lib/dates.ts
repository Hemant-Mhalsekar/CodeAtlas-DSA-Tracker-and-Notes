// Planner dates are the user's local calendar days, as YYYY-MM-DD strings.
const pad = (n: number) => String(n).padStart(2, "0");

export const localDay = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseDay = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (s: string, n: number) => {
  const d = parseDay(s);
  d.setDate(d.getDate() + n);
  return localDay(d);
};
/** Monday of the week containing `s`. */
export const weekStart = (s: string) => {
  const dow = parseDay(s).getDay();
  return addDays(s, dow === 0 ? -6 : 1 - dow);
};
export const monthKey = (s: string) => s.slice(0, 7);
export const startOfLocalDayIso = (s: string) => parseDay(s).toISOString();
export const daysBetween = (a: string, b: string) => Math.round((parseDay(b).getTime() - parseDay(a).getTime()) / 864e5);
export const fmtDay = (s: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric" }) => parseDay(s).toLocaleDateString("en-US", opts);
export const fmtMinutes = (m: number) => (m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60 ? `${m % 60}m` : ""}`.trim());

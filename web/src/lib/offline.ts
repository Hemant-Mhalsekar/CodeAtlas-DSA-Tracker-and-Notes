// Revision ratings made offline are kept on the phone and sent when the connection is back.
import { api, type ReviewRating } from "./api";

const KEY = "ca-pending-reviews";
interface Pending { id: string; rating: ReviewRating; at: number }

function read(): Pending[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]") as Pending[];
  } catch {
    return [];
  }
}
function write(list: Pending[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // storage full or blocked: nothing more we can do
  }
}

export const pendingCount = () => read().length;

/** Sends a rating now, or keeps it for later if we're offline. Returns true if it was sent. */
export async function submitReview(id: string, rating: ReviewRating): Promise<boolean> {
  if (navigator.onLine) {
    try {
      await api.post(`/revision/${id}/review`, { rating });
      return true;
    } catch (e) {
      const status = (e as { response?: { status?: number } }).response?.status;
      if (status && status < 500) throw e; // a real error (e.g. deleted problem), not a connection problem
    }
  }
  write([...read().filter((p) => p.id !== id), { id, rating, at: Date.now() }]);
  return false;
}

let flushing = false;
/** Sends any ratings saved while offline. Returns how many went through. */
export async function flushPendingReviews(): Promise<number> {
  if (flushing || !navigator.onLine) return 0;
  flushing = true;
  let sent = 0;
  try {
    for (const p of read()) {
      try {
        await api.post(`/revision/${p.id}/review`, { rating: p.rating });
        sent++;
      } catch (e) {
        const status = (e as { response?: { status?: number } }).response?.status;
        if (!status || status >= 500 || status === 401) break; // offline, server down or logged out: try later
      }
      write(read().filter((x) => !(x.id === p.id && x.at === p.at)));
    }
  } finally {
    flushing = false;
  }
  return sent;
}

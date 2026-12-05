import { Check, Copy, Download, ExternalLink } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { Dashboard, User } from "../lib/api";
import { Modal } from "./ui";

const W = 1200;
const H = 630;

/** Draws the share image on a canvas (no external services, so it works offline too). */
function draw(canvas: HTMLCanvasElement, user: User, d: Dashboard) {
  const c = canvas.getContext("2d")!;
  canvas.width = W;
  canvas.height = H;
  const g = c.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, "#6440d6");
  g.addColorStop(1, "#7655e9");
  c.fillStyle = g;
  c.fillRect(0, 0, W, H);
  c.fillStyle = "rgba(255,255,255,0.08)";
  c.beginPath(); c.arc(W - 80, 60, 260, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.arc(140, H + 40, 220, 0, Math.PI * 2); c.fill();

  const font = (w: number, s: number) => `${w} ${s}px "Plus Jakarta Sans", "Be Vietnam Pro", system-ui, sans-serif`;
  // Logo
  c.fillStyle = "#fff";
  c.beginPath(); c.roundRect(72, 64, 56, 56, 14); c.fill();
  c.strokeStyle = "#6440d6"; c.lineWidth = 6; c.lineCap = "round";
  c.beginPath(); c.arc(100, 92, 13, Math.PI / 2, Math.PI * 2.1); c.stroke();
  c.fillStyle = "#6440d6"; c.beginPath(); c.arc(100, 92, 4.5, 0, Math.PI * 2); c.fill();
  c.fillStyle = "#fff"; c.font = font(700, 30); c.fillText("CodeAtlas", 146, 102);

  const name = user.displayName || user.username;
  c.font = font(600, 30); c.fillStyle = "rgba(255,255,255,0.85)";
  c.fillText(`${name}'s week`, 72, 200);
  c.font = font(800, 120); c.fillStyle = "#fff";
  c.fillText(String(d.thisWeek), 72, 330);
  const numW = c.measureText(String(d.thisWeek)).width;
  c.font = font(600, 40);
  c.fillText(d.thisWeek === 1 ? "problem solved" : "problems solved", 72 + numW + 24, 320);

  const stats = [
    ["Total solved", String(d.totals.total)],
    ["Current streak", `${d.streaks.current} day${d.streaks.current === 1 ? "" : "s"}`],
    ["Easy · Medium · Hard", `${d.totals.easy} · ${d.totals.medium} · ${d.totals.hard}`],
  ];
  stats.forEach(([label, value], i) => {
    const x = 72 + i * 360;
    c.fillStyle = "rgba(255,255,255,0.14)";
    c.beginPath(); c.roundRect(x, 400, 330, 120, 20); c.fill();
    c.fillStyle = "rgba(255,255,255,0.8)"; c.font = font(500, 22); c.fillText(label, x + 24, 440);
    c.fillStyle = "#fff"; c.font = font(700, 40); c.fillText(value, x + 24, 495);
  });
  c.fillStyle = "rgba(255,255,255,0.75)"; c.font = font(500, 22);
  c.fillText("Consistency > motivation", 72, 584);
  const url = location.host + "/u/" + user.username;
  c.textAlign = "right"; c.fillText(url, W - 72, 584); c.textAlign = "left";
}

export function ShareCard({ open, onClose, user, dashboard }: { open: boolean; onClose: () => void; user: User; dashboard: Dashboard }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [url, setUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const profileUrl = `${location.origin}/u/${user.username}`;
  const t = dashboard.totals;
  const text = `Solved ${dashboard.thisWeek} problem${dashboard.thisWeek === 1 ? "" : "s"} this week 🚀\n\nTotal: ${t.total} (Easy ${t.easy} · Medium ${t.medium} · Hard ${t.hard})\nStreak: ${dashboard.streaks.current} day${dashboard.streaks.current === 1 ? "" : "s"} 🔥\n\nConsistency > Motivation 💪\n\nTracking my DSA prep with CodeAtlas: ${profileUrl}`;

  useEffect(() => {
    if (!open) return;
    void document.fonts.ready.then(() => {
      if (!canvas.current) return;
      draw(canvas.current, user, dashboard);
      setUrl(canvas.current.toDataURL("image/png"));
    });
  }, [open, user, dashboard]);

  return (
    <Modal open={open} onClose={onClose} title="Share your progress">
      <canvas ref={canvas} className="hidden" />
      {url ? <img src={url} alt="Your weekly progress card" className="w-full rounded-xl border border-line" /> : <div className="aspect-[1200/630] w-full animate-pulse rounded-xl bg-line" />}
      <p className="mt-4 text-[13px] text-ink-2">Download the image, copy the post text, then paste both into LinkedIn.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <a className="btn-primary" href={url || undefined} download={`codeatlas-${user.username}-week.png`}><Download className="size-4" /> Download image</a>
        <button className="btn-secondary" onClick={async () => { await navigator.clipboard?.writeText(text).catch(() => undefined); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
          {copied ? <Check className="size-4 text-easy" /> : <Copy className="size-4" />} {copied ? "Copied" : "Copy post text"}
        </button>
        <a className="btn-secondary" href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(profileUrl)}`} target="_blank" rel="noreferrer"><ExternalLink className="size-4" /> Open LinkedIn</a>
      </div>
      <pre className="mt-4 max-h-40 overflow-auto whitespace-pre-wrap rounded-xl bg-canvas p-3 font-sans text-[12.5px] text-ink-2">{text}</pre>
    </Modal>
  );
}

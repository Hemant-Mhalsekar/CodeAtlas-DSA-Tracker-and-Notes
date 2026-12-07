import { clsx } from "clsx";
import { Check, Copy } from "lucide-react";
import { useState } from "react";
import type { User } from "../lib/api";

const SITE = typeof window !== "undefined" ? window.location.origin : "";
type CardTheme = "auto" | "light" | "dark";

function CopyField({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(value).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };
  return (
    <div>
      <p className="label">{label}</p>
      <div className="flex gap-2">
        <code className="min-w-0 flex-1 truncate rounded-xl border border-line bg-canvas px-3 py-2.5 font-mono text-[12px] text-ink-2" title={value}>{value}</code>
        <button className="btn-secondary h-auto shrink-0 px-3" onClick={copy} aria-label={`Copy ${label}`}>
          {copied ? <Check className="size-4 text-easy" /> : <Copy className="size-4" />}<span className="hidden sm:inline">{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
    </div>
  );
}

/** A live stats image for GitHub READMEs and portfolios, with copy-ready snippets. */
export function StatsCardSettings({ user, onMakePublic }: { user: User; onMakePublic: () => void }) {
  const [theme, setTheme] = useState<CardTheme>("auto");
  const query = theme === "auto" ? "" : `?theme=${theme}`;
  const url = `${SITE}/api/card/${user.username}.svg${query}`;
  const profile = `${SITE}/u/${user.username}`;
  const markdown = `[![CodeAtlas stats](${url})](${profile})`;
  const html = `<a href="${profile}"><img src="${url}" alt="CodeAtlas stats" width="480" /></a>`;
  const usable = user.profilePublic && !user.isDemo;

  return (
    <section>
      <h2 className="mb-3 text-base font-semibold">Stats card</h2>
      <div className="card space-y-5 p-5">
        <p className="text-ink-2">A live image of your progress for your GitHub profile README or portfolio. It updates by itself (GitHub may show it up to an hour late).</p>
        {!usable ? (
          <p className="rounded-xl bg-medium-soft px-3.5 py-2.5 text-[13px] text-medium">
            {user.isDemo ? "Demo accounts don't get a stats card. Create a free account to use it." : <>The card is only available for public profiles. <button className="font-semibold underline" onClick={onMakePublic}>Make my profile public</button></>}
          </p>
        ) : (
          <>
            <div role="radiogroup" aria-label="Card theme" className="inline-grid grid-cols-3 gap-1 rounded-xl bg-canvas p-1">
              {(["auto", "light", "dark"] as const).map((t) => (
                <button key={t} role="radio" aria-checked={theme === t} onClick={() => setTheme(t)}
                  className={clsx("h-8 rounded-lg px-4 text-[13px] font-medium", theme === t ? "bg-surface text-ink shadow-sm" : "text-ink-2 hover:text-ink")}>
                  {{ auto: "Match viewer", light: "Light", dark: "Dark" }[t]}
                </button>
              ))}
            </div>
            <div className={clsx("grid place-items-center overflow-x-auto rounded-2xl border border-line p-5", theme === "dark" ? "bg-[#0d1117]" : theme === "light" ? "bg-white" : "bg-canvas")}>
              <img key={theme} src={`${url}${query ? "&" : "?"}preview=${Math.floor(Date.now() / 60000)}`} alt="Your CodeAtlas stats card" width={480} height={200} className="max-w-full animate-fade-in" />
            </div>
            <CopyField label="Markdown (GitHub README)" value={markdown} />
            <CopyField label="HTML" value={html} />
          </>
        )}
      </div>
    </section>
  );
}

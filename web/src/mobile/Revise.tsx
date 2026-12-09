import { clsx } from "clsx";
import { Building2, ChevronRight, CloudDownload, Heart, History, Layers, Target, TriangleAlert, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { useDecks, useRevisionQueue } from "../hooks/queries";
import { api, type Deck } from "../lib/api";
import { saveAppOffline } from "../lib/pwa";
import { Skeleton, Spinner } from "../components/ui";
import { MobileHeader } from "./MobileLayout";

const ICON: Record<string, LucideIcon> = { due: History, hard: TriangleAlert, favorites: Heart, all: Layers };

function DeckChips({ title, decks, icon: Icon }: { title: string; decks: Deck[]; icon: LucideIcon }) {
  if (!decks.length) return null;
  return (
    <section>
      <h2 className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-ink-2"><Icon className="size-4" /> {title}</h2>
      <div className="flex flex-wrap gap-2">
        {decks.map((d) => (
          <Link key={d.id} to={`/app/revise/${encodeURIComponent(d.id)}`} className="flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-2 text-[13px] font-medium active:scale-[0.97]">
            {d.name}<span className="rounded-full bg-canvas px-1.5 text-[11px] text-ink-2">{d.count}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

export function MobileRevise() {
  const { data, isLoading } = useDecks();
  const { data: queue } = useRevisionQueue();
  const [saving, setSaving] = useState<"idle" | "busy" | "done">("idle");
  const due = data?.main.find((d) => d.id === "due")?.count ?? 0;

  // Fetching the decks makes the service worker keep a copy, so they work offline later.
  const saveOffline = async () => {
    setSaving("busy");
    try {
      await Promise.all([
        saveAppOffline(),
        api.get("/revision/decks"),
        api.get("/stats/dashboard"),
        api.get("/problems", { params: { hasNotes: "true", pageSize: 50, sort: "updated" } }),
        ...["due", "hard", "favorites", "all"].map((deck) => api.get("/revision/cards", { params: { deck } })),
      ]);
      setSaving("done");
    } catch {
      setSaving("idle");
    }
  };

  return (
    <div className="space-y-5">
      <MobileHeader title="Revise" subtitle="Flashcards from your notes" />
      {isLoading || !data ? <div className="space-y-3"><Skeleton className="h-36" /><Skeleton className="h-24" /></div> : (
        <>
          <Link to="/app/revise/due" className={clsx("block rounded-3xl p-5 text-white shadow-lg active:scale-[0.99]", due ? "bg-gradient-to-br from-primary to-[#8b6cf6]" : "bg-gradient-to-br from-[#3a3f47] to-[#17171d]")}>
            <p className="text-[13px] font-medium text-white/80">Due now</p>
            <p className="mt-1 font-display text-5xl font-bold">{due}</p>
            <p className="mt-2 flex items-center gap-1 text-[14px] font-medium">{due ? <>Start revising <ChevronRight className="size-4" /></> : `All caught up${queue?.reviewedToday ? ` · ${queue.reviewedToday} revised today` : ""}`}</p>
          </Link>

          <div className="grid grid-cols-3 gap-2.5">
            {data.main.filter((d) => d.id !== "due").map((d) => {
              const Icon = ICON[d.id] ?? Layers;
              return (
                <Link key={d.id} to={`/app/revise/${d.id}`} className="card flex flex-col gap-1 p-3 active:scale-[0.97]">
                  <Icon className="size-4 text-primary" />
                  <span className="font-display text-xl font-bold">{d.count}</span>
                  <span className="text-[12px] text-ink-2">{d.name}</span>
                </Link>
              );
            })}
          </div>

          <DeckChips title="By pattern" decks={data.topics} icon={Target} />
          <DeckChips title="By company" decks={data.companies} icon={Building2} />
          <DeckChips title="By mistake" decks={data.mistakes} icon={TriangleAlert} />

          <div className="card flex items-center gap-3 p-4">
            <CloudDownload className="size-5 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <p className="text-[14px] font-medium">Revise offline</p>
              <p className="text-[12px] text-ink-2">{saving === "done" ? "Saved. Your main decks open without internet; ratings sync later." : "Save your main decks to this phone for the commute."}</p>
            </div>
            {saving !== "done" && <button className="btn-secondary h-9 px-3 text-[13px]" onClick={saveOffline} disabled={saving === "busy"}>{saving === "busy" ? <Spinner /> : "Save"}</button>}
          </div>
          {data.total > 0 && data.withNotes < data.total && (
            <p className="text-center text-[12px] text-muted">{data.withNotes} of {data.total} problems have notes. Cards without notes just ask you to recall the approach.</p>
          )}
        </>
      )}
    </div>
  );
}

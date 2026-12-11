import { clsx } from "clsx";
import { AlertTriangle, Megaphone, X } from "lucide-react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "../lib/api";

interface Announcement { id: string; message: string; tone: "info" | "warning"; link: string | null }

const KEY = "ca-hidden-announcement";
const hiddenId = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

/** The admin's message to everyone (maintenance, news). Each one can be dismissed. */
export function AnnouncementBanner() {
  const { data } = useQuery({
    queryKey: ["announcement"],
    queryFn: async () => (await api.get<{ announcement: Announcement | null }>("/announcements/current")).data.announcement,
    staleTime: 5 * 60_000,
    refetchInterval: 10 * 60_000,
  });
  const [hidden, setHidden] = useState(hiddenId);
  if (!data || hidden === data.id) return null;
  const warn = data.tone === "warning";
  return (
    <div role="status" className={clsx("flex items-center gap-3 border-b px-4 py-2.5 text-[13px] sm:px-7", warn ? "border-medium/30 bg-medium-soft text-ink" : "border-primary/20 bg-primary-container/70 text-on-primary-container")}>
      {warn ? <AlertTriangle className="size-4 shrink-0 text-medium" /> : <Megaphone className="size-4 shrink-0 text-primary" />}
      <span className="min-w-0 flex-1">
        {data.message}
        {data.link && <> <a href={data.link} target="_blank" rel="noreferrer" className="font-semibold underline underline-offset-2">Learn more</a></>}
      </span>
      <button aria-label="Hide this message" className="text-muted hover:text-ink" onClick={() => {
        setHidden(data.id);
        try {
          localStorage.setItem(KEY, data.id);
        } catch {
          /* private mode: hidden until reload */
        }
      }}><X className="size-4" /></button>
    </div>
  );
}

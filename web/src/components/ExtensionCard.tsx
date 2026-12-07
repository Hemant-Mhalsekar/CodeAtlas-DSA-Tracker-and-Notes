import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Download, Puzzle, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { api, errorMessage } from "../lib/api";
import { EXTENSION_DOWNLOAD_URL, installedExtensionVersion, pingExtension, sendTokenToExtension } from "../lib/extension";
import { timeAgo } from "../lib/format";
import { Alert, Spinner } from "./ui";

interface Connection { id: string; label: string; createdAt: string; lastUsedAt: string | null }

function browserLabel() {
  const ua = navigator.userAgent;
  const os = /Mac/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : /CrOS/.test(ua) ? "ChromeOS" : "computer";
  const browser = /Edg\//.test(ua) ? "Edge" : /Brave/.test(ua) ? "Brave" : "Chrome";
  return `${browser} on ${os}`;
}

/** Detects the extension, connects it with one click, and (optionally) lists connections. */
export function ExtensionCard({ showConnections = false }: { showConnections?: boolean }) {
  const qc = useQueryClient();
  const [version, setVersion] = useState<string | null>(installedExtensionVersion());
  const [linked, setLinked] = useState<boolean | null>(null);

  // The extension's script may load just after React; listen for its "ready" message.
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source === window && e.data?.source === "codeatlas-ext" && e.data.type === "READY") setVersion(e.data.version);
    };
    window.addEventListener("message", onMessage);
    const t = setTimeout(() => setVersion(installedExtensionVersion()), 300);
    return () => {
      window.removeEventListener("message", onMessage);
      clearTimeout(t);
    };
  }, []);

  useEffect(() => {
    if (!version) return;
    pingExtension().then((r) => setLinked(r.connected), () => setLinked(false));
  }, [version]);

  const connections = useQuery({
    queryKey: ["extension-connections"],
    queryFn: async () => (await api.get<{ tokens: Connection[] }>("/extension/tokens")).data.tokens,
    enabled: showConnections,
  });

  const connect = useMutation({
    mutationFn: async () => {
      const { token } = (await api.post<{ token: string }>("/extension/token", { label: browserLabel() })).data;
      return sendTokenToExtension(token);
    },
    onSuccess: () => {
      setLinked(true);
      qc.invalidateQueries({ queryKey: ["extension-connections"] });
    },
  });

  const revoke = useMutation({
    mutationFn: async (id: string) => api.delete(`/extension/tokens/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["extension-connections"] });
      if (version) pingExtension().then((r) => setLinked(r.connected), () => undefined);
    },
  });

  return (
    <section className="card p-6">
      <div className="flex items-start gap-4">
        <span className={`grid size-9 shrink-0 place-items-center rounded-full ${linked ? "bg-easy-soft text-easy" : "bg-primary-container text-primary"}`}>
          {linked ? <CheckCircle2 className="size-4" /> : <Puzzle className="size-4" />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-semibold">Chrome extension</h2>
          <p className="mt-1 text-ink-2">
            Imports everything you've ever solved on LeetCode (the public profile only shows the last ~20), and saves each new <b className="font-medium text-ink">Accepted</b> solve with a quick note.
          </p>

          {!version ? (
            <div className="mt-4 space-y-3">
              <a href={EXTENSION_DOWNLOAD_URL} className="btn-primary"><Download className="size-4" /> Download the extension</a>
              <ol className="list-decimal space-y-1 pl-5 text-[13px] text-ink-2">
                <li>Unzip <code className="rounded bg-canvas px-1">codeatlas-extension.zip</code> into a folder you'll keep (updates go into the same folder).</li>
                <li>Open <code className="rounded bg-canvas px-1">chrome://extensions</code> and turn on <b className="font-medium text-ink">Developer mode</b> (top right).</li>
                <li>Click <b className="font-medium text-ink">Load unpacked</b> and pick the unzipped folder.</li>
                <li>Come back here and reload this page.</li>
              </ol>
              <p className="text-[12px] text-muted">Had version 0.1.x installed? Remove it once in <code className="rounded bg-canvas px-1">chrome://extensions</code>. From 0.2 on, new versions replace the old one and the extension tells you when an update is out.</p>
            </div>
          ) : linked ? (
            <div className="mt-4 space-y-2">
              <Alert tone="success">Connected. Click the CodeAtlas icon in Chrome's toolbar and press <b>Import history</b> to bring in all your solved problems.</Alert>
              <button className="text-[13px] font-medium text-primary hover:underline" onClick={() => connect.mutate()} disabled={connect.isPending}>
                {connect.isPending ? "Reconnecting…" : "Reconnect"}
              </button>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              <p className="text-[13px] text-ink-2">Extension v{version} detected in this browser.</p>
              {connect.error && <Alert>{errorMessage(connect.error)}</Alert>}
              <button className="btn-primary" onClick={() => connect.mutate()} disabled={connect.isPending || linked === null}>
                {connect.isPending && <Spinner />} Connect extension
              </button>
            </div>
          )}

          {showConnections && Boolean(connections.data?.length) && (
            <div className="mt-5 border-t border-line pt-4">
              <p className="mb-2 text-xs font-medium uppercase tracking-wider text-muted">Connected browsers</p>
              <ul className="divide-y divide-line">
                {connections.data!.map((c) => (
                  <li key={c.id} className="flex items-center gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{c.label}</p>
                      <p className="text-xs text-muted">Connected {timeAgo(c.createdAt)}{c.lastUsedAt ? ` · last used ${timeAgo(c.lastUsedAt)}` : ""}</p>
                    </div>
                    <button className="btn-ghost h-8 px-2 text-hard hover:bg-hard-soft" onClick={() => revoke.mutate(c.id)} disabled={revoke.isPending} aria-label={`Remove ${c.label}`}>
                      <Trash2 className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

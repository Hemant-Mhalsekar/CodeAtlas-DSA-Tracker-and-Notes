import { useMutation } from "@tanstack/react-query";
import { Download, KeyRound, Smartphone } from "lucide-react";
import { useEffect, useState } from "react";
import { api, errorMessage } from "../lib/api";
import { Spinner } from "./ui";

/** Redirects to the newest app release (GitHub's "latest" can be an extension release). */
export const APK_URL = "/api/downloads/app";

/** Settings → Phone app: download the Android app and get a sign-in code for it. */
export function PhoneAppSettings() {
  const [left, setLeft] = useState(0);
  const code = useMutation({ mutationFn: async () => (await api.post<{ code: string; expiresAt: string }>("/auth/app/code")).data });
  useEffect(() => {
    if (!code.data) return;
    const tick = () => setLeft(Math.max(0, Math.round((Date.parse(code.data!.expiresAt) - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [code.data]);
  const shown = code.data && left > 0 ? `${code.data.code.slice(0, 4)} ${code.data.code.slice(4)}` : null;

  return (
    <section>
      <h2 className="mb-3 text-base font-semibold">Phone app</h2>
      <div className="card divide-y divide-line">
        <div className="flex flex-wrap items-center gap-4 p-5">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary-container text-primary"><Smartphone className="size-5" /></span>
          <div className="min-w-0 flex-1 basis-60">
            <p className="font-medium">CodeAtlas for Android</p>
            <p className="text-[13px] text-ink-2">Today's plan, flashcard revision (works offline), your notes and progress. Download the APK on your phone and open it to install; you may need to allow installs from your browser.</p>
          </div>
          <a href={APK_URL} className="btn-secondary"><Download className="size-4" /> Download APK</a>
        </div>
        <div className="flex flex-wrap items-center gap-4 p-5">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary-container text-primary"><KeyRound className="size-5" /></span>
          <div className="min-w-0 flex-1 basis-60">
            <p className="font-medium">Sign in with a code</p>
            <p className="text-[13px] text-ink-2">Signed up with Google, or don't want to type your password on the phone? Get a code and enter it in the app. It works once, for 10 minutes.</p>
            {code.error && <p className="mt-1 text-[13px] text-hard">{errorMessage(code.error)}</p>}
          </div>
          {shown ? (
            <div className="text-right">
              <p className="font-mono text-2xl font-bold tracking-[0.2em] text-primary">{shown}</p>
              <p className="text-[12px] text-muted">expires in {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</p>
            </div>
          ) : (
            <button className="btn-primary" onClick={() => code.mutate()} disabled={code.isPending}>{code.isPending ? <Spinner /> : null} Get a code</button>
          )}
        </div>
      </div>
    </section>
  );
}

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Check, CheckCircle2, Copy, ExternalLink, Puzzle, ShieldCheck } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { api, errorMessage, type User } from "../lib/api";
import { keys, useInvalidateProgress, useLeetCodeStatus, useMe } from "../hooks/queries";
import { Alert, Field, Spinner } from "../components/ui";

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="btn-secondary h-9 px-3 text-xs"
      onClick={async () => {
        await navigator.clipboard?.writeText(text).catch(() => undefined);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? <Check className="size-3.5 text-easy" /> : <Copy className="size-3.5" />} {copied ? "Copied" : "Copy"}
    </button>
  );
}

export function ConnectPage({ embedded = false }: { embedded?: boolean }) {
  const { data: user } = useMe();
  const { data: status, refetch } = useLeetCodeStatus();
  const qc = useQueryClient();
  const invalidate = useInvalidateProgress();
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [editing, setEditing] = useState(false);

  const link = useMutation({
    mutationFn: async (u: string) => (await api.post<{ user: User; token: string; sync: { added: number } | null }>("/leetcode/link", { username: u })).data,
    onSuccess: (data) => {
      qc.setQueryData(keys.me, data.user);
      setEditing(false);
      refetch();
      invalidate();
    },
  });

  const verify = useMutation({
    mutationFn: async () => (await api.post<{ user: User }>("/leetcode/verify")).data,
    onSuccess: (data) => {
      qc.setQueryData(keys.me, data.user);
      refetch();
    },
  });

  const linked = Boolean(user?.leetcodeUsername) && !editing;
  const token = status?.token;
  const tokenExpired = status?.tokenExpiresAt ? new Date(status.tokenExpiresAt) < new Date() : false;

  const onLink = (e: FormEvent) => {
    e.preventDefault();
    if (username.trim()) link.mutate(username.trim());
  };

  return (
    <div className={embedded ? "" : "mx-auto max-w-2xl"}>
      {!embedded && (
        <div className="mb-7">
          <h1 className="text-[28px] font-bold tracking-tight">Connect LeetCode</h1>
          <p className="mt-1 text-ink-2">CodeAtlas reads your public LeetCode profile to fill your dashboard. We never ask for your LeetCode password.</p>
        </div>
      )}

      <section className="card p-6">
        <div className="flex items-start gap-4">
          <span className={`grid size-9 shrink-0 place-items-center rounded-full text-sm font-semibold ${linked ? "bg-easy-soft text-easy" : "bg-primary-container text-primary"}`}>
            {linked ? <Check className="size-4" /> : 1}
          </span>
          <div className="flex-1">
            <h2 className="text-base font-semibold">Your LeetCode username</h2>
            {linked ? (
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <a href={`https://leetcode.com/u/${user!.leetcodeUsername}/`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline">
                  {user!.leetcodeUsername} <ExternalLink className="size-3.5" />
                </a>
                {user!.leetcodeVerified && <span className="inline-flex items-center gap-1 rounded-full bg-easy-soft px-2.5 py-0.5 text-xs font-medium text-easy"><ShieldCheck className="size-3.5" /> Verified</span>}
                <button className="text-[13px] text-ink-2 underline-offset-2 hover:underline" onClick={() => { setEditing(true); setUsername(user!.leetcodeUsername ?? ""); }}>Change</button>
              </div>
            ) : (
              <form onSubmit={onLink} className="mt-3 space-y-3">
                <Field label="Username or profile link">
                  <input className="input h-11" placeholder="e.g. hemant_m or leetcode.com/u/hemant_m" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus />
                </Field>
                {link.error && <Alert>{errorMessage(link.error)}</Alert>}
                <div className="flex gap-2">
                  <button className="btn-primary" disabled={link.isPending || !username.trim()}>{link.isPending && <Spinner />} {link.isPending ? "Fetching your profile…" : "Connect"}</button>
                  {editing && <button type="button" className="btn-ghost" onClick={() => setEditing(false)}>Cancel</button>}
                </div>
              </form>
            )}
            {link.data?.sync && <p className="mt-3 text-[13px] text-easy">Imported your stats and {link.data.sync.added} recent problem{link.data.sync.added === 1 ? "" : "s"}.</p>}
          </div>
        </div>
      </section>

      {linked && !user!.leetcodeVerified && (
        <section className="card mt-4 p-6">
          <div className="flex items-start gap-4">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-container text-sm font-semibold text-primary">2</span>
            <div className="flex-1">
              <h2 className="text-base font-semibold">Prove it's your account</h2>
              <p className="mt-1 text-ink-2">Needed to appear on leaderboards later. You can skip this for now.</p>
              <ol className="mt-4 list-decimal space-y-1.5 pl-5 text-ink-2">
                <li>Copy the code below.</li>
                <li>Open <a href="https://leetcode.com/profile/" target="_blank" rel="noreferrer" className="font-medium text-primary hover:underline">your LeetCode profile settings</a> and paste it anywhere in <b className="font-medium text-ink">Summary</b>. Save.</li>
                <li>Come back and press Verify. You can remove the code afterwards.</li>
              </ol>
              {token && !tokenExpired ? (
                <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-dashed border-brand-soft bg-primary-container/60 px-4 py-3">
                  <code className="font-mono text-[15px] font-semibold text-on-primary-container">{token}</code>
                  <CopyButton text={token} />
                </div>
              ) : (
                <div className="mt-4"><Alert tone="info">Your code expired. <button className="font-medium underline" onClick={() => link.mutate(user!.leetcodeUsername!)}>Get a new code</button></Alert></div>
              )}
              {verify.error && <div className="mt-3"><Alert>{errorMessage(verify.error)}</Alert></div>}
              <button className="btn-primary mt-4" onClick={() => verify.mutate()} disabled={verify.isPending || !token || tokenExpired}>
                {verify.isPending && <Spinner />} Verify
              </button>
            </div>
          </div>
        </section>
      )}

      {linked && user!.leetcodeVerified && verify.isSuccess && (
        <div className="mt-4"><Alert tone="success"><span className="inline-flex items-center gap-1.5"><CheckCircle2 className="size-4" /> Verified. You can remove the code from your LeetCode summary now.</span></Alert></div>
      )}

      <section className="card mt-4 flex items-start gap-4 p-6 opacity-80">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-canvas text-muted"><Puzzle className="size-4" /></span>
        <div>
          <h2 className="text-base font-semibold">Import your full history <span className="ml-1 rounded-full bg-canvas px-2 py-0.5 align-middle text-[11px] font-medium text-muted">Coming soon</span></h2>
          <p className="mt-1 text-ink-2">LeetCode only shares your last ~20 solved problems publicly. The CodeAtlas Chrome extension will import everything you've ever solved.</p>
        </div>
      </section>

      {!embedded && (
        <div className="mt-7 flex justify-end">
          {linked ? (
            <button className="btn-primary" onClick={() => navigate("/dashboard")}>Go to dashboard</button>
          ) : (
            <Link to="/dashboard" className="btn-ghost">Skip for now</Link>
          )}
        </div>
      )}
    </div>
  );
}

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { LogOut, Trash2 } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { keys } from "../hooks/queries";
import { api, errorMessage, type User } from "../lib/api";
import { Alert, Modal } from "./ui";

/** "Log out everywhere" and "Delete account", at the bottom of Settings. */
export function AccountSecurity({ user }: { user: User }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState(false);
  const [confirm, setConfirm] = useState("");
  const signedOut = () => { qc.clear(); qc.setQueryData(keys.me, null); navigate("/login"); };
  const logoutAll = useMutation({ mutationFn: () => api.post("/auth/logout-all"), onSuccess: signedOut });
  const remove = useMutation({ mutationFn: () => api.delete("/auth/account", { data: { confirm } }), onSuccess: () => { qc.clear(); qc.setQueryData(keys.me, null); navigate("/"); } });
  return (
    <section>
      <h2 className="mb-3 text-base font-semibold">Security</h2>
      <div className="card divide-y divide-line px-5">
        <div className="flex flex-wrap items-center gap-4 py-4">
          <div className="min-w-0 flex-1"><p className="font-medium">Log out everywhere</p><p className="text-[13px] text-ink-2">Signs you out on every browser and device, including this one. Use it if you logged in on a shared computer.</p></div>
          <button className="btn-secondary" disabled={logoutAll.isPending} onClick={() => logoutAll.mutate()}><LogOut className="size-4" /> Log out everywhere</button>
        </div>
        <div className="flex flex-wrap items-center gap-4 py-4">
          <div className="min-w-0 flex-1"><p className="font-medium text-hard">Delete account</p><p className="text-[13px] text-ink-2">Permanently removes your account, notes, plans and history. This can't be undone.</p></div>
          <button className="btn-secondary border-hard/30 text-hard hover:bg-hard-soft" onClick={() => { setConfirm(""); setDeleting(true); }}><Trash2 className="size-4" /> Delete account</button>
        </div>
      </div>
      <Modal open={deleting} onClose={() => setDeleting(false)} title="Delete your account?"
        footer={<><button className="btn-ghost" onClick={() => setDeleting(false)}>Cancel</button><button className="btn-primary bg-hard hover:bg-hard/90" disabled={confirm.trim().toLowerCase() !== user.username.toLowerCase() || remove.isPending} onClick={() => remove.mutate()}>Delete forever</button></>}>
        <p className="text-[13px] text-ink-2">Everything in your account is deleted right away: problems, notes, revision history, plans, goals, mock interviews, friends and shared links. Your Chrome extension connection stops working too.</p>
        <label className="mt-4 block"><span className="label">Type <b className="text-ink">{user.username}</b> to confirm</span>
          <input className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" autoFocus /></label>
        {remove.isError && <div className="mt-3"><Alert>{errorMessage(remove.error)}</Alert></div>}
      </Modal>
      {logoutAll.isError && <div className="mt-3"><Alert>{errorMessage(logoutAll.error)}</Alert></div>}
    </section>
  );
}

import { useMutation } from "@tanstack/react-query";
import { AxiosError } from "axios";
import { clsx } from "clsx";
import { useEffect, useState, type FormEvent } from "react";
import { api, errorMessage, fieldErrors, type Difficulty, type ProblemItem, type ProblemStatus } from "../lib/api";
import { difficultyLabel, statusLabel } from "../lib/format";
import { useInvalidateProgress } from "../hooks/queries";
import { Alert, Field, Modal, Spinner } from "./ui";

const today = () => new Date().toISOString().slice(0, 10);
const empty = { leetcode: "", title: "", difficulty: "" as Difficulty | "", tags: "", url: "", solvedAt: today(), status: "SOLVED" as ProblemStatus };

export function AddProblemModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [mode, setMode] = useState<"leetcode" | "other">("leetcode");
  const [form, setForm] = useState(empty);
  const invalidate = useInvalidateProgress();

  const create = useMutation({
    mutationFn: async () => {
      const solvedAt = form.solvedAt === today() ? undefined : new Date(form.solvedAt + "T12:00:00").toISOString();
      const tags = form.tags.split(",").map((t) => t.trim()).filter(Boolean);
      const body = mode === "leetcode"
        ? { leetcode: form.leetcode, status: form.status, solvedAt, ...(form.title && form.difficulty ? { title: form.title, difficulty: form.difficulty, tags } : {}) }
        : { title: form.title, difficulty: form.difficulty || undefined, tags, url: form.url, source: "OTHER", status: form.status, solvedAt };
      return (await api.post<ProblemItem>("/problems", body)).data;
    },
    onSuccess: () => {
      invalidate();
      onClose();
    },
  });

  useEffect(() => {
    if (open) {
      setForm(empty);
      create.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const lookupFailed = create.error instanceof AxiosError && create.error.response?.data?.code === "leetcode_lookup_failed";
  const errors = fieldErrors(create.error);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate();
  };

  const difficultyPicker = (
    <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Difficulty">
      {(["EASY", "MEDIUM", "HARD"] as Difficulty[]).map((d) => (
        <button
          type="button"
          key={d}
          role="radio"
          aria-checked={form.difficulty === d}
          onClick={() => setForm({ ...form, difficulty: d })}
          className={clsx(
            "h-10 rounded-xl border text-sm font-medium transition-colors",
            form.difficulty === d
              ? { EASY: "border-easy bg-easy-soft text-easy", MEDIUM: "border-medium bg-medium-soft text-medium", HARD: "border-hard bg-hard-soft text-hard" }[d]
              : "border-line text-ink-2 hover:bg-canvas",
          )}
        >
          {difficultyLabel[d]}
        </button>
      ))}
    </div>
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Log a solved problem"
      footer={<>
        <button className="btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn-primary" form="add-problem" disabled={create.isPending}>{create.isPending && <Spinner />} Save</button>
      </>}
    >
      <div className="mb-5 grid grid-cols-2 rounded-xl bg-canvas p-1">
        {([["leetcode", "From LeetCode"], ["other", "Other platform or book"]] as const).map(([m, label]) => (
          <button key={m} type="button" onClick={() => { setMode(m); create.reset(); }}
            className={clsx("h-9 rounded-lg text-[13px] font-medium", mode === m ? "bg-surface text-ink shadow-sm" : "text-ink-2")}>{label}</button>
        ))}
      </div>
      <form id="add-problem" onSubmit={submit} className="space-y-4" noValidate>
        {create.error && !Object.keys(errors).length && <Alert tone={lookupFailed ? "info" : "error"}>{errorMessage(create.error)}</Alert>}
        {mode === "leetcode" ? (
          <>
            <Field label="LeetCode link or slug" hint="e.g. https://leetcode.com/problems/two-sum/">
              <input className="input" value={form.leetcode} onChange={set("leetcode")} placeholder="https://leetcode.com/problems/…" autoFocus />
            </Field>
            {lookupFailed && (
              <>
                <Field label="Title"><input className="input" value={form.title} onChange={set("title")} /></Field>
                <div><span className="label">Difficulty</span>{difficultyPicker}</div>
              </>
            )}
          </>
        ) : (
          <>
            <Field label="Problem title" error={errors.title}><input className="input" value={form.title} onChange={set("title")} placeholder="e.g. Aggressive Cows" autoFocus /></Field>
            <div><span className="label">Difficulty</span>{difficultyPicker}{errors.difficulty && <span className="mt-1 block text-xs text-hard">Pick a difficulty</span>}</div>
            <Field label="Topics" hint="Comma separated, e.g. Binary Search, Greedy"><input className="input" value={form.tags} onChange={set("tags")} /></Field>
            <Field label="Link (optional)" error={errors.url}><input className="input" value={form.url} onChange={set("url")} placeholder="https://…" /></Field>
          </>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Solved on"><input className="input" type="date" max={today()} value={form.solvedAt} onChange={set("solvedAt")} /></Field>
          <Field label="Status">
            <select className="input" value={form.status} onChange={set("status")}>
              {(Object.keys(statusLabel) as ProblemStatus[]).map((s) => <option key={s} value={s}>{statusLabel[s]}</option>)}
            </select>
          </Field>
        </div>
      </form>
    </Modal>
  );
}

import { clsx } from "clsx";
import { ChevronLeft, ChevronRight, ExternalLink, FileText, ListChecks, MoreHorizontal, NotebookPen, Plus, Search, Star, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { AddProblemModal } from "../components/AddProblemModal";
import { DifficultyBadge, EmptyState, Skeleton, StatusBadge } from "../components/ui";
import { useDeleteProblem, useProblems, useUpdateProblem } from "../hooks/queries";
import type { ProblemItem, ProblemStatus } from "../lib/api";
import { formatDate, hasAnyNote, problemLabel, statusLabel } from "../lib/format";

function RowMenu({ item }: { item: ProblemItem }) {
  const [open, setOpen] = useState(false);
  const update = useUpdateProblem();
  const remove = useDeleteProblem();
  const url = item.problem.url;
  return (
    <div className="relative">
      <button className="btn-ghost h-8 px-2" onClick={() => setOpen((o) => !o)} aria-label={`Actions for ${item.problem.title}`} aria-haspopup="menu"><MoreHorizontal className="size-4" /></button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div role="menu" className="card absolute right-0 z-20 mt-1 w-56 p-1.5 text-left">
            {url && <a role="menuitem" href={url} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-lg px-3 py-2 hover:bg-canvas"><ExternalLink className="size-4" /> Open problem</a>}
            <p className="px-3 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wider text-muted">Mark as</p>
            {(Object.keys(statusLabel) as ProblemStatus[]).map((s) => (
              <button key={s} role="menuitem" disabled={s === item.status} onClick={() => { update.mutate({ id: item.id, status: s }); setOpen(false); }}
                className="flex w-full items-center rounded-lg px-3 py-2 text-left hover:bg-canvas disabled:opacity-40">{statusLabel[s]}</button>
            ))}
            <div className="my-1 h-px bg-line" />
            <button role="menuitem" onClick={() => { if (confirm(`Remove "${item.problem.title}" from your list?`)) remove.mutate(item.id); setOpen(false); }}
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-hard hover:bg-hard-soft"><Trash2 className="size-4" /> Remove</button>
          </div>
        </>
      )}
    </div>
  );
}

function FavButton({ item }: { item: ProblemItem }) {
  const update = useUpdateProblem();
  const fav = update.isPending ? !item.favorite : item.favorite;
  return (
    <button className="btn-ghost h-8 px-2" onClick={() => update.mutate({ id: item.id, favorite: !item.favorite })} aria-pressed={fav} aria-label={fav ? "Remove from favorites" : "Add to favorites"}>
      <Star className={clsx("size-4", fav ? "fill-brand text-brand" : "text-line-strong")} />
    </button>
  );
}

const selectCls = "input h-10 w-auto max-w-[170px] pr-8 text-[13px]";

export function ProblemsPage() {
  const [params, setParams] = useSearchParams();
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState(params.get("q") ?? "");
  const filters = {
    q: params.get("q") ?? undefined,
    difficulty: params.get("difficulty") ?? undefined,
    status: params.get("status") ?? undefined,
    tag: params.get("tag") ?? undefined,
    mistake: params.get("mistake") ?? undefined,
    favorite: params.get("favorite") ?? undefined,
    sort: params.get("sort") ?? undefined,
    page: Number(params.get("page") ?? 1),
  };
  const { data, isLoading, isFetching } = useProblems(filters);

  const setParam = (key: string, value?: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    if (key !== "page") next.delete("page");
    setParams(next, { replace: true });
  };

  // Debounce typing into the search box.
  useEffect(() => {
    const t = setTimeout(() => { if ((params.get("q") ?? "") !== q.trim()) setParam("q", q.trim() || undefined); }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);
  useEffect(() => setQ(params.get("q") ?? ""), [params]);

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const hasFilters = ["q", "difficulty", "status", "tag", "mistake", "favorite"].some((k) => params.get(k));

  return (
    <>
      <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <h1 className="text-[28px] font-bold tracking-tight">Problems</h1>
          {data && <span className="rounded-full bg-primary-container px-2.5 py-0.5 text-xs font-medium text-on-primary-container">{data.total} tracked</span>}
        </div>
        <button className="btn-primary" onClick={() => setAdding(true)}><Plus className="size-4" /> Add Problem</button>
      </div>

      <div className="card mb-5 flex flex-wrap items-center gap-2.5 p-3.5">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input className="input border-transparent bg-canvas pl-9" placeholder="Filter by title, number or notes…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter problems" />
        </div>
        <select className={selectCls} value={filters.difficulty ?? ""} onChange={(e) => setParam("difficulty", e.target.value)} aria-label="Difficulty">
          <option value="">Difficulty: All</option><option value="EASY">Easy</option><option value="MEDIUM">Medium</option><option value="HARD">Hard</option>
        </select>
        <select className={selectCls} value={filters.status ?? ""} onChange={(e) => setParam("status", e.target.value)} aria-label="Status">
          <option value="">Status: All</option>
          {(Object.keys(statusLabel) as ProblemStatus[]).map((s) => <option key={s} value={s}>{statusLabel[s]}</option>)}
        </select>
        <select className={selectCls} value={filters.tag ?? ""} onChange={(e) => setParam("tag", e.target.value)} aria-label="Topic">
          <option value="">Topic: All</option>
          {data?.tags.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        {Boolean(data?.mistakes.length) && (
          <select className={selectCls} value={filters.mistake ?? ""} onChange={(e) => setParam("mistake", e.target.value)} aria-label="Mistake">
            <option value="">Mistake: All</option>
            {data?.mistakes.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        )}
        <button className={clsx("btn-secondary h-10 text-[13px]", filters.favorite && "border-brand-soft bg-primary-container text-primary")} onClick={() => setParam("favorite", filters.favorite ? undefined : "true")} aria-pressed={Boolean(filters.favorite)}>
          <Star className={clsx("size-4", filters.favorite && "fill-brand text-brand")} /> Favorites
        </button>
        <select className={selectCls} value={filters.sort ?? "recent"} onChange={(e) => setParam("sort", e.target.value === "recent" ? undefined : e.target.value)} aria-label="Sort">
          <option value="recent">Sort: Recently solved</option><option value="oldest">Oldest first</option><option value="title">Title A–Z</option><option value="difficulty">Hardest first</option>
        </select>
      </div>

      <div className={clsx("card overflow-hidden transition-opacity", isFetching && !isLoading && "opacity-70")}>
        {isLoading ? (
          <div className="space-y-3 p-5">{[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-10" />)}</div>
        ) : !data?.items.length ? (
          hasFilters ? (
            <EmptyState icon={<Search className="size-5" />} title="No matches" body="Try a different search or clear the filters." action={<button className="btn-secondary" onClick={() => setParams({})}>Clear filters</button>} />
          ) : (
            <EmptyState icon={<ListChecks className="size-5" />} title="Your problem list is empty" body="Connect LeetCode to import recent solves, or log a problem yourself." action={<button className="btn-primary" onClick={() => setAdding(true)}><Plus className="size-4" /> Add Problem</button>} />
          )
        ) : (
          <>
            <table className="hidden w-full text-left md:table">
              <thead className="border-b border-line text-xs text-ink-2">
                <tr>
                  <th className="px-5 py-3.5 font-medium">Problem</th>
                  <th className="px-3 py-3.5 font-medium">Difficulty</th>
                  <th className="px-3 py-3.5 font-medium">Topics</th>
                  <th className="px-3 py-3.5 font-medium">Date Solved</th>
                  <th className="px-3 py-3.5 font-medium">Status</th>
                  <th className="px-3 py-3.5 font-medium">Note</th>
                  <th className="px-3 py-3.5 text-right font-medium"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="stagger divide-y divide-line">
                {data.items.map((it) => (
                  <tr key={it.id} className="hover:bg-canvas/60">
                    <td className="px-5 py-3.5">
                      <Link to={`/problems/${it.id}`} className="font-semibold hover:text-primary">{problemLabel(it.problem)}</Link>
                      {it.problem.url && <a href={it.problem.url} target="_blank" rel="noreferrer" className="ml-1.5 inline-block align-middle text-muted hover:text-primary" aria-label={`Open ${it.problem.title} on ${it.problem.source === "LEETCODE" ? "LeetCode" : "the web"}`}><ExternalLink className="size-3.5" /></a>}
                      {it.problem.source !== "LEETCODE" && <span className="ml-2 rounded-full bg-canvas px-2 py-0.5 text-[10px] font-medium text-muted">{it.problem.source === "OTHER" ? "Other" : "Manual"}</span>}
                    </td>
                    <td className="px-3 py-3.5"><DifficultyBadge value={it.problem.difficulty} /></td>
                    <td className="max-w-[220px] truncate px-3 py-3.5 text-ink-2" title={it.problem.tags.join(", ")}>{it.problem.tags.slice(0, 2).join(" / ") || "—"}</td>
                    <td className={clsx("whitespace-nowrap px-3 py-3.5", it.solvedAt ? "text-ink-2" : "text-muted")}>{formatDate(it.solvedAt)}</td>
                    <td className="px-3 py-3.5"><StatusBadge value={it.status} /></td>
                    <td className="px-3 py-3.5">
                      <Link to={`/problems/${it.id}`} className={clsx("inline-flex items-center gap-1 whitespace-nowrap text-xs font-medium", hasAnyNote(it) ? "text-primary" : "text-muted hover:text-primary")}>
                        {hasAnyNote(it) ? <><FileText className="size-3.5" /> {Object.keys(it.note).length ? "Structured" : "Quick note"}</> : <><NotebookPen className="size-3.5" /> Add note</>}
                      </Link>
                    </td>
                    <td className="px-3 py-3.5"><div className="flex justify-end"><FavButton item={it} /><RowMenu item={it} /></div></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="stagger divide-y divide-line md:hidden">
              {data.items.map((it) => (
                <li key={it.id} className="flex items-start gap-3 p-4">
                  <div className="min-w-0 flex-1">
                    <Link to={`/problems/${it.id}`} className="font-semibold">{problemLabel(it.problem)}</Link>
                    <div className="mt-2 flex flex-wrap items-center gap-2"><DifficultyBadge value={it.problem.difficulty} /><StatusBadge value={it.status} /><span className="text-xs text-muted">{formatDate(it.solvedAt)}</span></div>
                  </div>
                  <FavButton item={it} /><RowMenu item={it} />
                </li>
              ))}
            </ul>
            {pages > 1 && (
              <div className="flex items-center justify-between border-t border-line px-5 py-3 text-[13px] text-ink-2">
                <span>Page {data.page} of {pages}</span>
                <div className="flex gap-2">
                  <button className="btn-secondary h-8 px-2.5" disabled={data.page <= 1} onClick={() => setParam("page", String(data.page - 1))} aria-label="Previous page"><ChevronLeft className="size-4" /></button>
                  <button className="btn-secondary h-8 px-2.5" disabled={data.page >= pages} onClick={() => setParam("page", String(data.page + 1))} aria-label="Next page"><ChevronRight className="size-4" /></button>
                </div>
              </div>
            )}
          </>
        )}
      </div>
      <AddProblemModal open={adding} onClose={() => setAdding(false)} />
    </>
  );
}

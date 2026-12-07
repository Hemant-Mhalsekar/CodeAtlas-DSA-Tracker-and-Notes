import { Braces, FileSpreadsheet, FolderDown } from "lucide-react";

const EXPORTS = [
  { href: "/api/export/notes.zip", icon: FolderDown, title: "Notes as Markdown", body: "A .zip with one file per problem: notes, approach, complexity, code and mistakes. Opens in Obsidian, Notion or any editor." },
  { href: "/api/export/problems.csv", icon: FileSpreadsheet, title: "Problems as CSV", body: "Every problem with difficulty, status, dates, patterns and revision info. Opens in Excel or Google Sheets." },
  { href: "/api/export/data.json", icon: Braces, title: "Everything as JSON", body: "All your data: problems, notes, revisions, plans, goals, focus sessions, mock interviews and achievements." },
];

/** Download your own data. Plain links: the browser saves the file with the session cookie. */
export function ExportData() {
  return (
    <section>
      <h2 className="mb-3 text-base font-semibold">Your data</h2>
      <div className="card divide-y divide-line">
        {EXPORTS.map(({ href, icon: Icon, title, body }) => (
          <div key={href} className="flex flex-wrap items-center gap-4 p-5">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary-container text-primary"><Icon className="size-5" /></span>
            <div className="min-w-0 flex-1 basis-60">
              <p className="font-medium">{title}</p>
              <p className="text-[13px] text-ink-2">{body}</p>
            </div>
            <a href={href} download className="btn-secondary">Download</a>
          </div>
        ))}
      </div>
    </section>
  );
}

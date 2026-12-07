import { Compass, Layers, Sparkles, Users } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { LearnProblemRow } from "../components/LearnBits";
import { Skeleton } from "../components/ui";
import { useDiscover } from "../hooks/queries";

function Section({ title, icon, hint, children, empty }: { title: string; icon: ReactNode; hint: string; children: ReactNode; empty?: ReactNode }) {
  return (
    <section className="card p-5">
      <h2 className="flex items-center gap-2 font-semibold">{icon}{title}</h2>
      <p className="mt-0.5 text-[13px] text-ink-2">{hint}</p>
      <div className="mt-2 divide-y divide-line">{children}</div>
      {empty}
    </section>
  );
}

export function DiscoverPage() {
  const { data, isLoading } = useDiscover();
  return (
    <>
      <div className="mb-7">
        <h1 className="text-[28px] font-bold tracking-tight">Discover</h1>
        <p className="mt-1 text-ink-2">What to solve next, picked from your skill map, your sheets and your friends.</p>
      </div>
      {isLoading || !data ? (
        <div className="grid gap-6 lg:grid-cols-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-64" />)}</div>
      ) : (
        <div className="stagger grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Section title="Strengthen weak spots" icon={<Sparkles className="size-4 text-brand" />} hint="Problems from the open topics where you've solved the least so far."
            empty={!data.weak.length && <p className="py-4 text-[13px] text-ink-2">You're strong across every open topic. Check the skill map for what's next.</p>}>
            {data.weak.map((p) => <LearnProblemRow key={p.slug} p={p} reason={p.reason} />)}
          </Section>
          <Section title="Explore new topics" icon={<Compass className="size-4 text-easy" />} hint="You've covered the basics these build on."
            empty={!data.explore.length && <p className="py-4 text-[13px] text-ink-2">No new topics unlocked right now. Keep going on the ones you're learning.</p>}>
            {data.explore.map((t) => (
              <div key={t.id} className="py-3">
                <Link to="/skill-map" className="font-medium hover:text-primary">{t.name}</Link>
                <p className="text-xs text-ink-2">{t.description}</p>
                {t.first && <div className="mt-1"><LearnProblemRow p={t.first} reason="Good first problem" dense /></div>}
              </div>
            ))}
          </Section>
          <Section title="Your friends solved these" icon={<Users className="size-4 text-primary" />} hint="Recent solves from friends that you haven't done yet."
            empty={!data.friends.length && <p className="py-4 text-[13px] text-ink-2"><Link to="/friends" className="font-medium text-primary hover:underline">Add friends</Link> to see what they're working on.</p>}>
            {data.friends.map((p) => <LearnProblemRow key={p.slug} p={p} reason={p.reason} />)}
          </Section>
          <Section title="Continue your sheets" icon={<Layers className="size-4 text-medium" />} hint="The next unsolved problem in each list."
            empty={!data.sheetNext.length && <p className="py-4 text-[13px] text-ink-2">You've finished every sheet. Impressive.</p>}>
            {data.sheetNext.map((p) => <LearnProblemRow key={p.slug + p.reason} p={p} reason={p.reason} />)}
          </Section>
        </div>
      )}
    </>
  );
}

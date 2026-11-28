import Link from "next/link";
import { requireOwner } from "@/lib/auth";
import { overview } from "@/lib/knowledge/repo";
import { CATEGORY_LABELS, type Category } from "@/lib/knowledge/types";
import { Empty, fmtDate, LinkButton, PageHeader, Panel, relTime, Section, Stat, UnitList } from "@/components/ui";

export const metadata = { title: "Overview" };

export default async function OverviewPage() {
  const owner = await requireOwner();
  const o = await overview(owner);
  const total = o.counts.reduce((a, c) => a + c.n, 0);
  const current = o.counts.filter((c) => c.status === "current").reduce((a, c) => a + c.n, 0);
  const byCat = new Map<string, number>();
  for (const c of o.counts) byCat.set(c.category, (byCat.get(c.category) ?? 0) + c.n);
  const src = Object.fromEntries(o.sources.map((s) => [s.status, s.n])) as Record<string, number>;
  const srcTotal = o.sources.reduce((a, s) => a + s.n, 0);
  const review = Object.fromEntries(o.review.map((r) => [r.review_state, r.n])) as Record<string, number>;
  const ledgerTotal = o.ledger.reduce((a, l) => a + l.n, 0);
  const linked = o.ledger.find((l) => l.disposition === "LINK")?.n ?? 0;

  return (
    <>
      <PageHeader
        title="Overview"
        subtitle={total ? `${total} approved knowledge units (${current} current, ${total - current} historical)${(review.inbox ?? 0) + (review.conflict ?? 0) ? ` · ${(review.inbox ?? 0) + (review.conflict ?? 0)} awaiting review` : ""}` : "Your knowledge base is empty."}
        actions={<><LinkButton href="/knowledge/new">New knowledge</LinkButton><LinkButton href="/context" variant="primary">Build AI context</LinkButton></>}
      />

      <Panel className="mb-8 grid grid-cols-2 lg:grid-cols-4 lg:divide-x divide-line [&>*]:border-line max-lg:[&>*:nth-child(-n+2)]:border-b">
        <Stat label="Approved knowledge" value={total} hint={`${byCat.size} categories`} href="/search" />
        <Stat label="Awaiting review" value={(review.inbox ?? 0) + (review.conflict ?? 0)} hint={review.conflict ? `${review.conflict} conflicts` : "no conflicts"} href="/review" />
        <Stat label="Sources processed" value={`${src.processed ?? 0}/${srcTotal}`} hint={src.inaccessible ? `${src.inaccessible} inaccessible` : "inventoried sources"} href="/migration" />
        <Stat label="Duplicates avoided" value={linked} hint={`${ledgerTotal} migration decisions`} href="/migration" />
      </Panel>

      <div className="grid gap-x-8 lg:grid-cols-2">
        <Section title="Active projects" action={<Link href="/projects" className="text-[12px] text-accent">All projects</Link>}>
          {o.projects.length ? (
            <ul className="divide-y divide-line rounded-lg border border-line bg-panel">
              {o.projects.map((p) => (
                <li key={p.id}>
                  <Link href={`/projects/${p.id}`} className="flex items-baseline justify-between gap-3 px-4 py-2.5 hover:bg-sunken">
                    <span className="min-w-0">
                      <span className="font-medium">{p.name}</span>
                      {p.project_status ? <span className="ml-2 text-[12px] text-faint">{p.project_status}</span> : null}
                      {p.summary ? <span className="block truncate text-muted">{p.summary}</span> : null}
                    </span>
                    <span className="shrink-0 text-[12px] tabular-nums text-faint">{p.units} units</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : <Empty title="No projects yet" />}
        </Section>

        <Section title="Current goals">
          <UnitList units={o.goals} showCategory={false} empty={<Empty title="No current goals recorded" />} />
        </Section>

        <Section title="Upcoming commitments & deadlines">
          <UnitList units={o.upcoming} empty={<Empty title="Nothing dated in the future" />} />
        </Section>

        <Section title="Open decisions" action={<Link href="/decisions" className="text-[12px] text-accent">Decision history</Link>}>
          <UnitList units={o.openDecisions} showCategory={false} empty={<Empty title="No open decisions" />} />
        </Section>

        <Section title="Recently updated">
          <UnitList units={o.recent} empty={<Empty title="No knowledge yet"><Link className="text-accent" href="/knowledge/new">Add the first unit</Link> or import a bundle in Settings.</Empty>} />
        </Section>

        <Section title="Coverage by category">
          {byCat.size ? (
            <Panel className="px-4 py-3">
              <ul className="space-y-1.5">
                {[...byCat.entries()].sort((a, b) => b[1] - a[1]).map(([cat, n]) => (
                  <li key={cat} className="grid grid-cols-[9rem_1fr_2.5rem] items-center gap-3 text-[13px]">
                    <Link href={`/search?category=${cat}`} className="truncate text-muted hover:text-text">{CATEGORY_LABELS[cat as Category] ?? cat}</Link>
                    <span className="h-1.5 rounded-full bg-sunken"><span className="block h-1.5 rounded-full bg-accent" style={{ width: `${Math.max(4, (n / Math.max(...byCat.values())) * 100)}%` }} /></span>
                    <span className="text-right tabular-nums text-faint">{n}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : <Empty title="No coverage yet" />}
          <h3 className="mb-2 mt-6 text-[12px] font-semibold uppercase tracking-[0.06em] text-muted">Recent changes</h3>
          {o.revisions.length ? (
            <ul className="space-y-1 text-[13px]">
              {o.revisions.map((r, i) => (
                <li key={i} className="flex justify-between gap-3">
                  <span className="truncate"><span className="text-faint">{r.op === "insert" ? "Added" : r.op === "update" ? "Edited" : "Deleted"}</span>{" "}
                    {r.op === "delete" ? r.title : <Link href={`/knowledge/${r.unit_id}`} className="hover:text-accent">{r.title}</Link>}</span>
                  <span className="shrink-0 text-faint" title={fmtDate(r.changed_at)}>{relTime(r.changed_at)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-muted">No changes yet.</p>}
        </Section>
      </div>
    </>
  );
}

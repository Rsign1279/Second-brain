import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOwner } from "@/lib/auth";
import { getEntity } from "@/lib/knowledge/repo";
import type { UnitRow } from "@/lib/knowledge/repo";
import { CATEGORY_LABELS, type Category } from "@/lib/knowledge/types";
import { Badge, Empty, LinkButton, PageHeader, Section, UnitList } from "@/components/ui";

/** Project facets: units may set details.facet; otherwise their category decides the section. */
const FACETS: { key: string; title: string; match: (u: UnitRow) => boolean }[] = [
  { key: "overview", title: "Overview, mission & purpose", match: (u) => u.category === "project" && !u.details?.facet },
  { key: "architecture", title: "Technical architecture", match: (u) => u.details?.facet === "architecture" || (u.category === "technical" && !u.details?.facet) },
  { key: "decision", title: "Decisions", match: (u) => u.category === "decision" },
  { key: "research", title: "Research & experiments", match: (u) => u.category === "research" || u.details?.facet === "experiment" },
  { key: "metric", title: "Metrics & results", match: (u) => u.details?.facet === "metric" },
  { key: "achievement", title: "Accomplishments", match: (u) => u.category === "achievement" },
  { key: "limitation", title: "Known limitations & open issues", match: (u) => u.details?.facet === "limitation" || u.details?.facet === "open_issue" },
  { key: "roadmap", title: "Roadmap & active tasks", match: (u) => ["task", "commitment", "goal"].includes(u.category) || u.details?.facet === "roadmap" },
  { key: "version", title: "Version history & milestones", match: (u) => u.category === "event" || u.details?.facet === "version" },
  { key: "link", title: "External links", match: (u) => u.details?.facet === "link" },
];

export async function EntityView({ id, project }: { id: string; project?: boolean }) {
  const owner = await requireOwner();
  const data = await getEntity(owner, id);
  if (!data) notFound();
  const { entity: e, units, related } = data;
  const used = new Set<string>();
  const sections = project
    ? FACETS.map((f) => {
        const list = units.filter((u) => !used.has(u.id) && f.match(u));
        list.forEach((u) => used.add(u.id));
        return { title: f.title, list };
      })
    : [];
  const rest = units.filter((u) => !used.has(u.id));
  const byCat = new Map<string, typeof units>();
  for (const u of rest) byCat.set(u.category, [...(byCat.get(u.category) ?? []), u]);
  const people = related.filter((r) => r.kind === "person" || r.kind === "organization" || r.kind === "institution");
  const otherRelated = related.filter((r) => !people.includes(r));
  const status = typeof e.details?.status === "string" ? e.details.status : "";

  return (
    <>
      <PageHeader
        title={e.name}
        subtitle={<span className="flex flex-wrap items-center gap-1.5"><Badge>{e.kind}</Badge>{status ? <Badge tone="accent">{status}</Badge> : null}{e.aliases.length ? <span>Also known as {e.aliases.join(", ")}</span> : null}</span>}
        actions={<><LinkButton href={`/entities/${e.id}/edit`}>Edit</LinkButton><LinkButton href={`/knowledge/new?entity=${e.id}${project ? "&category=project" : ""}`}>Add knowledge</LinkButton><LinkButton href={`/context?preset=project&entity=${e.id}`} variant="primary">AI context</LinkButton></>}
      />
      {e.summary ? <p className="mb-8 max-w-3xl text-[15px] leading-7">{e.summary}</p> : null}
      <div className="grid gap-8 lg:grid-cols-[1fr_15rem]">
        <div>
          {units.length === 0 ? <Empty title="No knowledge linked yet" /> : null}
          {sections.map((s) => s.list.length ? <Section key={s.title} title={`${s.title} (${s.list.length})`}><UnitList units={s.list} /></Section> : null)}
          {[...byCat.entries()].map(([cat, list]) => (
            <Section key={cat} title={`${CATEGORY_LABELS[cat as Category] ?? cat} (${list.length})`}><UnitList units={list} showCategory={false} /></Section>
          ))}
        </div>
        <aside className="space-y-6 text-[13px]">
          <div>
            <h3 className="mb-1 font-semibold text-muted">{project ? "Collaborators & organizations" : "People & organizations"}</h3>
            {people.length ? <ul className="space-y-0.5">{people.map((r) => <li key={r.id}><Link href={`/entities/${r.id}`} className="hover:text-accent">{r.name}</Link> <span className="text-faint">· {r.shared} shared</span></li>)}</ul> : <p className="text-faint">None linked</p>}
          </div>
          <div>
            <h3 className="mb-1 font-semibold text-muted">Related</h3>
            {otherRelated.length ? <ul className="space-y-0.5">{otherRelated.map((r) => <li key={r.id}><Link href={r.kind === "project" ? `/projects/${r.id}` : `/entities/${r.id}`} className="hover:text-accent">{r.name}</Link> <span className="text-faint">· {r.kind}</span></li>)}</ul> : <p className="text-faint">None</p>}
          </div>
          <div>
            <h3 className="mb-1 font-semibold text-muted">Evidence</h3>
            <p>{units.reduce((a, u) => a + (u.ref_count ?? 0), 0)} source references across {units.length} units</p>
          </div>
        </aside>
      </div>
    </>
  );
}

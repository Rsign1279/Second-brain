import { requireOwner } from "@/lib/auth";
import { listUnits } from "@/lib/knowledge/repo";
import { CATEGORY_LABELS, type Category } from "@/lib/knowledge/types";
import { Empty, LinkButton, PageHeader, Section, UnitList } from "@/components/ui";

export type Group = { title: string; categories: Category[]; order?: "updated" | "event" };

/** Shared page for domain views (personal, academics, professional, decisions). */
export async function CategoryPage({ title, subtitle, groups, searchParams }: {
  title: string; subtitle: string; groups: Group[]; searchParams: Record<string, string | string[] | undefined>;
}) {
  const owner = await requireOwner();
  const view = searchParams.view === "historical" ? "historical" : searchParams.view === "all" ? "all" : "current";
  const results = await Promise.all(groups.map((g) => listUnits(owner, {
    categories: g.categories, status: view === "all" ? undefined : view, order: g.order ?? "updated", limit: 200,
  })));
  const total = results.reduce((a, r) => a + r.length, 0);
  const tab = (v: string, l: string) => (
    <a href={`?view=${v}`} aria-current={view === v ? "page" : undefined}
      className={`rounded-md px-2.5 py-1 text-[13px] ${view === v ? "bg-sunken font-medium" : "text-muted hover:text-text"}`}>{l}</a>
  );
  return (
    <>
      <PageHeader title={title} subtitle={subtitle}
        actions={<LinkButton href={`/knowledge/new?category=${groups[0].categories[0]}`}>Add</LinkButton>} />
      <div className="mb-6 flex gap-1" role="tablist" aria-label="Time scope">{tab("current", "Current")}{tab("historical", "Historical")}{tab("all", "All")}</div>
      {total === 0 ? <Empty title={`No ${view === "all" ? "" : view + " "}knowledge here yet`}>Knowledge in {groups.flatMap((g) => g.categories).map((c) => CATEGORY_LABELS[c]).join(", ")} appears here.</Empty> : null}
      {groups.map((g, i) => results[i].length ? (
        <Section key={g.title} title={`${g.title} (${results[i].length})`}>
          <UnitList units={results[i]} showCategory={g.categories.length > 1} />
        </Section>
      ) : null)}
    </>
  );
}

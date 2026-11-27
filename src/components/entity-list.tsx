import Link from "next/link";
import { requireOwner } from "@/lib/auth";
import { listEntities } from "@/lib/knowledge/repo";
import { Empty, LinkButton, PageHeader, Section } from "@/components/ui";

export async function EntityList({ title, subtitle, groups, newKind }: { title: string; subtitle: string; groups: { title: string; kinds: string[] }[]; newKind: string }) {
  const owner = await requireOwner();
  const all = await listEntities(owner, groups.flatMap((g) => g.kinds));
  return (
    <>
      <PageHeader title={title} subtitle={subtitle} actions={<LinkButton href={`/entities/new?kind=${newKind}`}>New</LinkButton>} />
      {all.length === 0 ? <Empty title="Nothing here yet" /> : null}
      {groups.map((g) => {
        const list = all.filter((e) => g.kinds.includes(e.kind));
        return list.length ? (
          <Section key={g.title} title={`${g.title} (${list.length})`}>
            <ul className="grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2">
              {list.map((e) => (
                <li key={e.id} className="bg-panel">
                  <Link href={e.kind === "project" ? `/projects/${e.id}` : `/entities/${e.id}`} className="block h-full px-4 py-3 hover:bg-sunken">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-medium">{e.name}</span>
                      <span className="shrink-0 text-[12px] tabular-nums text-faint">{e.unit_count} units</span>
                    </div>
                    {e.summary ? <p className="mt-0.5 line-clamp-2 text-muted">{e.summary}</p> : null}
                    {e.aliases.length ? <p className="mt-0.5 truncate text-[12px] text-faint">aka {e.aliases.join(", ")}</p> : null}
                  </Link>
                </li>
              ))}
            </ul>
          </Section>
        ) : null;
      })}
    </>
  );
}

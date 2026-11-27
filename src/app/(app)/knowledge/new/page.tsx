import { requireOwner } from "@/lib/auth";
import { getUnit, listEntities } from "@/lib/knowledge/repo";
import { PageHeader } from "@/components/ui";
import { UnitForm } from "@/components/unit-form";

export const metadata = { title: "New knowledge" };

export default async function NewUnitPage(props: PageProps<"/knowledge/new">) {
  const owner = await requireOwner();
  const sp = await props.searchParams;
  const entity = typeof sp.entity === "string" ? sp.entity : undefined;
  const category = typeof sp.category === "string" ? sp.category : undefined;
  const supersedes = typeof sp.supersedes === "string" ? sp.supersedes : undefined;
  const entities = await listEntities(owner);
  const base = supersedes ? await getUnit(owner, supersedes) : null;
  return (
    <>
      <PageHeader title={base ? `Update “${base.unit.title}”` : "New knowledge"} subtitle={base ? "The old version stays in history and is marked superseded." : "Add one atomic, self-contained piece of knowledge."} />
      <UnitForm
        entities={entities}
        selected={base ? base.entities.map((e) => e.id) : entity ? [entity] : []}
        supersedes={base?.unit.id}
        unit={base ? { ...base.unit, id: undefined, status: "current" } : { category }}
      />
    </>
  );
}

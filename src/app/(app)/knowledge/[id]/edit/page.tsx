import { notFound } from "next/navigation";
import { requireOwner } from "@/lib/auth";
import { getUnit, listEntities } from "@/lib/knowledge/repo";
import { PageHeader } from "@/components/ui";
import { UnitForm } from "@/components/unit-form";

export const metadata = { title: "Edit knowledge" };

export default async function EditUnitPage(props: PageProps<"/knowledge/[id]/edit">) {
  const owner = await requireOwner();
  const { id } = await props.params;
  const [data, entities] = await Promise.all([getUnit(owner, id), listEntities(owner)]);
  if (!data) notFound();
  return (
    <>
      <PageHeader title="Edit knowledge" subtitle="Every edit is kept in the revision history." />
      <UnitForm unit={data.unit} entities={entities} selected={data.entities.map((e) => e.id)} />
    </>
  );
}

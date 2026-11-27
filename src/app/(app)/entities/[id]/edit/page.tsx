import { notFound } from "next/navigation";
import { EntityForm } from "@/components/entity-form";
import { PageHeader, btn } from "@/components/ui";
import { ConfirmButton } from "@/components/confirm-button";
import { requireOwner } from "@/lib/auth";
import { getEntity } from "@/lib/knowledge/repo";
import { removeEntity } from "../../../actions";
export const metadata = { title: "Edit entity" };
export default async function Page(props: PageProps<"/entities/[id]/edit">) {
  const owner = await requireOwner();
  const { id } = await props.params;
  const data = await getEntity(owner, id);
  if (!data) notFound();
  return (
    <>
      <PageHeader title={`Edit ${data.entity.name}`} />
      <EntityForm entity={data.entity} />
      <form action={removeEntity} className="mt-10 border-t border-line pt-6">
        <input type="hidden" name="id" value={id} />
        <ConfirmButton className={btn.danger} message="Delete this entity? Knowledge units stay, but lose this link.">Delete entity</ConfirmButton>
      </form>
    </>
  );
}

import { redirect } from "next/navigation";
import { EntityView } from "@/components/entity-view";
import { requireOwner } from "@/lib/auth";
import { getEntity } from "@/lib/knowledge/repo";
export const metadata = { title: "Entity" };
export default async function Page(props: PageProps<"/entities/[id]">) {
  const { id } = await props.params;
  const owner = await requireOwner();
  const e = await getEntity(owner, id);
  if (e?.entity.kind === "project") redirect(`/projects/${id}`);
  return <EntityView id={id} />;
}

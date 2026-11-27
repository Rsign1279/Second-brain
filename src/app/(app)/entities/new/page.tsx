import { EntityForm } from "@/components/entity-form";
import { PageHeader } from "@/components/ui";
import { requireOwner } from "@/lib/auth";
export const metadata = { title: "New entity" };
export default async function Page(props: PageProps<"/entities/new">) {
  await requireOwner();
  const sp = await props.searchParams;
  return <><PageHeader title="New project, person or organization" /><EntityForm kind={typeof sp.kind === "string" ? sp.kind : undefined} /></>;
}

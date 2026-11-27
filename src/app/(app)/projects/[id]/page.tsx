import { EntityView } from "@/components/entity-view";
export const metadata = { title: "Project" };
export default async function Page(props: PageProps<"/projects/[id]">) {
  const { id } = await props.params;
  return <EntityView id={id} project />;
}

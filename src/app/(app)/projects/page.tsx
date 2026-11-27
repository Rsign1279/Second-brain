import { EntityList } from "@/components/entity-list";
export const metadata = { title: "Projects" };
export default function Page() {
  return <EntityList title="Projects" subtitle="Every project and venture, with historical names merged as aliases." newKind="project"
    groups={[{ title: "Projects", kinds: ["project"] }]} />;
}

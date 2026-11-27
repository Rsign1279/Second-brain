import { EntityList } from "@/components/entity-list";
export const metadata = { title: "People & organizations" };
export default function Page() {
  return <EntityList title="People & organizations" subtitle="Mentors, collaborators, institutions and organizations, linked to the knowledge they appear in." newKind="person"
    groups={[{ title: "People", kinds: ["person"] }, { title: "Organizations", kinds: ["organization"] }, { title: "Institutions", kinds: ["institution"] }, { title: "Tools, places & other", kinds: ["tool", "place", "other"] }]} />;
}

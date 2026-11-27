import { CategoryPage } from "@/components/category-page";
export const metadata = { title: "Personal context" };
export default async function Page(props: PageProps<"/personal">) {
  return <CategoryPage title="Personal context" subtitle="Background, interests, values, preferences and durable instructions for AI assistants."
    searchParams={await props.searchParams}
    groups={[
      { title: "Durable instructions for AI assistants", categories: ["instruction"] },
      { title: "Preferences & communication", categories: ["preference"] },
      { title: "Background & identity", categories: ["personal"], order: "event" },
      { title: "Goals & ambitions", categories: ["goal"] },
      { title: "Working systems & workflows", categories: ["workflow"] },
      { title: "Milestones", categories: ["event"], order: "event" },
    ]} />;
}

import { CategoryPage } from "@/components/category-page";
export const metadata = { title: "Technical, research & tasks" };
export default async function Page(props: PageProps<"/technical">) {
  return <CategoryPage title="Technical, research & tasks" subtitle="Architecture and configuration knowledge, lessons learned, research, open tasks, relationships and everything else."
    searchParams={await props.searchParams}
    groups={[
      { title: "Technical knowledge & lessons", categories: ["technical"] },
      { title: "Research & experiments", categories: ["research"], order: "event" },
      { title: "Tasks", categories: ["task"], order: "event" },
      { title: "Relationships", categories: ["relationship"] },
      { title: "Other", categories: ["other"] },
    ]} />;
}

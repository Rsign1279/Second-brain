import { CategoryPage } from "@/components/category-page";
export const metadata = { title: "Experience & achievements" };
export default async function Page(props: PageProps<"/professional">) {
  return <CategoryPage title="Experience & achievements" subtitle="Internships, roles, leadership, competitions and measurable accomplishments, each with its evidence."
    searchParams={await props.searchParams}
    groups={[
      { title: "Achievements & recognition", categories: ["achievement"], order: "event" },
      { title: "Experience & roles", categories: ["professional"], order: "event" },
    ]} />;
}

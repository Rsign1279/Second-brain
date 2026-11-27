import { CategoryPage } from "@/components/category-page";
export const metadata = { title: "Academics" };
export default async function Page(props: PageProps<"/academics">) {
  return <CategoryPage title="Academics" subtitle="Education, courses, applications, scholarships, admissions research and academic deadlines."
    searchParams={await props.searchParams}
    groups={[{ title: "Academic history, applications & requirements", categories: ["academic"], order: "event" }]} />;
}

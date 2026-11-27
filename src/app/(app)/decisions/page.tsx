import { CategoryPage } from "@/components/category-page";
export const metadata = { title: "Decisions" };
export default async function Page(props: PageProps<"/decisions">) {
  return <CategoryPage title="Decision history" subtitle="Important decisions with their alternatives, reasoning, outcomes and what superseded them."
    searchParams={await props.searchParams}
    groups={[{ title: "Decisions", categories: ["decision"], order: "event" }, { title: "Commitments", categories: ["commitment"], order: "event" }]} />;
}

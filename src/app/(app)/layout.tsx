import { Nav } from "@/components/nav";
import { requireOwner } from "@/lib/auth";
import { withUser } from "@/lib/db";


export default async function AppLayout({ children }: LayoutProps<"/">) {
  const owner = await requireOwner();
  const reviewCount = await withUser(owner.id, async (c) =>
    (await c.query(`select count(*)::int n from knowledge_units where review_state in ('inbox','conflict')`)).rows[0].n as number);
  return (
    <div className="md:flex">
      <Nav email={owner.email} reviewCount={reviewCount} />
      <main id="main" className="min-w-0 flex-1 px-4 pb-16 pt-6 md:px-10 md:pt-10">
        <div className="mx-auto max-w-5xl">{children}</div>
      </main>
    </div>
  );
}

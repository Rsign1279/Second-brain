import Link from "next/link";
import { requireOwner } from "@/lib/auth";
import { listEntities, listUnits, search } from "@/lib/knowledge/repo";
import { CATEGORIES, CATEGORY_LABELS } from "@/lib/knowledge/types";
import { btn, Empty, input, label, PageHeader, UnitList } from "@/components/ui";

export const metadata = { title: "Search" };

export default async function SearchPage(props: PageProps<"/search">) {
  const owner = await requireOwner();
  const sp = await props.searchParams;
  const one = (k: string) => (Array.isArray(sp[k]) ? sp[k]![0] : (sp[k] as string | undefined)) ?? "";
  const q = one("q");
  const category = one("category");
  const status = one("status");
  const entity = one("entity");
  const from = one("from");
  const to = one("to");
  const evidence = one("evidence");
  const reviewView = one("review");
  const valid = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
  const filter = {
    categories: category && (CATEGORIES as readonly string[]).includes(category) ? [category] : undefined,
    status: status === "current" || status === "historical" ? status : undefined,
    entityId: /^[0-9a-f-]{36}$/i.test(entity) ? entity : undefined,
    from: valid(from) ? from : undefined,
    to: valid(to) ? to : undefined,
    hasEvidence: evidence === "with" ? true : evidence === "without" ? false : undefined,
    reviewState: reviewView === "rejected" || reviewView === "inbox" ? reviewView : undefined,
  };
  const badCategory = Boolean(category) && !(CATEGORIES as readonly string[]).includes(category);
  const LIMIT = q ? 50 : 100;
  const [result, projects] = await Promise.all([
    q ? search(owner, q, { ...filter, limit: LIMIT }) : listUnits(owner, { ...filter, limit: LIMIT }).then((hits) => ({ hits, entities: [] })),
    listEntities(owner, ["project", "person", "organization", "institution"]),
  ]);
  const filtered = Boolean(category || status || entity || from || to || evidence || reviewView);
  const capped = result.hits.length >= LIMIT;
  const countText = q
    ? `${capped ? `Top ${LIMIT}` : result.hits.length} result${result.hits.length === 1 ? "" : "s"} for “${q}”${capped ? " — refine the query or add filters to narrow it" : ""}`
    : capped ? `Showing the ${LIMIT} most recently updated matches — add filters to narrow` : `${result.hits.length} matching unit${result.hits.length === 1 ? "" : "s"}`;

  return (
    <>
      <PageHeader title="Search" subtitle={q || filtered ? countText : "Search everything, or filter to browse."} />
      {badCategory ? <p role="status" className="mb-4 rounded-md border border-line px-3 py-2 text-warn">Unknown category “{category}” — showing all categories.</p> : null}
      <form className="mb-6 space-y-3" role="search">
        <div className="flex gap-2">
          <label htmlFor="q" className="sr-only">Query</label>
          <input id="q" name="q" defaultValue={q} autoFocus placeholder='Words, "exact phrase", -exclude, project or person name' className={`${input} h-9 text-[14px]`} />
          <button className={btn.primary + " h-9"}>Search</button>
        </div>
        <details open={filtered} className="rounded-lg border border-line bg-panel px-4 py-2">
          <summary className="cursor-pointer select-none text-[13px] text-muted">Filters{filtered ? " (active)" : ""}</summary>
          <div className="grid gap-3 py-3 sm:grid-cols-3">
            <div>
              <label htmlFor="category" className={label}>Category</label>
              <select id="category" name="category" defaultValue={category} className={input}>
                <option value="">Any</option>
                {CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="entity" className={label}>Project, person or organization</label>
              <select id="entity" name="entity" defaultValue={entity} className={input}>
                <option value="">Any</option>
                {projects.map((e) => <option key={e.id} value={e.id}>{e.name} ({e.kind})</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="status" className={label}>State</label>
              <select id="status" name="status" defaultValue={status} className={input}>
                <option value="">Current and historical</option>
                <option value="current">Current only</option>
                <option value="historical">Historical / superseded only</option>
              </select>
            </div>
            <div>
              <label htmlFor="from" className={label}>Event date from</label>
              <input id="from" name="from" type="date" defaultValue={from} className={input} />
            </div>
            <div>
              <label htmlFor="to" className={label}>Event date to</label>
              <input id="to" name="to" type="date" defaultValue={to} className={input} />
            </div>
            <div>
              <label htmlFor="evidence" className={label}>Evidence</label>
              <select id="evidence" name="evidence" defaultValue={evidence} className={input}>
                <option value="">Any</option>
                <option value="with">Has source evidence</option>
                <option value="without">No source evidence</option>
              </select>
            </div>
            <div>
              <label htmlFor="review" className={label}>Review state</label>
              <select id="review" name="review" defaultValue={reviewView} className={input}>
                <option value="">Approved (live)</option>
                <option value="inbox">Awaiting review</option>
                <option value="rejected">Rejected</option>
              </select>
            </div>
          </div>
          <div className="flex gap-2 pb-2">
            <button className={btn.secondary}>Apply</button>
            <Link href={q ? `/search?q=${encodeURIComponent(q)}` : "/search"} className={btn.ghost}>Clear filters</Link>
          </div>
        </details>
      </form>

      {result.entities.length ? (
        <div className="mb-4 flex flex-wrap gap-2">
          {result.entities.map((e) => (
            <Link key={e.id} href={e.kind === "project" ? `/projects/${e.id}` : `/entities/${e.id}`} className="rounded-md border border-line bg-panel px-2.5 py-1 text-[13px] hover:bg-sunken">
              {e.name} <span className="text-faint">· {e.kind}</span>
            </Link>
          ))}
        </div>
      ) : null}

      <UnitList units={result.hits} empty={<Empty title={q ? "No matches" : "No knowledge matches these filters"}>Try fewer words, an alias, or remove filters.</Empty>} />
    </>
  );
}

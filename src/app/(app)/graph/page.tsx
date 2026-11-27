import Link from "next/link";
import { requireOwner } from "@/lib/auth";
import { graph, listEntities } from "@/lib/knowledge/repo";
import { ENTITY_KINDS } from "@/lib/knowledge/types";
import { btn, Empty, input, label, PageHeader, Panel, Section } from "@/components/ui";
import { GraphCanvas, type GEdge, type GNode } from "@/components/graph-canvas";

export const metadata = { title: "Knowledge graph" };

const MAX_NODES = 150;
const UUID = /^[0-9a-f-]{36}$/i;

export default async function GraphPage(props: PageProps<"/graph">) {
  const owner = await requireOwner();
  const sp = await props.searchParams;
  const all = (k: string) => (Array.isArray(sp[k]) ? (sp[k] as string[]) : sp[k] ? [sp[k] as string] : []);
  const kinds = all("kind").filter((k): k is (typeof ENTITY_KINDS)[number] => (ENTITY_KINDS as readonly string[]).includes(k));
  const minRaw = Number(all("min")[0] ?? 1);
  const min = Number.isInteger(minRaw) ? Math.min(5, Math.max(1, minRaw)) : 1;
  const focusParam = all("focus")[0] ?? "";
  const focusId = UUID.test(focusParam) ? focusParam : "";

  const entities = (await listEntities(owner)).filter((e) => e.unit_count > 0);
  const focusEntity = focusId ? entities.find((e) => e.id === focusId) : undefined;
  const selected = kinds.length ? kinds : [...ENTITY_KINDS];
  const queryKinds = focusEntity && !selected.includes(focusEntity.kind as never) ? [...selected, focusEntity.kind] : selected;
  const g = await graph(owner, queryKinds.length === ENTITY_KINDS.length ? undefined : queryKinds, min);

  let nodes = g.nodes.filter((n) => selected.includes(n.kind as never) || n.id === focusId);
  let edges = g.edges;
  if (focusId) {
    edges = edges.filter((e) => e.source === focusId || e.target === focusId);
    const keep = new Set([focusId, ...edges.flatMap((e) => [e.source, e.target])]);
    nodes = nodes.filter((n) => keep.has(n.id));
  }
  const nodeIds = new Set(nodes.map((n) => n.id));
  edges = edges.filter((e) => nodeIds.has(e.source) && nodeIds.has(e.target));

  // Only connected nodes are drawn; the rest are counted.
  const weight = new Map<string, number>();
  for (const e of edges) {
    weight.set(e.source, (weight.get(e.source) ?? 0) + e.shared);
    weight.set(e.target, (weight.get(e.target) ?? 0) + e.shared);
  }
  const connected = nodes.filter((n) => weight.has(n.id));
  const isolated = nodes.length - connected.length;
  const ranked = [...connected].sort((a, b) => (weight.get(b.id)! - weight.get(a.id)!) || b.units - a.units || a.name.localeCompare(b.name));
  const truncated = ranked.length > MAX_NODES;
  const shown: GNode[] = ranked.slice(0, MAX_NODES).map((n) => ({ id: n.id, name: n.name, kind: n.kind, units: n.units }));
  const shownIds = new Set(shown.map((n) => n.id));
  const shownEdges: GEdge[] = edges
    .filter((e) => shownIds.has(e.source) && shownIds.has(e.target))
    .map((e) => ({ source: e.source, target: e.target, shared: e.shared, examples: e.examples ?? [] }))
    .sort((a, b) => b.shared - a.shared);
  const name = new Map(shown.map((n) => [n.id, n.name]));
  const filtered = kinds.length > 0 || min > 1 || Boolean(focusId);

  return (
    <>
      <PageHeader
        title="Knowledge graph"
        subtitle="Entities connected when they appear in the same knowledge units. Only stored links are shown."
      />

      <form method="get" action="/graph" className="mb-5 rounded-lg border border-line bg-panel p-4">
        <fieldset className="mb-3">
          <legend className={label}>Entity kinds {kinds.length === 0 ? <span className="text-faint">(all shown)</span> : null}</legend>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
            {ENTITY_KINDS.map((k) => (
              <label key={k} className="inline-flex items-center gap-1.5 capitalize">
                <input type="checkbox" name="kind" value={k} defaultChecked={kinds.includes(k)} className="h-4 w-4 accent-[var(--accent)]" />
                {k}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-3 sm:grid-cols-[10rem_minmax(0,1fr)_auto] sm:items-end">
          <div>
            <label htmlFor="min" className={label}>Minimum shared units</label>
            <select id="min" name="min" defaultValue={String(min)} className={input}>
              {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}{n === 1 ? " (any link)" : "+"}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="focus" className={label}>Focus on entity (and its neighbours)</label>
            <select id="focus" name="focus" defaultValue={focusId} className={input}>
              <option value="">None — whole graph</option>
              {entities.map((e) => <option key={e.id} value={e.id}>{e.name} ({e.kind}, {e.unit_count})</option>)}
            </select>
          </div>
          <div className="flex gap-2">
            <button className={btn.primary}>Apply</button>
            {filtered ? <Link href="/graph" className={btn.ghost}>Reset</Link> : null}
          </div>
        </div>
      </form>

      {shown.length === 0 ? (
        <Empty title="No relationships to show">
          {filtered
            ? "No entity pairs match these filters. Lower the minimum shared units or widen the kinds."
            : "Entities appear here once two or more of them are linked to the same knowledge unit."}
        </Empty>
      ) : (
        <>
          <p className="mb-2 text-[12px] text-muted" role="status">
            {shown.length} entities · {shownEdges.length} connection{shownEdges.length === 1 ? "" : "s"}
            {truncated ? ` — showing the ${MAX_NODES} most-connected of ${ranked.length} entities` : ""}
            {isolated > 0 ? ` · ${isolated} matching entit${isolated === 1 ? "y has" : "ies have"} no connection at these settings and ${isolated === 1 ? "is" : "are"} not drawn` : ""}
          </p>
          <GraphCanvas nodes={shown} edges={shownEdges} focusId={focusId || undefined} />
          <p className="mt-2 text-[12px] text-faint">Drag to pan, scroll or use the buttons to zoom. Click or press Enter on a node to open it.</p>

          <Section title="Connections" className="mt-8">
            <Panel className="overflow-x-auto">
              <table className="w-full min-w-[480px] text-left">
                <caption className="sr-only">Pairs of entities that share knowledge units, strongest first</caption>
                <thead>
                  <tr className="border-b border-line text-[12px] text-muted">
                    <th scope="col" className="px-4 py-2 font-medium">Entities</th>
                    <th scope="col" className="px-2 py-2 text-right font-medium">Shared</th>
                    <th scope="col" className="px-4 py-2 font-medium">Example units</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {shownEdges.slice(0, 200).map((e) => (
                    <tr key={`${e.source}-${e.target}`} className="align-top">
                      <td className="px-4 py-2">
                        <Link href={`/graph?focus=${e.source}`} className="hover:underline">{name.get(e.source)}</Link>
                        <span className="text-faint"> — </span>
                        <Link href={`/graph?focus=${e.target}`} className="hover:underline">{name.get(e.target)}</Link>
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">{e.shared}</td>
                      <td className="px-4 py-2 text-muted">{e.examples.join(" · ")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Panel>
            {shownEdges.length > 200 ? <p className="mt-2 text-[12px] text-faint">Showing the 200 strongest of {shownEdges.length} connections.</p> : null}
          </Section>
        </>
      )}
    </>
  );
}

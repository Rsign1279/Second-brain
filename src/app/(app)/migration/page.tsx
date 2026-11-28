import Link from "next/link";
import { requireOwner } from "@/lib/auth";
import { migrationStatus } from "@/lib/knowledge/repo";
import { DISPOSITIONS, DISPOSITION_HELP, SOURCE_STATUSES, REVIEW_STATES, type Disposition } from "@/lib/knowledge/types";
import { Badge, btn, Empty, fmtDate, input, label, PageHeader, Panel, Section, Stat } from "@/components/ui";

export const metadata = { title: "Migration Center" };

const DISP_TONE: Record<string, "ok" | "accent" | "bad" | "neutral" | "warn"> = { ADD: "ok", LINK: "accent", CONFLICT: "bad", EXCLUDE: "neutral", UNRESOLVED: "warn" };
const RUN_TONE: Record<string, "ok" | "warn" | "bad" | "accent"> = { completed: "ok", partial: "warn", failed: "bad", running: "accent" };

type Verdict = { reviewer?: unknown; model?: unknown; verdict?: unknown; note?: unknown };
const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));

function flatten(v: unknown, prefix = ""): [string, string][] {
  if (!v || typeof v !== "object" || Array.isArray(v)) return [];
  const out: [string, string][] = [];
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    if (/(^|_)id$/i.test(k)) continue;
    const key = prefix ? `${prefix} ${k}` : k;
    if (Array.isArray(x)) { if (x.length) out.push([key, `${x.length}`]); }
    else if (x && typeof x === "object") out.push(...flatten(x, key));
    else if (x !== null && x !== undefined && x !== "") out.push([key, String(x)]);
  }
  return out;
}

function StatStrip({ items, cols = "lg:grid-cols-5" }: { items: { label: string; value: number; hint?: string }[]; cols?: string }) {
  return (
    <div className={`grid grid-cols-2 divide-x divide-y divide-line overflow-hidden rounded-lg border border-line bg-panel sm:grid-cols-3 ${cols} [&>*]:border-line`}>
      {items.map((s) => <Stat key={s.label} label={s.label} value={s.value.toLocaleString()} hint={s.hint} />)}
    </div>
  );
}

export default async function MigrationPage(props: PageProps<"/migration">) {
  const owner = await requireOwner();
  const sp = await props.searchParams;
  const rawStatus = Array.isArray(sp.status) ? sp.status[0] : sp.status;
  const statusFilter = (SOURCE_STATUSES as readonly string[]).includes(rawStatus ?? "") ? rawStatus! : "";
  const m = await migrationStatus(owner);

  const srcCount = (s: string) => m.sourcesByStatus.filter((r) => r.status === s).reduce((a, r) => a + r.n, 0);
  const totalSources = m.sourcesByStatus.reduce((a, r) => a + r.n, 0);
  const unitCount = (s: string) => m.units.find((u) => u.review_state === s)?.n ?? 0;
  const ledgerCount = (d: string) => m.ledger.find((l) => l.disposition === d)?.n ?? 0;
  const totalUnits = m.units.reduce((a, u) => a + u.n, 0);
  const totalLedger = m.ledger.reduce((a, l) => a + l.n, 0);
  const sources = statusFilter ? m.sources.filter((s) => s.status === statusFilter) : m.sources;
  const truncated = m.sources.length >= 500;

  return (
    <>
      <PageHeader title="Migration Center" subtitle="What was imported, how each candidate was decided, and what is still waiting. All figures are counted from stored records." />

      <Section title="Sources">
        <StatStrip items={[
          { label: "All sources", value: totalSources, hint: "inventoried" },
          ...(["processed", "pending", "inaccessible", "excluded"] as const).map((s) => ({ label: s[0].toUpperCase() + s.slice(1), value: srcCount(s) })),
        ]} />
        {srcCount("discovered") ? <p className="mt-1 text-[12px] text-faint">{srcCount("discovered")} source(s) have status “discovered” and are not yet pending or processed.</p> : null}
      </Section>

      <Section title="Knowledge units">
        <StatStrip cols="lg:grid-cols-6" items={[
          { label: "Total", value: totalUnits },
          ...REVIEW_STATES.map((s) => ({ label: s[0].toUpperCase() + s.slice(1), value: unitCount(s), hint: "review state" })),
          { label: "With evidence", value: m.withRefs, hint: totalUnits ? `${Math.round((m.withRefs / totalUnits) * 100)}% of units` : undefined },
        ] as { label: string; value: number; hint?: string }[]} />
      </Section>

      <Section title="Ledger decisions">
        <StatStrip items={[
          ...DISPOSITIONS.map((d) => ({ label: d, value: ledgerCount(d) })),
        ]} />
        <div className="mt-2 grid gap-x-6 gap-y-1 text-[12px] text-muted md:grid-cols-2">
          {DISPOSITIONS.map((d: Disposition) => (
            <p key={d}><Badge tone={DISP_TONE[d]}>{d}</Badge> {DISPOSITION_HELP[d]}</p>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-3 divide-x divide-line overflow-hidden rounded-lg border border-line bg-panel">
          <Stat label="Duplicates avoided" value={ledgerCount("LINK").toLocaleString()} hint="LINK decisions" />
          <Stat label="Conflicts" value={m.conflicts.toLocaleString()} hint={m.conflicts ? "ledger CONFLICT entries" : undefined} />
          <Stat label="Reviewer verdicts" value={m.reviews.toLocaleString()} hint={`across ${totalLedger.toLocaleString()} decisions`} />
        </div>
      </Section>

      <Section title="Source records" action={<span className="text-[12px] text-faint">{sources.length} shown</span>}>
        <form className="mb-2 flex flex-wrap items-end gap-2" action="/migration">
          <div className="w-44">
            <label htmlFor="status" className={label}>Status</label>
            <select id="status" name="status" defaultValue={statusFilter} className={input}>
              <option value="">All statuses</option>
              {SOURCE_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <button className={btn.secondary}>Filter</button>
          {statusFilter ? <Link href="/migration" className={btn.ghost}>Clear</Link> : null}
        </form>
        {sources.length ? (
          <Panel className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-[13px]">
              <thead className="border-b border-line text-[12px] text-muted">
                <tr><th className="px-3 py-2 font-medium">Title</th><th className="px-3 py-2 font-medium">Kind</th><th className="px-3 py-2 font-medium">Status</th><th className="px-3 py-2 font-medium">Date</th><th className="px-3 py-2 text-right font-medium">Refs</th><th className="px-3 py-2 font-medium">Notes</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {sources.map((s) => (
                  <tr key={s.id} className="align-top">
                    <td className="px-3 py-2 font-medium">{s.title || s.external_id}</td>
                    <td className="px-3 py-2 text-muted">{str(s.kind).replace(/_/g, " ")}</td>
                    <td className="px-3 py-2"><Badge tone={s.status === "processed" ? "ok" : s.status === "inaccessible" ? "bad" : s.status === "excluded" ? "neutral" : "warn"}>{s.status}</Badge></td>
                    <td className="whitespace-nowrap px-3 py-2 tabular-nums text-muted">{s.occurred_at ? fmtDate(s.occurred_at) : "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{s.refs}</td>
                    <td className="px-3 py-2 text-muted">{s.notes || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        ) : <Empty title={statusFilter ? `No ${statusFilter} sources` : "No sources recorded"}>{statusFilter ? "Try another status." : "Imported sources will be listed here."}</Empty>}
        {truncated ? <p className="mt-1 text-[12px] text-faint">Showing the first 500 sources.</p> : null}
      </Section>

      <Section title="Migration runs">
        {m.runs.length ? (
          <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-panel">
            {m.runs.map((r) => {
              const stats = flatten(r.stats);
              return (
                <li key={r.id} className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{r.label}</span>
                    <Badge tone={RUN_TONE[r.status] ?? "neutral"}>{r.status}</Badge>
                    <span className="ml-auto text-[12px] text-faint">
                      Started {fmtDate(r.started_at)}{r.finished_at ? ` · finished ${fmtDate(r.finished_at)}` : " · not finished"}
                    </span>
                  </div>
                  {stats.length ? (
                    <dl className="mt-1.5 flex flex-wrap break-words gap-x-4 gap-y-0.5 text-[12px] text-muted">
                      {stats.map(([k, v]) => <div key={k} className="flex gap-1"><dt>{k.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/_/g, " ").toLowerCase()}</dt><dd className="font-medium tabular-nums text-text">{v}</dd></div>)}
                    </dl>
                  ) : null}
                  {r.notes ? <p className="mt-1 text-[13px] text-muted">{r.notes}</p> : null}
                </li>
              );
            })}
          </ul>
        ) : <Empty title="No migration runs recorded" />}
      </Section>

      <Section title="Recent ledger decisions" action={<span className="text-[12px] text-faint">latest {m.recent.length}</span>}>
        {m.recent.length ? (
          <ul className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-panel">
            {m.recent.map((l) => {
              const verdicts: Verdict[] = Array.isArray(l.reviews) ? l.reviews.filter((v: unknown) => v && typeof v === "object") : [];
              return (
                <li key={l.id} className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={DISP_TONE[l.disposition] ?? "neutral"} title={DISPOSITION_HELP[l.disposition as Disposition]}>{l.disposition}</Badge>
                    <span className="font-medium">{l.candidate_title || l.candidate_key}</span>
                    {l.unit_id ? <Link href={`/knowledge/${l.unit_id}`} className="text-[12px] text-accent hover:underline">Open unit</Link> : null}
                    <span className="ml-auto text-[12px] text-faint">{fmtDate(l.created_at)}</span>
                  </div>
                  <p className="mt-0.5 text-[12px] text-faint">Source: {l.source_title || "none recorded"}</p>
                  {l.reasoning ? <p className="mt-1 text-muted">{l.reasoning}</p> : null}
                  {verdicts.length ? (
                    <ul className="mt-1.5 space-y-0.5 text-[12px]">
                      {verdicts.map((v, i) => (
                        <li key={i} className="text-muted">
                          <span className="font-medium text-text">{str(v.reviewer) || str(v.model) || "Reviewer"}</span>
                          {v.reviewer && v.model ? <span className="text-faint"> ({str(v.model)})</span> : null}
                          {v.verdict ? <>: <Badge>{str(v.verdict)}</Badge></> : null}
                          {v.note ? <span> {str(v.note)}</span> : null}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ul>
        ) : <Empty title="No ledger decisions recorded" />}
      </Section>
    </>
  );
}

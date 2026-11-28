import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOwner } from "@/lib/auth";
import { getUnit } from "@/lib/knowledge/repo";
import { CONFIDENCE_LABELS, DISPOSITION_HELP, type Disposition } from "@/lib/knowledge/types";
import { Badge, btn, CategoryBadge, Empty, fmtDate, LinkButton, PageHeader, Panel, Section, StatusBadges } from "@/components/ui";
import { removeUnit, review } from "../../actions";
import { ConfirmButton } from "@/components/confirm-button";

export const metadata = { title: "Knowledge" };

export default async function UnitPage(props: PageProps<"/knowledge/[id]">) {
  const owner = await requireOwner();
  const { id } = await props.params;
  const data = await getUnit(owner, id);
  if (!data) notFound();
  const { unit: u, entities, refs, revisions, supersedes, successor, ledger } = data;
  const details = Object.entries(u.details ?? {});
  return (
    <>
      <PageHeader
        title={u.title}
        subtitle={<span className="flex flex-wrap items-center gap-1.5"><CategoryBadge category={u.category} /><StatusBadges status={u.status} confidence={u.confidence} sensitivity={u.sensitivity} review={u.review_state} /></span>}
        actions={<>
          <LinkButton href={`/knowledge/${u.id}/edit`}>Edit</LinkButton>
          {u.status !== "superseded" ? <LinkButton href={`/knowledge/new?supersedes=${u.id}`}>Record an update</LinkButton> : null}
        </>}
      />
      {successor ? (
        <p className="mb-4 rounded-md border border-line bg-panel px-3 py-2 text-[13px]">
          Superseded by <Link href={`/knowledge/${successor.id}`} className="text-accent underline">{successor.title}</Link>.
        </p>
      ) : null}
      {u.review_state !== "approved" ? (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-md border border-line bg-panel px-3 py-2 text-[13px]">
          <span>This unit is <strong>{u.review_state}</strong> and is excluded from search results and AI context.</span>
          <form action={review}><input type="hidden" name="id" value={u.id} /><input type="hidden" name="state" value="approved" /><button className={btn.primary}>Approve</button></form>
          {u.review_state !== "rejected" ? <form action={review}><input type="hidden" name="id" value={u.id} /><input type="hidden" name="state" value="rejected" /><button className={btn.secondary}>Reject</button></form> : null}
        </div>
      ) : null}

      <div className="grid gap-8 lg:grid-cols-[1fr_16rem]">
        <div>
          <p className="whitespace-pre-wrap text-[15px] leading-7">{u.claim}</p>
          {u.original_wording ? <blockquote className="mt-4 border-l-2 border-line-strong pl-3 text-muted">{u.original_wording}</blockquote> : null}
          {details.length ? (
            <dl className="mt-6 grid grid-cols-[8rem_1fr] gap-x-4 gap-y-1.5 text-[13px]">
              {details.map(([k, v]) => (
                <div key={k} className="contents"><dt className="text-muted">{k.replace(/_/g, " ")}</dt><dd className="whitespace-pre-wrap">{typeof v === "string" ? v : Array.isArray(v) ? v.map(String).join(" · ") : JSON.stringify(v)}</dd></div>
              ))}
            </dl>
          ) : null}

          <Section title={`Supporting evidence (${refs.length})`} className="mt-8">
            {refs.length ? (
              <ul className="divide-y divide-line rounded-lg border border-line bg-panel">
                {refs.map((r) => (
                  <li key={r.id} className="px-4 py-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-medium">{r.title || r.external_id}</span>
                      <span className="text-[12px] text-faint">{r.kind.replace(/_/g, " ")}{r.occurred_at ? ` · ${fmtDate(r.occurred_at)}` : ""}{r.locator ? ` · ${r.locator}` : ""}</span>
                    </div>
                    {r.excerpt ? <p className="mt-1 whitespace-pre-wrap text-muted">“{r.excerpt}”</p> : null}
                  </li>
                ))}
              </ul>
            ) : <Empty title="No source evidence">This unit was entered manually or its source is not recorded.</Empty>}
          </Section>

          {ledger.length ? (
            <Section title="Migration decisions">
              <ul className="space-y-2">
                {ledger.map((l, i) => (
                  <li key={i}>
                    <Panel className="px-4 py-3 text-[13px]">
                      <div className="flex items-center gap-2"><Badge tone="accent">{l.disposition}</Badge><span className="text-muted">{DISPOSITION_HELP[l.disposition as Disposition]}</span></div>
                      {l.reasoning ? <p className="mt-1.5">{l.reasoning}</p> : null}
                      {Array.isArray(l.reviews) && l.reviews.length ? (
                        <ul className="mt-2 space-y-1 text-muted">
                          {l.reviews.map((rv: Record<string, unknown>, j: number) => (
                            <li key={j}><span className="font-medium text-text">{String(rv.reviewer ?? rv.model ?? "reviewer")}</span>: {String(rv.verdict ?? "")}{rv.note ? ` — ${String(rv.note)}` : ""}</li>
                          ))}
                        </ul>
                      ) : null}
                    </Panel>
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}

          <Section title="Revision history">
            <ol className="space-y-1.5 text-[13px]">
              {revisions.map((r) => {
                const changed = r.op === "update" ? Object.keys(r.new_row ?? {}).filter((k) => !["updated_at"].includes(k) && JSON.stringify(r.new_row[k]) !== JSON.stringify(r.old_row?.[k])) : [];
                return (
                  <li key={r.id} className="flex justify-between gap-3">
                    <span>{r.op === "insert" ? "Created" : r.op === "update" ? `Changed ${changed.join(", ") || "fields"}` : "Deleted"}</span>
                    <span className="text-faint">{fmtDate(r.changed_at)} {new Date(r.changed_at).toISOString().slice(11, 16)} UTC</span>
                  </li>
                );
              })}
            </ol>
          </Section>
        </div>

        <aside className="space-y-6 text-[13px]">
          <div>
            <h3 className="mb-1 font-semibold text-muted">Dates</h3>
            <p>Event: {u.event_date ? `${fmtDate(u.event_date, u.date_precision)}${u.event_date_end ? ` – ${fmtDate(u.event_date_end, u.date_precision)}` : ""}` : "—"}</p>
            <p>Recorded: {fmtDate(u.recorded_at)}</p>
            <p>Updated: {fmtDate(u.updated_at)}</p>
          </div>
          <div>
            <h3 className="mb-1 font-semibold text-muted">Evidence type</h3>
            <p>{CONFIDENCE_LABELS[u.confidence as keyof typeof CONFIDENCE_LABELS] ?? u.confidence}</p>
          </div>
          <div>
            <h3 className="mb-1 font-semibold text-muted">Linked</h3>
            {entities.length ? (
              <ul className="space-y-0.5">{entities.map((e) => <li key={e.id}><Link href={e.kind === "project" ? `/projects/${e.id}` : `/entities/${e.id}`} className="hover:text-accent">{e.name}</Link> <span className="text-faint">· {e.kind}</span></li>)}</ul>
            ) : <p className="text-faint">Nothing linked</p>}
          </div>
          {supersedes.length ? (
            <div>
              <h3 className="mb-1 font-semibold text-muted">Earlier versions</h3>
              <ul className="space-y-0.5">{supersedes.map((s) => <li key={s.id}><Link href={`/knowledge/${s.id}`} className="hover:text-accent">{s.title}</Link></li>)}</ul>
            </div>
          ) : null}
          <form action={removeUnit}>
            <input type="hidden" name="id" value={u.id} />
            <div className="flex flex-col items-start gap-2">
              <ConfirmButton className={btn.danger} message="Delete this knowledge unit? Its title stays in the audit history.">Delete</ConfirmButton>
              <label className="flex items-center gap-1.5 text-[12px] text-muted"><input type="checkbox" name="erase" value="1" /> Also erase all revision history</label>
            </div>
          </form>
        </aside>
      </div>
    </>
  );
}

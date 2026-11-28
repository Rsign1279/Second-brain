import Link from "next/link";
import { requireOwner } from "@/lib/auth";
import { reviewQueue } from "@/lib/knowledge/repo";
import { Badge, btn, CategoryBadge, Empty, PageHeader, Panel, StatusBadges } from "@/components/ui";
import { resolve, review } from "../actions";

export const metadata = { title: "Review inbox" };

type Item = Awaited<ReturnType<typeof reviewQueue>>[number];

function Card({ u }: { u: Item }) {
  const isConflict = u.review_state === "conflict";
  // Only a recorded counterpart is acted on automatically; similar items must be chosen explicitly.
  const cp = u.counterpart;
  const other = cp?.id ?? null;
  return (
    <li>
      <Panel className="p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <Link href={`/knowledge/${u.id}`} className="font-medium hover:underline">{u.title}</Link>
          <CategoryBadge category={u.category} />
          <StatusBadges confidence={u.confidence} sensitivity={u.sensitivity} review={u.review_state} />
        </div>
        <p className="mt-1.5">{u.claim}</p>
        {typeof u.details?.owner_question === "string" ? (
          <p className="mt-2 rounded-md bg-accent-soft px-3 py-2 text-[13px] text-text"><span className="font-medium">Question for you: </span>{u.details.owner_question}</p>
        ) : null}
        {u.reasoning ? <p className="mt-1.5 text-muted"><span className="text-faint">Why it is here: </span>{u.reasoning}</p> : null}
        {u.similar.length && !(isConflict && cp) ? (
          <div className="mt-3">
            <p className="mb-1 text-[12px] font-medium text-muted">Similar existing</p>
            <ul className="space-y-1 border-l-2 border-line pl-3">
              {u.similar.map((s) => (
                <li key={s.id} className="text-[13px]">
                  <Link href={`/knowledge/${s.id}`} className="font-medium hover:underline">{s.title}</Link>
                  {s.status !== "current" ? <> <Badge tone="warn">{s.status}</Badge></> : null}
                  <span className="text-muted"> — {s.claim}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <form action={review}><input type="hidden" name="id" value={u.id} /><input type="hidden" name="state" value="approved" /><button className={btn.primary}>Approve</button></form>
          <form action={review}><input type="hidden" name="id" value={u.id} /><input type="hidden" name="state" value="rejected" /><button className={btn.secondary}>Reject</button></form>
          <Link href={`/knowledge/${u.id}/edit`} className={btn.ghost}>Edit first</Link>
        </div>
        {isConflict && cp && other ? (
          <div className="mt-3 border-t border-line pt-3">
            <p className="text-[13px]"><span className="text-muted">Conflicts with </span>
              <Link href={`/knowledge/${cp.id}`} className="font-medium hover:underline">{cp.title}</Link>
              <span className="text-muted"> — {cp.claim}</span></p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <form action={resolve}><input type="hidden" name="keep" value={u.id} /><input type="hidden" name="other" value={other} /><input type="hidden" name="action" value="supersede" /><button className={btn.secondary}>This replaces “{cp.title}”</button></form>
              <form action={resolve}><input type="hidden" name="keep" value={other} /><input type="hidden" name="other" value={u.id} /><input type="hidden" name="action" value="reject" /><button className={btn.secondary}>Keep “{cp.title}”, reject this</button></form>
              <form action={resolve}><input type="hidden" name="keep" value={u.id} /><input type="hidden" name="other" value={other} /><input type="hidden" name="action" value="keep_both" /><button className={btn.secondary}>Keep both</button></form>
            </div>
          </div>
        ) : isConflict && u.similar.length ? (
          <div className="mt-3 border-t border-line pt-3">
            <p className="mb-1 text-[12px] text-muted">No counterpart was recorded. Choose the unit this one replaces, if any:</p>
            <ul className="space-y-1">
              {u.similar.map((s) => (
                <li key={s.id}>
                  <form action={resolve} className="inline">
                    <input type="hidden" name="keep" value={u.id} /><input type="hidden" name="other" value={s.id} /><input type="hidden" name="action" value="supersede" />
                    <button className={btn.ghost}>This replaces “{s.title}”</button>
                  </form>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </Panel>
    </li>
  );
}

export default async function ReviewPage() {
  const owner = await requireOwner();
  const items = await reviewQueue(owner);
  const held = items.filter((i) => i.review_state !== "conflict" && i.details?.held === true);
  const conflicts = items.filter((i) => i.review_state === "conflict");
  const inbox = items.filter((i) => i.review_state !== "conflict" && i.details?.held !== true);
  return (
    <>
      <PageHeader title="Review inbox" subtitle={items.length ? `${items.length} item${items.length === 1 ? "" : "s"} waiting for a decision.` : undefined} />
      {items.length === 0 ? (
        <Empty title="Inbox is clear">Nothing needs review. New suggestions and conflicts from imports will appear here.</Empty>
      ) : (
        <>
          {conflicts.length ? (
            <section className="mb-8">
              <h2 className="mb-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-muted">Conflicts ({conflicts.length})</h2>
              <ul className="space-y-3">{conflicts.map((u) => <Card key={u.id} u={u} />)}</ul>
            </section>
          ) : null}
          {held.length ? (
            <section className="mb-8">
              <h2 className="mb-1 text-[12px] font-semibold uppercase tracking-[0.06em] text-muted">Held for you ({held.length})</h2>
              <p className="mb-2 text-[13px] text-muted">Facts that cannot be stated without information only you have. They stay out of search and AI context until you answer.</p>
              <ul className="space-y-3">{held.map((u) => <Card key={u.id} u={u} />)}</ul>
            </section>
          ) : null}
          {inbox.length ? (
            <section className="mb-8">
              <h2 className="mb-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-muted">To review ({inbox.length})</h2>
              <ul className="space-y-3">{inbox.map((u) => <Card key={u.id} u={u} />)}</ul>
            </section>
          ) : null}
        </>
      )}
    </>
  );
}

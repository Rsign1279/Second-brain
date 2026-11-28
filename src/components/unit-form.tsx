"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";
import { saveUnit, type FormState } from "@/app/(app)/actions";
import { btn, input, label, textarea } from "@/components/ui";
import {
  CATEGORIES, CATEGORY_LABELS, CONFIDENCE, CONFIDENCE_LABELS, DATE_PRECISION, REVIEW_STATES, SENSITIVITY, STATUSES,
} from "@/lib/knowledge/types";

type Unit = {
  id?: string; category?: string; title?: string; claim?: string; original_wording?: string; details?: Record<string, unknown>;
  event_date?: string | null; event_date_end?: string | null; date_precision?: string; status?: string; confidence?: string;
  sensitivity?: string; review_state?: string;
};

export function UnitForm({ unit, entities, selected, supersedes }: {
  unit?: Unit; entities: { id: string; name: string; kind: string }[]; selected?: string[]; supersedes?: string;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveUnit, {});
  const [filter, setFilter] = useState("");
  const [chosen, setChosen] = useState<Set<string>>(new Set(selected ?? []));
  const shown = useMemo(
    () => entities.filter((e) => chosen.has(e.id) || (filter && e.name.toLowerCase().includes(filter.toLowerCase()))).slice(0, 30),
    [entities, filter, chosen],
  );
  const v = state.values;
  const u: Unit = v
    ? { ...unit, ...Object.fromEntries(Object.entries(v).filter(([k]) => k !== "entities")) as Unit,
        details: unit?.details, event_date: (v.event_date as string) || null, event_date_end: (v.event_date_end as string) || null }
    : unit ?? {};
  const detailsText = v && typeof v.details === "string" ? v.details : undefined;
  return (
    <form key={state.attempt ?? 0} action={action} className="space-y-4">
      {u.id ? <input type="hidden" name="id" value={u.id} /> : null}
      {supersedes ? <input type="hidden" name="supersedes" value={supersedes} /> : null}
      <div className="grid gap-4 sm:grid-cols-[1fr_14rem]">
        <div>
          <label htmlFor="title" className={label}>Title</label>
          <input id="title" name="title" required maxLength={300} defaultValue={u.title} className={input} />
        </div>
        <div>
          <label htmlFor="category" className={label}>Category</label>
          <select id="category" name="category" defaultValue={u.category ?? "personal"} className={input}>
            {CATEGORIES.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
          </select>
        </div>
      </div>
      <div>
        <label htmlFor="claim" className={label}>Claim — one self-contained statement of fact, preference, decision…</label>
        <textarea id="claim" name="claim" required rows={4} defaultValue={u.claim} className={textarea} />
      </div>
      <div>
        <label htmlFor="original_wording" className={label}>Original wording (optional quote from the source)</label>
        <textarea id="original_wording" name="original_wording" rows={2} defaultValue={u.original_wording} className={textarea} />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <div>
          <label htmlFor="event_date" className={label}>Event date</label>
          <input id="event_date" name="event_date" type="date" defaultValue={u.event_date ?? ""} className={input} />
        </div>
        <div>
          <label htmlFor="event_date_end" className={label}>Event end (optional)</label>
          <input id="event_date_end" name="event_date_end" type="date" defaultValue={u.event_date_end ?? ""} min={u.event_date ?? undefined} className={input} />
        </div>
        <div>
          <label htmlFor="date_precision" className={label}>Date precision</label>
          <select id="date_precision" name="date_precision" defaultValue={u.date_precision ?? "unknown"} className={input}>
            {DATE_PRECISION.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="status" className={label}>State</label>
          <select id="status" name="status" defaultValue={u.status ?? "current"} className={input}>
            {STATUSES.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="confidence" className={label}>Evidence type</label>
          <select id="confidence" name="confidence" defaultValue={u.confidence ?? "user_stated"} className={input}>
            {CONFIDENCE.map((d) => <option key={d} value={d}>{CONFIDENCE_LABELS[d]}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="sensitivity" className={label}>Sensitivity</label>
          <select id="sensitivity" name="sensitivity" defaultValue={u.sensitivity ?? "normal"} className={input}>
            {SENSITIVITY.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="review_state" className={label}>Review state</label>
          <select id="review_state" name="review_state" defaultValue={u.review_state ?? "approved"} className={input}>
            {REVIEW_STATES.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </div>
      </div>
      <fieldset>
        <legend className={label}>Linked projects, people and organizations</legend>
        <input placeholder="Type to find…" value={filter} onChange={(e) => setFilter(e.target.value)} className={`${input} mb-2`} aria-label="Filter entities" />
        <div className="flex flex-wrap gap-1.5">
          {shown.map((e) => (
            <label key={e.id} className={`cursor-pointer rounded-md border px-2 py-0.5 text-[12px] ${chosen.has(e.id) ? "border-accent bg-accent-soft text-accent" : "border-line-strong"}`}>
              <input type="checkbox" name="entities" value={e.id} checked={chosen.has(e.id)} className="sr-only"
                onChange={(ev) => { const n = new Set(chosen); if (ev.target.checked) n.add(e.id); else n.delete(e.id); setChosen(n); }} />
              {e.name} <span className="opacity-60">· {e.kind}</span>
            </label>
          ))}
          {!shown.length ? <span className="text-[12px] text-faint">{filter ? "No match. Create entities from People & organizations or Projects." : "None linked."}</span> : null}
        </div>
      </fieldset>
      <details>
        <summary className="cursor-pointer text-[13px] text-muted">Structured details (JSON)</summary>
        <textarea name="details" rows={4} defaultValue={detailsText ?? (u.details && Object.keys(u.details).length ? JSON.stringify(u.details, null, 2) : "")} className={`${textarea} mt-2 font-mono text-[12px]`} placeholder='{"outcome": "…", "alternatives": ["…"]}' />
      </details>
      {state.error ? (
        <p role="alert" className="text-bad">
          {state.error}{" "}
          {state.duplicateOf ? <Link className="underline" href={`/knowledge/${state.duplicateOf}`}>Open the existing unit</Link> : null}
        </p>
      ) : null}
      <div className="flex gap-2">
        <button className={btn.primary} disabled={pending}>{pending ? "Saving…" : "Save"}</button>
        <Link href={u.id ? `/knowledge/${u.id}` : "/"} className={btn.ghost}>Cancel</Link>
      </div>
    </form>
  );
}

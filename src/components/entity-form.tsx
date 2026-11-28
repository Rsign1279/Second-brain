"use client";

import Link from "next/link";
import { useActionState } from "react";
import { saveEntity, type FormState } from "@/app/(app)/actions";
import { btn, input, label, textarea } from "@/components/ui";
import { ENTITY_KINDS } from "@/lib/knowledge/types";

export function EntityForm({ entity, kind }: { entity?: { id: string; kind: string; name: string; aliases: string[]; summary: string; details: Record<string, unknown> }; kind?: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveEntity, {});
  const v = state.values as Record<string, string> | undefined;
  const e = v ? { id: entity?.id ?? "", kind: v.kind, name: v.name, aliases: (v.aliases ?? "").split(",").map((x) => x.trim()).filter(Boolean), summary: v.summary ?? "", details: { status: v.project_status } } : entity;
  return (
    <form key={state.attempt ?? 0} action={action} className="max-w-2xl space-y-4">
      {entity ? <input type="hidden" name="id" value={entity.id} /> : null}
      <div className="grid gap-4 sm:grid-cols-[1fr_12rem]">
        <div><label htmlFor="name" className={label}>Name</label><input id="name" name="name" required defaultValue={e?.name} className={input} /></div>
        <div><label htmlFor="kind" className={label}>Kind</label>
          <select id="kind" name="kind" defaultValue={e?.kind ?? kind ?? "person"} className={input}>{ENTITY_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}</select></div>
      </div>
      <div><label htmlFor="aliases" className={label}>Aliases and former names (comma-separated)</label><input id="aliases" name="aliases" defaultValue={e?.aliases.join(", ")} className={input} /></div>
      <div><label htmlFor="summary" className={label}>Summary</label><textarea id="summary" name="summary" rows={4} defaultValue={e?.summary} className={textarea} /></div>
      <div><label htmlFor="project_status" className={label}>Status (projects: active, paused, completed, archived)</label><input id="project_status" name="project_status" defaultValue={typeof e?.details?.status === "string" ? e.details.status : ""} className={input} /></div>
      {state.error ? <p role="alert" className="text-bad">{state.error}</p> : null}
      <div className="flex gap-2"><button className={btn.primary} disabled={pending}>Save</button><Link href={entity ? `/entities/${entity.id}` : "/people"} className={btn.ghost}>Cancel</Link></div>
    </form>
  );
}

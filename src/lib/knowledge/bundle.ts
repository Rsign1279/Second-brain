/**
 * Import / export of portable bundles. Takes an already-authorized client
 * (role `authenticated` + JWT claims) so row-level security still applies.
 * No `server-only` import: migration scripts and tests reuse this module.
 */
import type { ClientBase } from "pg";
import { serial } from "./serial";
import { claimHash, redactDeep, redactSecrets } from "./normalize";
import { Bundle } from "./types";

export type ImportReport = {
  runId: string | null;
  entities: { created: number; matched: number };
  sources: { created: number; matched: number };
  units: { added: number; linked: number; unchanged: number; flaggedSimilar: number };
  refsAdded: number;
  ledgerInserted: number;
  redactions: number;
  warnings: string[];
};

export async function importBundle(c: ClientBase, raw: unknown, opts: { similarToInbox?: boolean } = {}): Promise<ImportReport> {
  const parsed = Bundle.parse(raw);
  // Every free-text field (titles, details, aliases, notes, ledger reviews…) is scrubbed before storage.
  const { value: b, redactions: deepRedactions } = redactDeep(parsed);
  const rep: ImportReport = {
    runId: null, entities: { created: 0, matched: 0 }, sources: { created: 0, matched: 0 },
    units: { added: 0, linked: 0, unchanged: 0, flaggedSimilar: 0 }, refsAdded: 0, ledgerInserted: 0, redactions: deepRedactions, warnings: [],
  };

  if (b.run) {
    const r = await c.query(`insert into migration_runs (label, notes) values ($1,$2) returning id`, [b.run.label, b.run.notes]);
    rep.runId = r.rows[0].id;
  }

  // Entities: match by name, then by alias (alias-aware resolution), else create.
  const entityIds = new Map<string, string>();
  for (const e of b.entities) {
    const names = [e.name, ...e.aliases].map((s) => s.toLowerCase());
    const found = await c.query(
      `select id, aliases from entities where kind=$1 and (lower(name) = any($2) or exists (select 1 from unnest(aliases) a where lower(a) = any($2))) limit 1`,
      [e.kind, names]);
    if (found.rows[0]) {
      const id = found.rows[0].id as string;
      await c.query(
        `update entities set aliases = array(select distinct x from unnest(aliases || $2::text[]) x where lower(x) <> lower(name)),
           summary = case when summary = '' then $3 else summary end,
           details = $4::jsonb || details where id=$1`,
        [id, [e.name, ...e.aliases], e.summary, e.details]);
      entityIds.set(e.key, id);
      rep.entities.matched++;
    } else {
      const r = await c.query(`insert into entities (kind,name,aliases,summary,details) values ($1,$2,$3,$4,$5) returning id`,
        [e.kind, e.name, e.aliases, e.summary, e.details]);
      entityIds.set(e.key, r.rows[0].id);
      rep.entities.created++;
    }
  }

  const sourceIds = new Map<string, string>();
  for (const s of b.sources) {
    const r = await c.query(
      `insert into sources (kind, external_id, title, uri, fingerprint, occurred_at, status, notes)
       values ($1,$2,$3,$4,$5,$6,$7,$8)
       on conflict (owner_id, kind, external_id) do update set
         title = excluded.title, uri = excluded.uri, fingerprint = excluded.fingerprint,
         occurred_at = coalesce(excluded.occurred_at, sources.occurred_at), status = excluded.status,
         notes = case when excluded.notes = '' then sources.notes else excluded.notes end
       returning id, (xmax = 0) as inserted`,
      [s.kind, s.external_id, s.title, s.uri, s.fingerprint, s.occurred_at, s.status, s.notes]);
    sourceIds.set(s.key, r.rows[0].id);
    if (r.rows[0].inserted) rep.sources.created++; else rep.sources.matched++;
  }

  const unitIds = new Map<string, string>();
  const pendingSupersede: [string, string][] = [];
  for (const u of b.units) {
    const claim = redactSecrets(u.claim);
    const orig = redactSecrets(u.original_wording);
    const hash = claimHash(claim.text);
    const existing = await c.query(`select id from knowledge_units where claim_hash=$1`, [hash]);
    let id: string;
    let isNew = false;
    if (existing.rows[0]) {
      id = existing.rows[0].id;
    } else {
      let review = u.review_state;
      if (opts.similarToInbox && review === "approved") {
        const sim = await c.query(
          `select id from knowledge_units where category=$1 and review_state='approved' and similarity(claim,$2) > 0.6 limit 1`,
          [u.category, claim.text]);
        if (sim.rows[0]) { review = "inbox"; rep.units.flaggedSimilar++; }
      }
      const r = await c.query(
        `insert into knowledge_units (category,title,claim,original_wording,details,event_date,event_date_end,date_precision,
           status,confidence,sensitivity,review_state,claim_hash,recorded_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,coalesce($14::timestamptz, now())) returning id`,
        [u.category, u.title, claim.text, orig.text, u.details, u.event_date, u.event_date_end, u.date_precision,
         u.status, u.confidence, u.sensitivity, review, hash, u.recorded_at]);
      id = r.rows[0].id;
      isNew = true;
      rep.units.added++;
    }
    unitIds.set(u.key, id);

    let newLinks = 0;
    for (const link of u.entities) {
      const eid = entityIds.get(link.entity);
      if (!eid) { rep.warnings.push(`unit ${u.key}: unknown entity ${link.entity}`); continue; }
      const r = await c.query(`insert into unit_entities (unit_id, entity_id, role) values ($1,$2,$3) on conflict do nothing`, [id, eid, link.role]);
      newLinks += r.rowCount ?? 0;
    }
    for (const ref of u.refs) {
      const sid = sourceIds.get(ref.source);
      if (!sid) { rep.warnings.push(`unit ${u.key}: unknown source ${ref.source}`); continue; }
      const r = await c.query(
        `insert into source_refs (unit_id, source_id, locator, excerpt) values ($1,$2,$3,$4) on conflict do nothing`,
        [id, sid, ref.locator, redactSecrets(ref.excerpt).text]);
      rep.refsAdded += r.rowCount ?? 0;
      newLinks += r.rowCount ?? 0;
    }
    if (!isNew) { if (newLinks > 0) rep.units.linked++; else rep.units.unchanged++; }
    if (u.supersedes) pendingSupersede.push([u.supersedes, id]);
  }

  for (const [oldKey, newId] of pendingSupersede) {
    const oldId = unitIds.get(oldKey);
    if (!oldId) { rep.warnings.push(`supersedes unknown unit ${oldKey}`); continue; }
    if (oldId === newId) continue;
    await c.query(`update knowledge_units set status='superseded', superseded_by=$2 where id=$1 and (superseded_by is distinct from $2)`, [oldId, newId]);
  }

  for (const l of b.ledger) {
    // A conflict may name the other unit by bundle key; store its database id for the review inbox.
    const cw = l.candidate.conflicts_with_unit;
    if (typeof cw === "string" && unitIds.has(cw)) l.candidate = { ...l.candidate, conflicts_with: unitIds.get(cw) };
    const r = await c.query(
      `insert into migration_ledger (run_id, candidate_key, source_id, disposition, unit_id, candidate, reasoning, reviews)
       values ($1,$2,$3,$4,$5,$6,$7,$8) on conflict (owner_id, candidate_key) do nothing`,
      [rep.runId, l.candidate_key, l.source ? sourceIds.get(l.source) ?? null : null, l.disposition,
       l.unit ? unitIds.get(l.unit) ?? null : null, l.candidate, l.reasoning, JSON.stringify(l.reviews)]);
    rep.ledgerInserted += r.rowCount ?? 0;
  }

  if (rep.runId) {
    await c.query(`update migration_runs set finished_at=now(), status='completed', stats=$2 where id=$1`, [rep.runId, rep]);
  }
  return rep;
}

/** Full export. Keys are database ids so a restore re-creates every link. */
export async function exportBundle(c: ClientBase) {
  const [ents, srcs, units, links, refs, ledger, revisions, runs] = await serial([
    () => c.query(`select * from entities order by created_at, id`),
    () => c.query(`select * from sources order by created_at, id`),
    () => c.query(`select *, to_char(event_date,'YYYY-MM-DD') as ed, to_char(event_date_end,'YYYY-MM-DD') as ede from knowledge_units order by created_at, id`),
    () => c.query(`select * from unit_entities`),
    () => c.query(`select * from source_refs order by created_at, id`),
    () => c.query(`select * from migration_ledger order by created_at, id`),
    () => c.query(`select * from knowledge_revisions order by id`),
    () => c.query(`select * from migration_runs order by started_at`),
  ]);
  const linksBy = new Map<string, { entity: string; role: string }[]>();
  for (const l of links.rows) {
    const arr = linksBy.get(l.unit_id) ?? [];
    arr.push({ entity: l.entity_id, role: l.role });
    linksBy.set(l.unit_id, arr);
  }
  const refsBy = new Map<string, { source: string; locator: string; excerpt: string }[]>();
  for (const r of refs.rows) {
    const arr = refsBy.get(r.unit_id) ?? [];
    arr.push({ source: r.source_id, locator: r.locator, excerpt: r.excerpt });
    refsBy.set(r.unit_id, arr);
  }
  const iso = (d: Date | string | null) => (d ? new Date(d).toISOString() : null);
  return {
    format: "second-brain-bundle" as const,
    version: 1 as const,
    exported_at: new Date().toISOString(),
    entities: ents.rows.map((e) => ({ key: e.id, kind: e.kind, name: e.name, aliases: e.aliases, summary: e.summary, details: e.details })),
    sources: srcs.rows.map((s) => ({ key: s.id, kind: s.kind, external_id: s.external_id, title: s.title, uri: s.uri,
      fingerprint: s.fingerprint, occurred_at: iso(s.occurred_at), status: s.status, notes: s.notes })),
    units: units.rows.map((u) => ({
      key: u.id, category: u.category, title: u.title, claim: u.claim, original_wording: u.original_wording, details: u.details,
      event_date: u.ed, event_date_end: u.ede, date_precision: u.date_precision, status: u.status, confidence: u.confidence,
      sensitivity: u.sensitivity, review_state: u.review_state, recorded_at: iso(u.recorded_at),
      supersedes: null as string | null, superseded_by: u.superseded_by as string | null,
      entities: linksBy.get(u.id) ?? [], refs: refsBy.get(u.id) ?? [],
    })),
    ledger: ledger.rows.map((l) => ({ candidate_key: l.candidate_key, source: l.source_id, disposition: l.disposition, unit: l.unit_id,
      candidate: l.candidate, reasoning: l.reasoning, reviews: l.reviews })),
    revisions: revisions.rows,
    runs: runs.rows,
  };
}

export type ExportedBundle = Awaited<ReturnType<typeof exportBundle>>;

/** Converts superseded_by pointers into `supersedes` so importBundle can rebuild them. */
export function toImportable(e: ExportedBundle) {
  const supersedes = new Map<string, string>();
  for (const u of e.units) if (u.superseded_by) supersedes.set(u.superseded_by, u.key);
  return {
    ...e,
    units: e.units.map((u) => ({ ...u, supersedes: supersedes.get(u.key) ?? null })),
  };
}

function yamlStr(s: string) {
  return JSON.stringify(s);
}

export function toMarkdown(e: ExportedBundle): string {
  const ents = new Map(e.entities.map((x) => [x.key, x]));
  const srcs = new Map(e.sources.map((x) => [x.key, x]));
  const out: string[] = [`# Second Brain export`, ``, `Exported ${e.exported_at}. ${e.units.length} knowledge units, ${e.entities.length} entities, ${e.sources.length} sources.`, ``];
  out.push(`## Entities`, ``);
  for (const x of e.entities) {
    out.push(`### ${x.name} (${x.kind})`, ``);
    if (x.aliases.length) out.push(`Also known as: ${x.aliases.join(", ")}`, ``);
    if (x.summary) out.push(x.summary, ``);
  }
  const byCat = new Map<string, typeof e.units>();
  for (const u of e.units) {
    const arr = byCat.get(u.category) ?? [];
    arr.push(u);
    byCat.set(u.category, arr);
  }
  for (const [cat, units] of [...byCat.entries()].sort()) {
    out.push(`## ${cat[0].toUpperCase()}${cat.slice(1)}`, ``);
    for (const u of units) {
      out.push(`### ${u.title}`, ``, "```yaml",
        `id: ${u.key}`, `status: ${u.status}`, `review_state: ${u.review_state}`, `confidence: ${u.confidence}`,
        `sensitivity: ${u.sensitivity}`, `event_date: ${u.event_date ?? "null"}`, `recorded_at: ${u.recorded_at}`,
        `entities: [${u.entities.map((l) => yamlStr(ents.get(l.entity)?.name ?? l.entity)).join(", ")}]`,
        u.superseded_by ? `superseded_by: ${u.superseded_by}` : `superseded_by: null`, "```", ``, u.claim, ``);
      if (u.original_wording) out.push(`> ${u.original_wording.replace(/\n/g, "\n> ")}`, ``);
      if (u.refs.length) {
        out.push(`Sources:`);
        for (const r of u.refs) {
          const s = srcs.get(r.source);
          out.push(`- ${s?.title || s?.external_id || r.source}${r.locator ? ` (${r.locator})` : ""}${r.excerpt ? `: “${r.excerpt.replace(/\n/g, " ").slice(0, 300)}”` : ""}`);
        }
        out.push(``);
      }
    }
  }
  return out.join("\n");
}

function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? "" : typeof v === "string" ? v : JSON.stringify(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // neutralize spreadsheet formulas
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(e: ExportedBundle): string {
  const ents = new Map(e.entities.map((x) => [x.key, x.name]));
  const cols = ["id", "category", "title", "claim", "status", "confidence", "sensitivity", "review_state", "event_date", "recorded_at", "entities", "source_count"];
  const lines = [cols.join(",")];
  for (const u of e.units) {
    lines.push([u.key, u.category, u.title, u.claim, u.status, u.confidence, u.sensitivity, u.review_state, u.event_date, u.recorded_at,
      u.entities.map((l) => ents.get(l.entity) ?? l.entity).join("; "), u.refs.length].map(csvCell).join(","));
  }
  return lines.join("\n") + "\n";
}

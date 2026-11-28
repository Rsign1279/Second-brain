import "server-only";
import type { PoolClient } from "pg";
import { withUser } from "@/lib/db";
import type { Owner } from "@/lib/auth";
import { claimHash, redactDeep } from "./normalize";
import { serial } from "./serial";
import { EntityInput, UnitInput, type Category } from "./types";

export type UnitRow = {
  id: string; category: Category; title: string; claim: string; original_wording: string;
  details: Record<string, unknown>; event_date: string | null; event_date_end: string | null;
  date_precision: string; recorded_at: string; status: string; superseded_by: string | null;
  confidence: string; sensitivity: string; review_state: string; created_at: string; updated_at: string;
};
export type EntityRow = {
  id: string; kind: string; name: string; aliases: string[]; summary: string;
  details: Record<string, unknown>; created_at: string; updated_at: string;
};

const UNIT_COLS = `u.id, u.category, u.title, u.claim, u.original_wording, u.details,
  to_char(u.event_date,'YYYY-MM-DD') as event_date, to_char(u.event_date_end,'YYYY-MM-DD') as event_date_end,
  u.date_precision, u.recorded_at, u.status, u.superseded_by, u.confidence, u.sensitivity,
  u.review_state, u.created_at, u.updated_at`;

// ---------------------------------------------------------------- overview

export async function overview(owner: Owner) {
  return withUser(owner.id, async (c) => {
    const [counts, projects, goals, recent, upcoming, decisions, sources, ledger, inbox, revisions] = await serial([
      () => c.query(`select category, status, count(*)::int as n from knowledge_units where review_state='approved' group by 1,2`),
      () => c.query(`select e.id, e.name, e.summary, e.updated_at, count(u.id)::int as units,
                 max(u.updated_at) as last_activity,
                 coalesce(e.details->>'status','') as project_status
               from entities e left join unit_entities ue on ue.entity_id=e.id
               left join knowledge_units u on u.id=ue.unit_id and u.review_state='approved'
               where e.kind='project' group by e.id order by (coalesce(e.details->>'status','')='active') desc, last_activity desc nulls last limit 8`),
      () => c.query(`select ${UNIT_COLS} from knowledge_units u where category='goal' and status='current' and review_state='approved' order by updated_at desc limit 6`),
      () => c.query(`select ${UNIT_COLS} from knowledge_units u where review_state='approved' order by updated_at desc limit 8`),
      () => c.query(`select ${UNIT_COLS} from knowledge_units u where category in ('task','commitment','event','academic','goal')
               and status='current' and review_state='approved' and event_date >= current_date order by event_date asc limit 8`),
      () => c.query(`select ${UNIT_COLS} from knowledge_units u where category='decision' and review_state='approved'
               and (details->>'outcome' is null or details->>'outcome' = '' or details->>'state' = 'open') and status='current'
               order by updated_at desc limit 6`),
      () => c.query(`select status, count(*)::int as n from sources group by 1`),
      () => c.query(`select disposition, count(*)::int as n from migration_ledger group by 1`),
      () => c.query(`select review_state, count(*)::int as n from knowledge_units where review_state in ('inbox','conflict') group by 1`),
      () => c.query(`select r.op, r.changed_at, r.unit_id, coalesce(r.new_row->>'title', r.old_row->>'title') as title
               from knowledge_revisions r order by r.changed_at desc limit 8`),
    ]);
    return {
      counts: counts.rows as { category: string; status: string; n: number }[],
      projects: projects.rows,
      goals: goals.rows as UnitRow[],
      recent: recent.rows as UnitRow[],
      upcoming: upcoming.rows as UnitRow[],
      openDecisions: decisions.rows as UnitRow[],
      sources: sources.rows as { status: string; n: number }[],
      ledger: ledger.rows as { disposition: string; n: number }[],
      review: inbox.rows as { review_state: string; n: number }[],
      revisions: revisions.rows as { op: string; changed_at: string; unit_id: string; title: string }[],
    };
  });
}

// ---------------------------------------------------------------- listing & search

export type UnitFilter = {
  categories?: string[]; status?: string; entityId?: string; reviewState?: string;
  from?: string; to?: string; sensitivityMax?: string; hasEvidence?: boolean;
  limit?: number; offset?: number; order?: "updated" | "event";
};

const SENS_ORDER = ["normal", "personal", "sensitive", "restricted"];

function filterSql(f: UnitFilter, params: unknown[]): string {
  const w: string[] = [];
  const p = (v: unknown) => { params.push(v); return `$${params.length}`; };
  w.push(`u.review_state = ${p(f.reviewState ?? "approved")}`);
  if (f.categories?.length) w.push(`u.category = any(${p(f.categories)})`);
  if (f.status === "current") w.push(`u.status = 'current'`);
  else if (f.status === "historical") w.push(`u.status in ('historical','superseded')`);
  if (f.entityId) w.push(`exists (select 1 from unit_entities ue where ue.unit_id=u.id and ue.entity_id=${p(f.entityId)})`);
  if (f.from) w.push(`u.event_date >= ${p(f.from)}::date`);
  if (f.to) w.push(`u.event_date <= ${p(f.to)}::date`);
  if (f.sensitivityMax) {
    const allowed = SENS_ORDER.slice(0, SENS_ORDER.indexOf(f.sensitivityMax) + 1);
    w.push(`u.sensitivity = any(${p(allowed)})`);
  }
  if (f.hasEvidence === true) w.push(`exists (select 1 from source_refs r where r.unit_id=u.id)`);
  if (f.hasEvidence === false) w.push(`not exists (select 1 from source_refs r where r.unit_id=u.id)`);
  return w.join(" and ");
}

export async function listUnits(owner: Owner, f: UnitFilter = {}) {
  return withUser(owner.id, async (c) => {
    const params: unknown[] = [];
    const where = filterSql(f, params);
    const order = f.order === "event" ? "u.event_date desc nulls last, u.updated_at desc" : "u.updated_at desc";
    params.push(Math.min(f.limit ?? 100, 500), f.offset ?? 0);
    const { rows } = await c.query(
      `select ${UNIT_COLS}, (select count(*)::int from source_refs r where r.unit_id=u.id) as ref_count,
         (select coalesce(json_agg(json_build_object('id',e.id,'name',e.name,'kind',e.kind)),'[]') from unit_entities ue join entities e on e.id=ue.entity_id where ue.unit_id=u.id) as entities
       from knowledge_units u where ${where} order by ${order} limit $${params.length - 1} offset $${params.length}`,
      params,
    );
    return rows as (UnitRow & { ref_count: number; entities: { id: string; name: string; kind: string }[] })[];
  });
}

/** Splits a query into positive text and "-word" exclusions; escapes LIKE wildcards with '!'. */
export function parseQuery(query: string) {
  const negRe = /(?:^|\s)-([\p{L}\p{N}_]{2,})/gu;
  const negated = [...query.matchAll(negRe)].map((m) => m[1].toLowerCase());
  const positive = query.replace(negRe, " ").trim() || query;
  const likeSafe = positive.toLowerCase().replace(/[!%_]/g, (m) => "!" + m);
  return { positive, negated, likeSafe };
}

export type SearchHit = UnitRow & { rank: number; excerpt: string; matched_via: string; entities: { id: string; name: string; kind: string }[] };

/**
 * Full-text + alias-aware + fuzzy search. Phrases in double quotes are exact
 * (websearch syntax); entity names and aliases pull in linked knowledge.
 */
export async function search(owner: Owner, q: string, f: UnitFilter = {}): Promise<{ hits: SearchHit[]; entities: EntityRow[] }> {
  const query = q.trim().slice(0, 500);
  if (!query) return { hits: [], entities: [] };
  const { positive, negated, likeSafe } = parseQuery(query);
  return withUser(owner.id, async (c) => {
    const params: unknown[] = [query];
    const where = filterSql({ ...f }, params);
    params.push(positive);
    const pPos = `$${params.length}`;
    params.push(negated);
    const pNeg = `$${params.length}`;
    params.push(Math.min(f.limit ?? 50, 200));
    const { rows } = await c.query(
      `with q as (select websearch_to_tsquery('english', $1) as tsq, lower($1) as raw),
       ent as (
         select e.id from entities e, q
         where lower(e.name) = q.raw or q.raw = any(select lower(a) from unnest(e.aliases) a)
            or similarity(e.name, $1) > 0.45
            or exists (select 1 from unnest(e.aliases) a where similarity(a, $1) > 0.5)
       ),
       scored as (
         select u.*,
           ts_rank_cd(u.search, q.tsq) * 2 as fts,
           greatest(similarity(u.claim, ${pPos}), similarity(u.title, ${pPos})) as trg,
           exists (select 1 from unit_entities ue where ue.unit_id = u.id and ue.entity_id in (select id from ent)) as via_entity,
           position(lower(trim(both '"' from ${pPos})) in lower(u.title || ' ' || u.claim || ' ' || u.original_wording)) > 0 as literal
         from knowledge_units u, q
       )
       select ${UNIT_COLS},
         (u.fts + u.trg + case when u.via_entity then 0.6 else 0 end + case when u.literal then 0.4 else 0 end) as rank,
         case when u.fts > 0 then 'text' when u.via_entity then 'entity' when u.literal then 'exact' else 'fuzzy' end as matched_via,
         ts_headline('english', u.claim, (select tsq from q), 'MaxWords=40, MinWords=12, StartSel=<<, StopSel=>>') as excerpt,
         (select coalesce(json_agg(json_build_object('id',e.id,'name',e.name,'kind',e.kind)),'[]') from unit_entities ue join entities e on e.id=ue.entity_id where ue.unit_id=u.id) as entities
       from scored u
       where (u.fts > 0 or u.trg > 0.3 or u.via_entity or u.literal) and ${where}
         and not exists (select 1 from unnest(${pNeg}::text[]) w where position(w in lower(u.title || ' ' || u.claim || ' ' || u.original_wording)) > 0)
       order by rank desc, u.updated_at desc
       limit $${params.length}`,
      params,
    );
    const ents = positive.length < 3 ? { rows: [] } : await c.query(
      `select * from entities e where lower(e.name) like '%' || $1 || '%' escape '!' or similarity(e.name,$2) > 0.4
         or exists (select 1 from unnest(e.aliases) a where lower(a) like '%' || $1 || '%' escape '!')
       order by similarity(e.name,$2) desc limit 10`,
      [likeSafe, positive],
    );
    return { hits: rows as SearchHit[], entities: ents.rows as EntityRow[] };
  });
}

// ---------------------------------------------------------------- single unit

export async function getUnit(owner: Owner, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return withUser(owner.id, async (c) => {
    const u = await c.query(`select ${UNIT_COLS} from knowledge_units u where u.id=$1`, [id]);
    if (!u.rows[0]) return null;
    const [ents, refs, revs, supersedes, successor, ledger] = await serial([
      () => c.query(`select e.id, e.name, e.kind, ue.role from unit_entities ue join entities e on e.id=ue.entity_id where ue.unit_id=$1 order by e.name`, [id]),
      () => c.query(`select r.id, r.locator, r.excerpt, s.id as source_id, s.title, s.kind, s.external_id, s.occurred_at, s.uri
               from source_refs r join sources s on s.id=r.source_id where r.unit_id=$1 order by s.occurred_at nulls last`, [id]),
      () => c.query(`select id, op, changed_at, old_row, new_row from knowledge_revisions where unit_id=$1 order by changed_at desc limit 50`, [id]),
      () => c.query(`select id, title, status from knowledge_units where superseded_by=$1`, [id]),
      () => u.rows[0].superseded_by ? c.query(`select id, title, status from knowledge_units where id=$1`, [u.rows[0].superseded_by]) : Promise.resolve({ rows: [] }),
      () => c.query(`select disposition, reasoning, reviews, created_at from migration_ledger where unit_id=$1 order by created_at`, [id]),
    ]);
    return {
      unit: u.rows[0] as UnitRow,
      entities: ents.rows as { id: string; name: string; kind: string; role: string }[],
      refs: refs.rows,
      revisions: revs.rows,
      supersedes: supersedes.rows as { id: string; title: string; status: string }[],
      successor: (successor.rows[0] ?? null) as { id: string; title: string; status: string } | null,
      ledger: ledger.rows,
    };
  });
}

async function linkEntities(c: PoolClient, unitId: string, entityIds: string[]) {
  await c.query(`delete from unit_entities where unit_id=$1 and not (entity_id = any($2::uuid[]))`, [unitId, entityIds]);
  for (const eid of entityIds) {
    await c.query(`insert into unit_entities (unit_id, entity_id) values ($1,$2) on conflict do nothing`, [unitId, eid]);
  }
}

export class DuplicateError extends Error {
  constructor(public existingId: string) { super("An identical claim already exists"); }
}

export async function createUnit(owner: Owner, raw: unknown, entityIds: string[] = []) {
  const input = redactDeep(UnitInput.parse(raw)).value;
  const claim = input.claim;
  const original = input.original_wording;
  return withUser(owner.id, async (c) => {
    const hash = claimHash(claim);
    const dupe = await c.query(`select id from knowledge_units where claim_hash=$1`, [hash]);
    if (dupe.rows[0]) throw new DuplicateError(dupe.rows[0].id);
    const { rows } = await c.query(
      `insert into knowledge_units (category,title,claim,original_wording,details,event_date,event_date_end,date_precision,status,confidence,sensitivity,review_state,claim_hash)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) returning id`,
      [input.category, input.title, claim, original, input.details, input.event_date, input.event_date_end,
       input.date_precision, input.status, input.confidence, input.sensitivity, input.review_state, hash],
    );
    await linkEntities(c, rows[0].id, entityIds);
    return rows[0].id as string;
  });
}

export async function updateUnit(owner: Owner, id: string, raw: unknown, entityIds?: string[]) {
  const input = redactDeep(UnitInput.parse(raw)).value;
  const claim = input.claim;
  const original = input.original_wording;
  return withUser(owner.id, async (c) => {
    const hash = claimHash(claim);
    const dupe = await c.query(`select id from knowledge_units where claim_hash=$1 and id<>$2`, [hash, id]);
    if (dupe.rows[0]) throw new DuplicateError(dupe.rows[0].id);
    const r = await c.query(
      `update knowledge_units set category=$2,title=$3,claim=$4,original_wording=$5,details=$6,event_date=$7,event_date_end=$8,
         date_precision=$9,status=$10,confidence=$11,sensitivity=$12,review_state=$13,claim_hash=$14 where id=$1`,
      [id, input.category, input.title, claim, original, input.details, input.event_date, input.event_date_end,
       input.date_precision, input.status, input.confidence, input.sensitivity, input.review_state, hash],
    );
    if (r.rowCount !== 1) throw new Error("not found");
    if (entityIds) await linkEntities(c, id, entityIds);
  });
}

export async function setReviewState(owner: Owner, id: string, state: "approved" | "rejected" | "inbox") {
  return withUser(owner.id, async (c) => {
    const r = await c.query(`update knowledge_units set review_state=$2 where id=$1`, [id, state]);
    if (r.rowCount !== 1) throw new Error("not found");
  });
}

/** Marks `oldId` as superseded by `newId` (an update that keeps history). */
export async function supersede(owner: Owner, oldId: string, newId: string) {
  if (oldId === newId) throw new Error("cannot supersede itself");
  return withUser(owner.id, async (c) => {
    const r = await c.query(`update knowledge_units set status='superseded', superseded_by=$2 where id=$1`, [oldId, newId]);
    if (r.rowCount !== 1) throw new Error("not found");
  });
}

/** Conflict resolution: keep one unit current, mark the other historical/rejected. */
export async function resolveConflict(owner: Owner, keepId: string, otherId: string, action: "supersede" | "reject" | "keep_both") {
  return withUser(owner.id, async (c) => {
    await c.query(`update knowledge_units set review_state='approved' where id=$1`, [keepId]);
    if (action === "supersede") await c.query(`update knowledge_units set review_state='approved', status='superseded', superseded_by=$2 where id=$1`, [otherId, keepId]);
    else if (action === "reject") await c.query(`update knowledge_units set review_state='rejected' where id=$1`, [otherId]);
    else await c.query(`update knowledge_units set review_state='approved' where id=$1`, [otherId]);
  });
}

export async function deleteUnit(owner: Owner, id: string, eraseHistory = false) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("not found");
  return withUser(owner.id, async (c) => {
    // A unit that this one superseded becomes current again (history stays intact).
    await c.query(`update knowledge_units set status='current', superseded_by=null where superseded_by=$1`, [id]);
    const r = await c.query(`delete from knowledge_units where id=$1`, [id]);
    if (r.rowCount !== 1) throw new Error("not found");
    if (eraseHistory) await c.query(`delete from knowledge_revisions where unit_id=$1`, [id]);
  });
}

export async function reviewQueue(owner: Owner) {
  return withUser(owner.id, async (c) => {
    const { rows } = await c.query(
      `select ${UNIT_COLS},
         (select coalesce(json_agg(json_build_object('id',k.id,'title',k.title,'claim',k.claim,'status',k.status)),'[]')
            from (select k.id, k.title, k.claim, k.status from knowledge_units k
                  where k.id<>u.id and k.review_state='approved' and k.category=u.category and similarity(k.claim,u.claim) > 0.35
                  order by similarity(k.claim,u.claim) desc limit 3) k) as similar,
         (select l.reasoning from migration_ledger l where l.unit_id=u.id order by l.created_at desc limit 1) as reasoning,
         (select l.candidate->>'conflicts_with' from migration_ledger l where l.unit_id=u.id order by l.created_at desc limit 1) as conflicts_with,
         (select json_build_object('id',k.id,'title',k.title,'claim',k.claim,'status',k.status) from knowledge_units k
            where k.id::text = (select l.candidate->>'conflicts_with' from migration_ledger l where l.unit_id=u.id order by l.created_at desc limit 1)) as counterpart
       from knowledge_units u where u.review_state in ('inbox','conflict') order by u.review_state desc, u.created_at limit 200`,
    );
    return rows as (UnitRow & { similar: { id: string; title: string; claim: string; status: string }[]; reasoning: string | null; conflicts_with: string | null; counterpart: { id: string; title: string; claim: string; status: string } | null })[];
  });
}

// ---------------------------------------------------------------- entities

export async function listEntities(owner: Owner, kinds?: string[]) {
  return withUser(owner.id, async (c) => {
    const { rows } = await c.query(
      `select e.*, (select count(*)::int from unit_entities ue join knowledge_units u on u.id=ue.unit_id and u.review_state='approved' where ue.entity_id=e.id) as unit_count
       from entities e where ($1::text[] is null or e.kind = any($1)) order by unit_count desc, e.name`,
      [kinds ?? null],
    );
    return rows as (EntityRow & { unit_count: number })[];
  });
}

export async function getEntity(owner: Owner, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return withUser(owner.id, async (c) => {
    const e = await c.query(`select * from entities where id=$1`, [id]);
    if (!e.rows[0]) return null;
    const units = await c.query(
      `select ${UNIT_COLS}, (select count(*)::int from source_refs r where r.unit_id=u.id) as ref_count
       from knowledge_units u join unit_entities ue on ue.unit_id=u.id
       where ue.entity_id=$1 and u.review_state='approved' order by u.status, u.event_date desc nulls last, u.updated_at desc`, [id]);
    const related = await c.query(
      `select e2.id, e2.name, e2.kind, count(*)::int as shared from unit_entities a
       join unit_entities b on b.unit_id=a.unit_id and b.entity_id<>a.entity_id
       join entities e2 on e2.id=b.entity_id where a.entity_id=$1 group by e2.id order by shared desc limit 20`, [id]);
    return { entity: e.rows[0] as EntityRow, units: units.rows as (UnitRow & { ref_count: number })[], related: related.rows as { id: string; name: string; kind: string; shared: number }[] };
  });
}

export async function upsertEntity(owner: Owner, raw: unknown, id?: string) {
  const input = redactDeep(EntityInput.parse(raw)).value;
  return withUser(owner.id, async (c) => {
    if (id) {
      const r = await c.query(`update entities set kind=$2,name=$3,aliases=$4,summary=$5,details=$6 where id=$1`,
        [id, input.kind, input.name, input.aliases, input.summary, input.details]);
      if (r.rowCount !== 1) throw new Error("not found");
      return id;
    }
    const { rows } = await c.query(
      `insert into entities (kind,name,aliases,summary,details) values ($1,$2,$3,$4,$5)
       on conflict (owner_id, kind, lower(name)) do update set aliases = (select array(select distinct unnest(entities.aliases || excluded.aliases))) returning id`,
      [input.kind, input.name, input.aliases, input.summary, input.details]);
    return rows[0].id as string;
  });
}

export async function deleteEntity(owner: Owner, id: string) {
  return withUser(owner.id, async (c) => {
    const r = await c.query(`delete from entities where id=$1`, [id]);
    if (r.rowCount !== 1) throw new Error("not found");
  });
}

// ---------------------------------------------------------------- timeline & graph

export async function timeline(owner: Owner, categories?: string[]) {
  return withUser(owner.id, async (c) => {
    const { rows } = await c.query(
      `select ${UNIT_COLS} from knowledge_units u where u.review_state='approved' and u.event_date is not null
         and ($1::text[] is null or u.category = any($1)) order by u.event_date desc, u.title limit 1000`,
      [categories?.length ? categories : null]);
    return rows as UnitRow[];
  });
}

/** Graph edges come only from stored links: entity—entity weight = number of shared knowledge units. */
export async function graph(owner: Owner, kinds?: string[], minShared = 1) {
  return withUser(owner.id, async (c) => {
    const nodes = await c.query(
      `select e.id, e.name, e.kind, count(ue.unit_id)::int as units from entities e
       left join unit_entities ue on ue.entity_id=e.id
       where ($1::text[] is null or e.kind = any($1)) group by e.id having count(ue.unit_id) > 0`,
      [kinds?.length ? kinds : null]);
    const ids = nodes.rows.map((n) => n.id);
    const edges = await c.query(
      `select a.entity_id as source, b.entity_id as target, count(*)::int as shared,
         (array_agg(u.title order by u.updated_at desc))[1:3] as examples
       from unit_entities a join unit_entities b on b.unit_id=a.unit_id and a.entity_id < b.entity_id
       join knowledge_units u on u.id=a.unit_id and u.review_state='approved'
       where a.entity_id = any($1::uuid[]) and b.entity_id = any($1::uuid[])
       group by 1,2 having count(*) >= $2`,
      [ids, minShared]);
    return { nodes: nodes.rows as { id: string; name: string; kind: string; units: number }[], edges: edges.rows as { source: string; target: string; shared: number; examples: string[] }[] };
  });
}

// ---------------------------------------------------------------- migration center & audit

export async function migrationStatus(owner: Owner) {
  return withUser(owner.id, async (c) => {
    const [sources, ledger, runs, recent, units, refs, conflicts] = await serial([
      () => c.query(`select kind, status, count(*)::int as n from sources group by 1,2 order by 1,2`),
      () => c.query(`select disposition, count(*)::int as n from migration_ledger group by 1`),
      () => c.query(`select * from migration_runs order by started_at desc limit 20`),
      () => c.query(`select l.id, l.candidate_key, l.disposition, l.reasoning, l.reviews, l.created_at, l.unit_id, s.title as source_title,
                 l.candidate->>'title' as candidate_title
               from migration_ledger l left join sources s on s.id=l.source_id order by l.created_at desc limit 100`),
      () => c.query(`select review_state, count(*)::int as n from knowledge_units group by 1`),
      () => c.query(`select count(*)::int as with_refs from knowledge_units u where exists (select 1 from source_refs r where r.unit_id=u.id)`),
      () => c.query(`select count(*)::int as n from migration_ledger where disposition='CONFLICT'`),
    ]);
    const reviewCount = await c.query(`select coalesce(sum(jsonb_array_length(reviews)),0)::int as n from migration_ledger`);
    const sourceList = await c.query(`select id, kind, title, external_id, status, occurred_at, notes,
        (select count(*)::int from source_refs r where r.source_id=s.id) as refs from sources s order by occurred_at desc nulls last, title limit 500`);
    return {
      sourcesByStatus: sources.rows as { kind: string; status: string; n: number }[],
      ledger: ledger.rows as { disposition: string; n: number }[],
      runs: runs.rows,
      recent: recent.rows,
      units: units.rows as { review_state: string; n: number }[],
      withRefs: refs.rows[0].with_refs as number,
      conflicts: conflicts.rows[0].n as number,
      reviews: reviewCount.rows[0].n as number,
      sources: sourceList.rows,
    };
  });
}

export async function auditLog(owner: Owner, limit = 200) {
  return withUser(owner.id, async (c) => {
    const { rows } = await c.query(
      `select r.id, r.op, r.changed_at, r.unit_id, coalesce(r.new_row->>'title', r.old_row->>'title') as title,
         (select array_agg(k) from jsonb_object_keys(coalesce(r.new_row,'{}'::jsonb)) k
            where r.op='update' and r.new_row->k is distinct from r.old_row->k and k not in ('updated_at')) as changed
       from knowledge_revisions r order by r.changed_at desc limit $1`, [limit]);
    return rows as { id: number; op: string; changed_at: string; unit_id: string; title: string; changed: string[] | null }[];
  });
}

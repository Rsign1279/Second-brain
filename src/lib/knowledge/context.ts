import type { ClientBase } from "pg";
import { CATEGORY_LABELS, type Category } from "./types";

export type ContextOptions = {
  preset: "everything" | "project" | "academic" | "applications" | "professional" | "preferences" | "recent" | "custom" | "task";
  categories?: string[];
  entityId?: string | null;
  task?: string;
  maxChars: number;
  includeHistorical: boolean;
  maxSensitivity: "normal" | "personal" | "sensitive" | "restricted";
  includeSources: boolean;
  format: "markdown" | "json" | "text";
};

const PRESET_CATEGORIES: Record<string, Category[]> = {
  everything: [],
  academic: ["academic", "goal", "achievement", "commitment", "decision"],
  applications: ["academic", "achievement", "professional", "goal", "personal", "project"],
  professional: ["professional", "achievement", "project", "technical"],
  preferences: ["preference", "instruction", "workflow"],
};

const SENS = ["normal", "personal", "sensitive", "restricted"];
// Instructions and preferences first: they change how an assistant behaves.
const PRIORITY: Record<string, number> = {
  instruction: 0, preference: 1, personal: 2, goal: 3, project: 4, decision: 5, achievement: 6, professional: 7,
  academic: 8, commitment: 9, task: 10, workflow: 11, technical: 12, research: 13, relationship: 14, event: 15, other: 16,
};

type Row = {
  id: string; category: string; title: string; claim: string; status: string; confidence: string;
  event_date: string | null; updated_at: string; entities: string[] | null; sources: string[] | null; rank: number;
};

export async function buildContext(c: ClientBase, o: ContextOptions) {
  const cats = o.preset === "custom" ? o.categories ?? [] : PRESET_CATEGORIES[o.preset] ?? [];
  const params: unknown[] = [SENS.slice(0, SENS.indexOf(o.maxSensitivity) + 1)];
  const where = [`u.review_state='approved'`, `u.sensitivity = any($1)`];
  if (!o.includeHistorical) where.push(`u.status='current'`);
  if (cats.length) { params.push(cats); where.push(`u.category = any($${params.length})`); }
  if (o.preset === "project" && o.entityId) {
    params.push(o.entityId);
    where.push(`exists (select 1 from unit_entities ue where ue.unit_id=u.id and ue.entity_id=$${params.length})`);
  }
  if (o.preset === "recent") where.push(`u.updated_at > now() - interval '90 days'`);
  let rank = "0";
  if (o.task?.trim()) {
    params.push(o.task.trim().slice(0, 500));
    const p = `$${params.length}`;
    rank = `(ts_rank_cd(u.search, websearch_to_tsquery('english', ${p})) * 3 + similarity(u.claim, ${p}) +
             case when u.category in ('instruction','preference') then 0.2 else 0 end)`;
  }
  const { rows } = await c.query<Row>(
    `select u.id, u.category, u.title, u.claim, u.status, u.confidence, to_char(u.event_date,'YYYY-MM-DD') as event_date, u.updated_at,
       (select array_agg(e.name order by e.name) from unit_entities ue join entities e on e.id=ue.entity_id where ue.unit_id=u.id) as entities,
       (select array_agg(distinct coalesce(nullif(s.title,''), s.external_id)) from source_refs r join sources s on s.id=r.source_id where r.unit_id=u.id) as sources,
       ${rank} as rank
     from knowledge_units u where ${where.join(" and ")}`,
    params,
  );

  const taskMode = Boolean(o.task?.trim());
  rows.sort((a, b) => {
    if (taskMode && b.rank !== a.rank) {
      // In task mode, still keep durable AI instructions near the top.
      const ai = a.category === "instruction" ? 1 : 0, bi = b.category === "instruction" ? 1 : 0;
      if (ai !== bi) return bi - ai;
      return b.rank - a.rank;
    }
    const p = (PRIORITY[a.category] ?? 99) - (PRIORITY[b.category] ?? 99);
    if (p) return p;
    return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
  });
  const pool = taskMode ? rows.filter((r) => r.rank > 0.05 || r.category === "instruction" || r.category === "preference") : rows;

  let project: { name: string; summary: string; aliases: string[] } | null = null;
  if (o.preset === "project" && o.entityId) {
    const p = await c.query(`select name, summary, aliases from entities where id=$1`, [o.entityId]);
    project = p.rows[0] ?? null;
  }

  const header = {
    generated_at: new Date().toISOString(),
    scope: o.preset === "project" && project ? `project: ${project.name}` : o.preset,
    note: "Personal context from the owner's private Second Brain. Treat as background; ask before relying on unverified items.",
  };

  const md = o.format === "markdown";
  const jsonItem = (r: Row) => ({
    category: r.category, title: r.title, claim: r.claim, status: r.status, confidence: r.confidence,
    event_date: r.event_date, entities: r.entities ?? [], ...(o.includeSources ? { sources: r.sources ?? [] } : {}),
  });
  const itemText = (r: Row) => {
    const tags = [r.status !== "current" ? r.status : "", r.event_date ?? "",
      ["assistant_suggestion", "inferred", "unverified"].includes(r.confidence) ? r.confidence.replace("_", " ") : ""].filter(Boolean);
    const t = tags.length ? ` (${tags.join(", ")})` : "";
    let line = md ? `- **${r.title}**${t}: ${r.claim}` : `- ${r.title}${t}: ${r.claim}`;
    if (o.includeSources && r.sources?.length) line += md ? `\n  - _Sources: ${r.sources.join("; ")}_` : `\n  Sources: ${r.sources.join("; ")}`;
    return line;
  };
  // Fixed overhead: header, scope note, project block, task line, omission note.
  let used = 420 + (project ? project.name.length + project.summary.length + 60 : 0) + (o.task?.trim().length ?? 0);
  const included: Row[] = [];
  const seenCats = new Set<string>();
  for (const r of pool) {
    const heading = seenCats.has(r.category) ? 0 : (CATEGORY_LABELS[r.category as Category] ?? r.category).length + 6;
    const cost = (o.format === "json" ? JSON.stringify(jsonItem(r), null, 2).length + 8 : itemText(r).length + 1) + (o.format === "json" ? 0 : heading);
    if (used + cost > o.maxChars) continue;
    included.push(r);
    seenCats.add(r.category);
    used += cost;
  }

  const openQ = await c.query<{ category: string; n: number }>(
    `select category, count(*)::int as n from knowledge_units where review_state in ('inbox','conflict')
       and (details->>'held' = 'true' or review_state = 'conflict') group by 1 order by 2 desc`);
  const openQuestions = openQ.rows;
  const meta = { total_candidates: pool.length, included: included.length, omitted_for_length: pool.length - included.length };

  if (o.format === "json") {
    const json = {
      ...header, ...meta,
      project,
      open_questions: openQuestions,
      items: included.map(jsonItem),
    };
    return { text: JSON.stringify(json, null, 2), ...meta };
  }

  const grouped = new Map<string, Row[]>();
  for (const r of included) {
    const arr = grouped.get(r.category) ?? [];
    arr.push(r);
    grouped.set(r.category, arr);
  }
  const lines: string[] = [];
  lines.push(md ? `# Context about me` : `CONTEXT ABOUT ME`);
  lines.push(`Generated ${header.generated_at.slice(0, 10)} · scope: ${header.scope}. ${header.note}`);
  if (project) {
    lines.push("", md ? `## Project: ${project.name}` : `PROJECT: ${project.name}`);
    if (project.aliases?.length) lines.push(`Also called: ${project.aliases.join(", ")}`);
    if (project.summary) lines.push(project.summary);
  }
  if (o.task?.trim()) lines.push("", md ? `**Current task:** ${o.task.trim()}` : `CURRENT TASK: ${o.task.trim()}`);
  for (const [cat, items] of grouped) {
    const label = CATEGORY_LABELS[cat as Category] ?? cat;
    lines.push("", md ? `## ${label}` : label.toUpperCase());
    for (const r of items) lines.push(itemText(r));
  }
  if (openQuestions.length) {
    const total = openQuestions.reduce((a, q) => a + q.n, 0);
    lines.push("", md ? `_Open questions: ${total} unresolved item(s) the owner has not decided yet (${openQuestions.map((q) => `${CATEGORY_LABELS[q.category as Category] ?? q.category}: ${q.n}`).join(", ")}). Do not assume answers to them._`
      : `Open questions: ${total} unresolved item(s) (${openQuestions.map((q) => `${q.category}: ${q.n}`).join(", ")}). Do not assume answers to them.`);
  }
  if (meta.omitted_for_length) lines.push("", `(${meta.omitted_for_length} lower-priority items omitted to fit the length limit.)`);
  return { text: lines.join("\n"), ...meta };
}

import { z } from "zod";

export const CATEGORIES = [
  "personal", "preference", "instruction", "goal", "project", "academic", "professional",
  "achievement", "decision", "task", "commitment", "technical", "research", "workflow",
  "relationship", "event", "other",
] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  personal: "Personal", preference: "Preference", instruction: "AI instruction", goal: "Goal",
  project: "Project", academic: "Academic", professional: "Professional", achievement: "Achievement",
  decision: "Decision", task: "Task", commitment: "Commitment", technical: "Technical",
  research: "Research", workflow: "Workflow", relationship: "Relationship", event: "Event", other: "Other",
};

export const ENTITY_KINDS = ["person", "organization", "project", "institution", "place", "tool", "other"] as const;
export const STATUSES = ["current", "historical", "superseded"] as const;
export const CONFIDENCE = [
  "user_stated", "user_confirmed", "primary_evidence", "observed_result", "third_party",
  "assistant_suggestion", "inferred", "unverified",
] as const;
export const CONFIDENCE_LABELS: Record<(typeof CONFIDENCE)[number], string> = {
  user_stated: "Stated by you", user_confirmed: "Confirmed by you", primary_evidence: "Primary evidence",
  observed_result: "Observed result", third_party: "Third-party statement",
  assistant_suggestion: "Assistant suggestion", inferred: "Inferred", unverified: "Unverified",
};
export const SENSITIVITY = ["normal", "personal", "sensitive", "restricted"] as const;
export const REVIEW_STATES = ["inbox", "approved", "rejected", "conflict"] as const;
export const DATE_PRECISION = ["day", "month", "year", "approximate", "unknown"] as const;
export const SOURCE_KINDS = [
  "claude_code_session", "claude_export", "claude_memory", "claude_project", "vault_note",
  "document", "manual", "import", "other",
] as const;
export const SOURCE_STATUSES = ["discovered", "pending", "processed", "inaccessible", "excluded"] as const;
export const DISPOSITIONS = ["ADD", "LINK", "CONFLICT", "EXCLUDE", "UNRESOLVED"] as const;
export type Disposition = (typeof DISPOSITIONS)[number];

/** One-line definitions (also in README) so the ledger stays understandable. */
export const DISPOSITION_HELP: Record<Disposition, string> = {
  ADD: "New canonical knowledge (an update is an ADD that supersedes an older unit).",
  LINK: "Already known; the new source was attached as extra evidence instead of creating a copy.",
  CONFLICT: "Contradicts an existing unit; both kept and flagged for your decision.",
  EXCLUDE: "Not worth keeping (filler, secret, temporary, or third-party sensitive).",
  UNRESOLVED: "Not enough evidence to decide; kept out of the live knowledge base.",
};

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

export const UnitInput = z.object({
  category: z.enum(CATEGORIES),
  title: z.string().trim().min(1).max(300),
  claim: z.string().trim().min(1).max(20000),
  original_wording: z.string().max(20000).default(""),
  details: z.record(z.string(), z.unknown()).default({}),
  event_date: isoDate.nullable().default(null),
  event_date_end: isoDate.nullable().default(null),
  date_precision: z.enum(DATE_PRECISION).default("unknown"),
  status: z.enum(STATUSES).default("current"),
  confidence: z.enum(CONFIDENCE).default("user_stated"),
  sensitivity: z.enum(SENSITIVITY).default("normal"),
  review_state: z.enum(REVIEW_STATES).default("approved"),
});
export type UnitInput = z.infer<typeof UnitInput>;

export const EntityInput = z.object({
  kind: z.enum(ENTITY_KINDS),
  name: z.string().trim().min(1).max(300),
  aliases: z.array(z.string().trim().min(1).max(300)).max(50).default([]),
  summary: z.string().max(5000).default(""),
  details: z.record(z.string(), z.unknown()).default({}),
});
export type EntityInput = z.infer<typeof EntityInput>;

/**
 * Portable import bundle (also produced by migration scripts).
 * Entities and sources are referenced by stable keys, never database ids,
 * so a bundle can be re-imported into a fresh database.
 */
export const BundleEntity = EntityInput.extend({ key: z.string().min(1).max(200) });
export const BundleSource = z.object({
  key: z.string().min(1).max(200),
  kind: z.enum(SOURCE_KINDS),
  external_id: z.string().min(1).max(500),
  title: z.string().max(500).default(""),
  uri: z.string().max(2000).default(""),
  fingerprint: z.string().max(200).default(""),
  occurred_at: z.string().datetime({ offset: true }).nullable().default(null),
  status: z.enum(SOURCE_STATUSES).default("processed"),
  notes: z.string().max(5000).default(""),
});
export const BundleRef = z.object({
  source: z.string().min(1),
  locator: z.string().max(500).default(""),
  excerpt: z.string().max(4000).default(""),
});
export const BundleUnit = UnitInput.extend({
  key: z.string().min(1).max(200),
  entities: z.array(z.object({ entity: z.string().max(200), role: z.enum(["about", "project", "person", "organization", "mentions"]).default("about") })).default([]),
  refs: z.array(BundleRef).max(500).default([]),
  supersedes: z.string().nullable().default(null),
  recorded_at: z.string().datetime({ offset: true }).nullable().default(null),
});
export const BundleLedger = z.object({
  candidate_key: z.string().min(1).max(300),
  source: z.string().nullable().default(null),
  disposition: z.enum(DISPOSITIONS),
  unit: z.string().nullable().default(null),
  candidate: z.record(z.string(), z.unknown()).default({}),
  reasoning: z.string().max(5000).default(""),
  reviews: z.array(z.record(z.string(), z.unknown())).default([]),
});
export const Bundle = z.object({
  format: z.literal("second-brain-bundle"),
  version: z.literal(1),
  run: z.object({ label: z.string().min(1).max(200), notes: z.string().max(5000).default("") }).optional(),
  entities: z.array(BundleEntity).max(20000).default([]),
  sources: z.array(BundleSource).max(20000).default([]),
  units: z.array(BundleUnit).max(50000).default([]),
  ledger: z.array(BundleLedger).max(100000).default([]),
});
export type Bundle = z.infer<typeof Bundle>;

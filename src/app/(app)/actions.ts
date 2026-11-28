"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ZodError } from "zod";
import { requireOwner } from "@/lib/auth";
import {
  createUnit, deleteEntity, deleteUnit, DuplicateError, resolveConflict, setReviewState, supersede, updateUnit, upsertEntity,
} from "@/lib/knowledge/repo";

export type FormState = { error?: string; duplicateOf?: string; values?: Record<string, string | string[]>; attempt?: number };

const FIELD_LABELS: Record<string, string> = { title: "Title", claim: "Claim", category: "Category", name: "Name", kind: "Kind",
  event_date: "Event date", event_date_end: "Event end", aliases: "Aliases", summary: "Summary" };

function snapshot(f: FormData): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const k of new Set(f.keys())) {
    if (k.startsWith("$")) continue;
    const all = f.getAll(k).map(String);
    out[k] = k === "entities" ? all : all[0];
  }
  return out;
}

function unitFromForm(f: FormData) {
  let details: Record<string, unknown> = {};
  const rawDetails = String(f.get("details") ?? "").trim();
  if (rawDetails) {
    try { details = JSON.parse(rawDetails); } catch { throw new Error("Details must be valid JSON"); }
    if (typeof details !== "object" || Array.isArray(details) || details === null) throw new Error("Details must be a JSON object");
  }
  const s = (k: string) => String(f.get(k) ?? "");
  const d = (k: string) => (s(k) ? s(k) : null);
  if (d("event_date") && d("event_date_end") && s("event_date_end") < s("event_date")) throw new Error("The event end date must be on or after the event date.");
  return {
    category: s("category"), title: s("title"), claim: s("claim"), original_wording: s("original_wording"), details,
    event_date: d("event_date"), event_date_end: d("event_date_end"), date_precision: s("date_precision") || "unknown",
    status: s("status") || "current", confidence: s("confidence") || "user_stated", sensitivity: s("sensitivity") || "normal",
    review_state: s("review_state") || "approved",
  };
}

function message(e: unknown): FormState {
  if (e instanceof DuplicateError) return { error: "This claim already exists.", duplicateOf: e.existingId };
  if (e instanceof ZodError) {
    return { error: e.issues.map((i) => {
      const field = FIELD_LABELS[String(i.path[0])] ?? String(i.path[0] ?? "Input");
      if (i.code === "too_small") return `${field} is required.`;
      if (i.code === "too_big") return `${field} is too long.`;
      return `${field}: ${i.message}`;
    }).join(" ") };
  }
  // Database errors (they carry a SQLSTATE code) are not echoed back verbatim.
  if (e && typeof e === "object" && "code" in e) return { error: "The change could not be saved." };
  return { error: e instanceof Error ? e.message : "Something went wrong" };
}

export async function saveUnit(_: FormState, f: FormData): Promise<FormState> {
  const owner = await requireOwner();
  const id = String(f.get("id") ?? "");
  const entityIds = f.getAll("entities").map(String).filter((x) => /^[0-9a-f-]{36}$/i.test(x));
  let target = id;
  try {
    if (id) await updateUnit(owner, id, unitFromForm(f), entityIds);
    else target = await createUnit(owner, unitFromForm(f), entityIds);
    const supersedes = String(f.get("supersedes") ?? "");
    if (supersedes && /^[0-9a-f-]{36}$/i.test(supersedes)) await supersede(owner, supersedes, target);
  } catch (e) {
    return { ...message(e), values: snapshot(f), attempt: Date.now() };
  }
  revalidatePath("/", "layout");
  redirect(`/knowledge/${target}`);
}

export async function removeUnit(f: FormData) {
  const owner = await requireOwner();
  await deleteUnit(owner, String(f.get("id")), f.get("erase") === "1");
  revalidatePath("/", "layout");
  redirect("/");
}

export async function review(f: FormData) {
  const owner = await requireOwner();
  const state = String(f.get("state"));
  if (state !== "approved" && state !== "rejected" && state !== "inbox") throw new Error("bad state");
  await setReviewState(owner, String(f.get("id")), state);
  revalidatePath("/", "layout");
}

export async function resolve(f: FormData) {
  const owner = await requireOwner();
  const action = String(f.get("action"));
  if (!["supersede", "reject", "keep_both"].includes(action)) throw new Error("bad action");
  await resolveConflict(owner, String(f.get("keep")), String(f.get("other")), action as "supersede" | "reject" | "keep_both");
  revalidatePath("/", "layout");
}

export async function saveEntity(_: FormState, f: FormData): Promise<FormState> {
  const owner = await requireOwner();
  const id = String(f.get("id") ?? "") || undefined;
  let details: Record<string, unknown> = {};
  const status = String(f.get("project_status") ?? "");
  if (status) details = { status };
  const raw = {
    kind: String(f.get("kind")), name: String(f.get("name")),
    aliases: String(f.get("aliases") ?? "").split(",").map((s) => s.trim()).filter(Boolean),
    summary: String(f.get("summary") ?? ""), details,
  };
  let target = id;
  try {
    target = await upsertEntity(owner, raw, id);
  } catch (e) {
    return { ...message(e), values: snapshot(f), attempt: Date.now() };
  }
  revalidatePath("/", "layout");
  redirect(`/entities/${target}`);
}

export async function removeEntity(f: FormData) {
  const owner = await requireOwner();
  await deleteEntity(owner, String(f.get("id")));
  revalidatePath("/", "layout");
  redirect("/people");
}

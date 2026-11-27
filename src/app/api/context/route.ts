import { z } from "zod";
import { apiOwner } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { buildContext } from "@/lib/knowledge/context";
import { CATEGORIES } from "@/lib/knowledge/types";

const Body = z
  .object({
    preset: z.enum(["everything", "project", "academic", "applications", "professional", "preferences", "recent", "custom", "task"]),
    categories: z.array(z.enum(CATEGORIES)).max(CATEGORIES.length).optional(),
    entityId: z.string().uuid().nullish(),
    task: z.string().trim().max(500).optional(),
    maxChars: z.coerce.number().int().min(500).max(200000),
    includeHistorical: z.boolean(),
    maxSensitivity: z.enum(["normal", "personal", "sensitive", "restricted"]),
    includeSources: z.boolean(),
    format: z.enum(["markdown", "json", "text"]),
  })
  .superRefine((v, ctx) => {
    if (v.preset === "project" && !v.entityId) ctx.addIssue({ code: "custom", path: ["entityId"], message: "Choose a project." });
    if (v.preset === "custom" && !v.categories?.length) ctx.addIssue({ code: "custom", path: ["categories"], message: "Choose at least one category." });
    if (v.preset === "task" && !v.task?.trim()) ctx.addIssue({ code: "custom", path: ["task"], message: "Describe the task or question." });
  });

const headers = { "cache-control": "no-store" };

export async function POST(req: Request) {
  const o = await apiOwner();
  if (o instanceof Response) return o;
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return Response.json({ error: "Request body must be JSON." }, { status: 400, headers });
  }
  const parsed = Body.safeParse(raw);
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues.map((i) => i.message).join(" ") || "Invalid input." }, { status: 400, headers });
  }
  try {
    const out = await withUser(o.id, (c) => buildContext(c, parsed.data));
    return Response.json(
      { text: out.text, included: out.included, total_candidates: out.total_candidates, omitted_for_length: out.omitted_for_length },
      { headers },
    );
  } catch {
    return Response.json({ error: "Could not build the context package." }, { status: 500, headers });
  }
}

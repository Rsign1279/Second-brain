import { apiOwner } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { exportBundle, toCsv, toImportable, toMarkdown } from "@/lib/knowledge/bundle";

const TYPES = {
  json: { ext: "json", type: "application/json; charset=utf-8" },
  markdown: { ext: "md", type: "text/markdown; charset=utf-8" },
  csv: { ext: "csv", type: "text/csv; charset=utf-8" },
} as const;

export async function GET(req: Request) {
  const o = await apiOwner();
  if (o instanceof Response) return o;
  const format = new URL(req.url).searchParams.get("format") ?? "json";
  if (!(format in TYPES)) {
    return Response.json({ error: "format must be json, markdown or csv" }, { status: 400, headers: { "cache-control": "no-store" } });
  }
  const f = TYPES[format as keyof typeof TYPES];
  const exported = await withUser(o.id, (c) => exportBundle(c));
  // JSON is directly restorable (supersedes rebuilt) and still carries revisions/runs.
  const body = format === "json" ? JSON.stringify({ ...exported, ...toImportable(exported) }, null, 2)
    : format === "markdown" ? toMarkdown(exported) : toCsv(exported);
  const day = new Date().toISOString().slice(0, 10);
  return new Response(body, {
    headers: {
      "content-type": f.type,
      "content-disposition": `attachment; filename="second-brain-${day}.${f.ext}"`,
      "cache-control": "no-store",
    },
  });
}

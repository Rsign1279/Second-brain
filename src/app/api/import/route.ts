import { ZodError } from "zod";
import { apiOwner } from "@/lib/auth";
import { withUser } from "@/lib/db";
import { importBundle } from "@/lib/knowledge/bundle";

const MAX_BYTES = 20 * 1024 * 1024;
const H = { "cache-control": "no-store" };
const tooLarge = () => Response.json({ error: "Import is too large (limit 20 MB)" }, { status: 413, headers: H });

export async function POST(req: Request) {
  const o = await apiOwner();
  if (o instanceof Response) return o;
  if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    return Response.json({ error: "Content-Type must be application/json" }, { status: 415, headers: H });
  }
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > MAX_BYTES) return tooLarge();

  // Read the stream with a running cap so a missing/lying content-length cannot bypass the limit.
  const chunks: Uint8Array[] = [];
  let total = 0;
  const reader = req.body?.getReader();
  if (reader) {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > MAX_BYTES) { await reader.cancel(); return tooLarge(); }
      chunks.push(value);
    }
  }
  let json: unknown;
  try {
    json = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    return Response.json({ error: "Body is not valid JSON" }, { status: 400, headers: H });
  }
  const similarToInbox = new URL(req.url).searchParams.get("mode") === "review";
  try {
    const report = await withUser(o.id, (c) => importBundle(c, json, { similarToInbox }));
    return Response.json(report, { headers: H });
  } catch (e) {
    if (e instanceof ZodError) {
      return Response.json(
        { error: "Invalid bundle", issues: e.issues.slice(0, 50).map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`) },
        { status: 400, headers: H });
    }
    console.error("import failed", e);
    return Response.json({ error: "Import failed; nothing was changed" }, { status: 500, headers: H });
  }
}

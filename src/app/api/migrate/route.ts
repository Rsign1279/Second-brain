import { createHash, timingSafeEqual } from "node:crypto";
import { ZodError } from "zod";
import { withUser } from "@/lib/db";
import { exportBundle, importBundle } from "@/lib/knowledge/bundle";

/**
 * Temporary machine endpoint for the one-time knowledge migration.
 * Exists only while MIGRATION_SECRET (≥32 chars) and OWNER_USER_ID are set.
 * Runs as the owner under row-level security — never with a privileged role.
 * Remove MIGRATION_SECRET from the deployment once the migration is finished.
 */
function authorized(req: Request): string | null {
  const secret = process.env.MIGRATION_SECRET;
  const owner = process.env.OWNER_USER_ID;
  if (!secret || secret.length < 32 || !owner) return null;
  const got = req.headers.get("x-migration-secret") ?? "";
  const a = createHash("sha256").update(got).digest();
  const b = createHash("sha256").update(secret).digest();
  return timingSafeEqual(a, b) ? owner : null;
}

const notFound = () => Response.json({ error: "not found" }, { status: 404, headers: { "cache-control": "no-store" } });

export async function POST(req: Request) {
  const owner = authorized(req);
  if (!owner) return notFound();
  if (Number(req.headers.get("content-length") ?? 0) > 20 * 1024 * 1024) return Response.json({ error: "too large" }, { status: 413 });
  const text = await req.text();
  if (text.length > 20 * 1024 * 1024) return Response.json({ error: "too large" }, { status: 413 });
  let body: unknown;
  try { body = JSON.parse(text); } catch { return Response.json({ error: "invalid JSON" }, { status: 400 }); }
  const mode = new URL(req.url).searchParams.get("mode");
  try {
    const report = await withUser(owner, (c) => importBundle(c, body, { similarToInbox: mode === "review" }));
    return Response.json(report, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    if (e instanceof ZodError) return Response.json({ error: "invalid bundle", issues: e.issues.slice(0, 20) }, { status: 400 });
    return Response.json({ error: "import failed" }, { status: 500 });
  }
}

/** Read-back for verification after import. */
export async function GET(req: Request) {
  const owner = authorized(req);
  if (!owner) return notFound();
  const data = await withUser(owner, (c) => exportBundle(c));
  return Response.json(data, { headers: { "cache-control": "no-store" } });
}

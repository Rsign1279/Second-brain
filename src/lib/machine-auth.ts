import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";

/** Constant-time check of the temporary machine secret used for setup and migration. */
export function secretOk(req: Request): boolean {
  const secret = process.env.MIGRATION_SECRET;
  if (!secret || secret.length < 32) return false;
  const got = req.headers.get("x-migration-secret") ?? "";
  const a = createHash("sha256").update(got).digest();
  const b = createHash("sha256").update(secret).digest();
  return timingSafeEqual(a, b);
}

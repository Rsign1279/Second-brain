import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import pg from "pg";
import { importBundle } from "../../src/lib/knowledge/bundle";
import { claimHash } from "../../src/lib/knowledge/normalize";
import { hashPassword } from "../../src/lib/password";
import { E2E_PASSWORD } from "./helpers";

const OWNER = "11111111-1111-4111-8111-111111111111";
const CONFLICT_CLAIM = "Won first place at a 2025 regional hackathon with Orion Tracker.";

export default async function setup() {
  execFileSync("node", ["scripts/db-reset.mjs", "sb_e2e"], { stdio: "inherit" });
  const url = process.env.E2E_DATABASE_URL ?? "postgresql://postgres@localhost:54329/sb_e2e";
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  await c.query(`insert into app_owner (owner_id, password_hash) values ($1, $2)`, [OWNER, await hashPassword(E2E_PASSWORD)]);
  await c.query("begin");
  await c.query("set local role authenticated");
  await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: OWNER })]);
  await importBundle(c, JSON.parse(readFileSync("tests/fixtures/sample-bundle.json", "utf8")));
  // A seeded conflict for the review-inbox journey.
  const old = await c.query(`select id from knowledge_units where title='Hackathon prize'`);
  const neu = await c.query(
    `insert into knowledge_units (category,title,claim,review_state,claim_hash,event_date)
     values ('achievement','Hackathon first place',$1,'conflict',$2,'2025-10-12') returning id`,
    [CONFLICT_CLAIM, claimHash(CONFLICT_CLAIM)]);
  await c.query(`insert into migration_ledger (candidate_key, disposition, unit_id, candidate, reasoning)
     values ('e2e:conflict','CONFLICT',$1,$2,'Placement differs from existing record')`,
    [neu.rows[0].id, { conflicts_with: old.rows[0].id, title: "Hackathon first place" }]);
  await c.query("commit");
  await c.end();
}

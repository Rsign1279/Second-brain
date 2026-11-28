import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { admin, asUser, OTHER, OWNER, seedOwner } from "../helpers";
import { importBundle } from "@/lib/knowledge/bundle";

const fixture = JSON.parse(readFileSync("tests/fixtures/sample-bundle.json", "utf8"));

beforeAll(async () => {
  await seedOwner();
  await asUser(OWNER, (c) => importBundle(c, fixture), true);
});

describe("row-level security coverage", () => {
  it("every table in public has RLS enabled", async () => {
    const a = await admin();
    const { rows } = await a.query(
      `select c.relname, c.relrowsecurity from pg_class c join pg_namespace n on n.oid=c.relnamespace
       where n.nspname='public' and c.relkind in ('r','p')`);
    await a.end();
    expect(rows.length).toBeGreaterThan(5);
    const missing = rows.filter((r) => !r.relrowsecurity).map((r) => r.relname);
    expect(missing).toEqual([]);
  });

  it("every table except app_owner has at least one policy", async () => {
    const a = await admin();
    const { rows } = await a.query(
      `select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
       where n.nspname='public' and c.relkind='r' and c.relname not in ('app_owner','login_attempts','schema_migrations','app_secrets')
         and not exists (select 1 from pg_policies p where p.schemaname='public' and p.tablename=c.relname)`);
    await a.end();
    expect(rows.map((r) => r.relname)).toEqual([]);
  });

  it("anon role has no privileges on any public table", async () => {
    const a = await admin();
    const { rows } = await a.query(
      `select table_name, privilege_type from information_schema.role_table_grants where grantee='anon' and table_schema='public'`);
    await a.end();
    expect(rows).toEqual([]);
  });
});

const TABLES = ["entities", "sources", "knowledge_units", "unit_entities", "source_refs", "knowledge_revisions", "migration_runs", "migration_ledger", "app_owner", "login_attempts", "schema_migrations", "app_secrets"];

describe("access boundaries", () => {
  it("owner can read their knowledge", async () => {
    const n = await asUser(OWNER, async (c) => (await c.query("select count(*)::int n from knowledge_units")).rows[0].n);
    expect(n).toBeGreaterThanOrEqual(6);
  });

  for (const t of TABLES) {
    it(`anonymous visitors cannot read ${t}`, async () => {
      await expect(asUser(null, (c) => c.query(`select * from ${t} limit 1`))).rejects.toThrow(/permission denied/);
    });
    it(`a second authenticated account reads 0 rows from ${t}`, async () => {
      const res = await asUser(OTHER, async (c) => {
        try { return (await c.query(`select count(*)::int n from ${t}`)).rows[0].n; } catch (e) { return String(e); }
      });
      expect(res === 0 || /permission denied/.test(String(res))).toBe(true);
    });
  }

  it("a second account cannot insert knowledge, even with its own owner_id", async () => {
    await expect(asUser(OTHER, (c) => c.query(
      `insert into knowledge_units (category,title,claim,claim_hash) values ('other','x','intruder','h-intruder')`))).rejects.toThrow(/row-level security/);
  });

  it("a second account cannot forge the owner's id", async () => {
    await expect(asUser(OTHER, (c) => c.query(
      `insert into knowledge_units (owner_id,category,title,claim,claim_hash) values ($1,'other','x','forged','h-forged')`, [OWNER]))).rejects.toThrow(/row-level security/);
  });

  it("a second account's update/delete touch 0 rows", async () => {
    const r = await asUser(OTHER, async (c) => {
      const u = await c.query(`update knowledge_units set claim='pwned'`);
      const d = await c.query(`delete from entities`);
      return [u.rowCount, d.rowCount];
    });
    expect(r).toEqual([0, 0]);
  });

  it("owner cannot write revisions directly (append-only via trigger)", async () => {
    await expect(asUser(OWNER, (c) => c.query(
      `insert into knowledge_revisions (owner_id, unit_id, op) values ($1, gen_random_uuid(), 'insert')`, [OWNER]))).rejects.toThrow();
  });

  it("API roles cannot read the password hash or login attempts", async () => {
    await expect(asUser(OWNER, (c) => c.query(`select password_hash from app_owner`))).rejects.toThrow(/permission denied/);
    await expect(asUser(OWNER, (c) => c.query(`select * from login_attempts`))).rejects.toThrow(/permission denied/);
  });

  it("owner cannot read or change app_owner", async () => {
    await expect(asUser(OWNER, (c) => c.query(`select * from app_owner`))).rejects.toThrow(/permission denied/);
    await expect(asUser(OWNER, (c) => c.query(`update app_owner set owner_id=$1`, [OTHER]))).rejects.toThrow(/permission denied/);
  });

  it("a signed-in user who is not the configured owner sees nothing even for their own rows", async () => {
    // Simulates an account that somehow got created: data written by the migration
    // role with OTHER as owner is still invisible because OTHER is not in app_owner.
    const a = await admin();
    await a.query(`insert into entities (owner_id, kind, name) values ($1,'other','planted')`, [OTHER]);
    await a.end();
    const n = await asUser(OTHER, async (c) => (await c.query(`select count(*)::int n from entities`)).rows[0].n);
    expect(n).toBe(0);
  });
});

describe("secret handling", () => {
  it("credentials in imported claims are redacted before storage", async () => {
    const claim = await asUser(OWNER, async (c) => (await c.query(`select claim from knowledge_units where title='Secret test'`)).rows[0].claim);
    expect(claim).not.toContain("sk-ant-");
    expect(claim).toContain("[REDACTED]");
  });
});

describe("red-team regressions", () => {
  it("a pg_temp shadow app_owner table cannot spoof ownership", async () => {
    const res = await asUser(OTHER, async (c) => {
      try {
        await c.query(`create temp table app_owner (owner_id uuid)`);
        await c.query(`insert into app_owner values ($1)`, [OTHER]);
      } catch { /* no TEMP privilege is also a pass */ }
      const owner = (await c.query(`select public.is_owner() as o`)).rows[0].o;
      let inserted = false;
      try {
        await c.query(`insert into knowledge_units (category,title,claim,claim_hash) values ('other','x','spoof','h-spoof')`);
        inserted = true;
      } catch { /* expected */ }
      return { owner, inserted };
    });
    expect(res).toEqual({ owner: false, inserted: false });
  });

  it("API roles cannot TRUNCATE (which bypasses RLS)", async () => {
    await expect(asUser(OTHER, (c) => c.query(`truncate knowledge_units cascade`))).rejects.toThrow(/permission denied/);
    await expect(asUser(OWNER, (c) => c.query(`truncate knowledge_units cascade`))).rejects.toThrow(/permission denied/);
  });

  it("deleting a unit keeps no claim text in history; owner can erase history", async () => {
    const a = await admin();
    const u = await a.query(`select id from knowledge_units where title='Concise answers'`);
    await a.end();
    const id = u.rows[0].id;
    const rows = await asUser(OWNER, async (c) => {
      await c.query(`delete from knowledge_units where id=$1`, [id]);
      const del = (await c.query(`select old_row from knowledge_revisions where unit_id=$1 and op='delete'`, [id])).rows[0].old_row;
      await c.query(`delete from knowledge_revisions where unit_id=$1`, [id]);
      const left = (await c.query(`select count(*)::int n from knowledge_revisions where unit_id=$1`, [id])).rows[0].n;
      return { del, left };
    });
    expect(rows.del).not.toHaveProperty("claim");
    expect(rows.left).toBe(0);
  });
});

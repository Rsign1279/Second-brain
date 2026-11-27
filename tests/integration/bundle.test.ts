import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import pg from "pg";
import { asUser, OWNER, seedOwner } from "../helpers";
import { exportBundle, importBundle, toCsv, toImportable, toMarkdown } from "@/lib/knowledge/bundle";
import { buildContext } from "@/lib/knowledge/context";

const fixture = JSON.parse(readFileSync("tests/fixtures/sample-bundle.json", "utf8"));

beforeAll(async () => {
  execFileSync("node", ["scripts/db-reset.mjs", "sb_test"]);
  await seedOwner();
});

describe("import", () => {
  it("first import adds everything and records supersession", async () => {
    const rep = await asUser(OWNER, (c) => importBundle(c, fixture), true);
    expect(rep.units.added).toBe(6);
    expect(rep.entities.created).toBe(3);
    expect(rep.sources.created).toBe(2);
    expect(rep.ledgerInserted).toBe(2);
    expect(rep.redactions).toBeGreaterThan(0);
    const rows = await asUser(OWNER, async (c) => (await c.query(
      `select a.status, a.superseded_by = b.id as ok from knowledge_units a, knowledge_units b
       where a.title='Orion uses SQLite' and b.title='Orion moved to Postgres'`)).rows[0]);
    expect(rows).toEqual({ status: "superseded", ok: true });
  });

  it("re-importing the same bundle is idempotent (no new rows anywhere)", async () => {
    const before = await counts();
    const rep = await asUser(OWNER, (c) => importBundle(c, { ...fixture, run: undefined }), true);
    expect(rep.units.added).toBe(0);
    expect(rep.units.linked).toBe(0);
    expect(rep.units.unchanged).toBe(6);
    expect(rep.refsAdded).toBe(0);
    expect(rep.ledgerInserted).toBe(0);
    expect(await counts()).toEqual(before);
  });

  it("a restated claim with different punctuation/case links instead of duplicating", async () => {
    const rep = await asUser(OWNER, (c) => importBundle(c, {
      format: "second-brain-bundle", version: 1,
      sources: [{ key: "s9", kind: "manual", external_id: "fixture-9" }],
      units: [{ key: "x", category: "preference", title: "Concise", claim: "prefers CONCISE, direct answers without filler", refs: [{ source: "s9" }] }],
    }), true);
    expect(rep.units).toMatchObject({ added: 0, linked: 1 });
    const refs = await asUser(OWNER, async (c) => (await c.query(
      `select count(*)::int n from source_refs r join knowledge_units u on u.id=r.unit_id where u.title='Concise answers'`)).rows[0].n);
    expect(refs).toBe(2);
  });

  it("entity aliases resolve to the canonical entity", async () => {
    const rep = await asUser(OWNER, (c) => importBundle(c, {
      format: "second-brain-bundle", version: 1,
      entities: [{ key: "k", kind: "project", name: "OT-1" }],
    }), true);
    expect(rep.entities).toEqual({ created: 0, matched: 1 });
  });

  it("similar-but-different claims go to the review inbox when requested", async () => {
    const rep = await asUser(OWNER, (c) => importBundle(c, {
      format: "second-brain-bundle", version: 1,
      units: [{ key: "y", category: "preference", title: "Short answers", claim: "Prefers concise, direct answers without any filler at all." }],
    }, { similarToInbox: true }), true);
    expect(rep.units.flaggedSimilar).toBe(1);
  });

  it("rejects malformed bundles", async () => {
    await expect(asUser(OWNER, (c) => importBundle(c, { format: "nope" }))).rejects.toThrow();
    await expect(asUser(OWNER, (c) => importBundle(c, { format: "second-brain-bundle", version: 1, units: [{ key: "z", category: "bogus", title: "t", claim: "c" }] }))).rejects.toThrow();
  });
});

describe("export and restore", () => {
  it("export → restore into a fresh database reproduces all knowledge and links", async () => {
    const exported = await asUser(OWNER, (c) => exportBundle(c));
    expect(exported.units.length).toBeGreaterThanOrEqual(7);
    const md = toMarkdown(exported);
    expect(md).toContain("Orion moved to Postgres");
    expect(toCsv(exported).split("\n")[0]).toContain("claim");

    execFileSync("node", ["scripts/db-reset.mjs", "sb_restore"]);
    const restoreUrl = "postgresql://postgres@localhost:54329/sb_restore";
    const a = new pg.Client({ connectionString: restoreUrl });
    await a.connect();
    await a.query(`insert into auth.users (id,email) values ($1,'owner@example.test')`, [OWNER]);
    await a.query(`insert into app_owner (owner_id) values ($1)`, [OWNER]);
    await a.end();

    const c = new pg.Client({ connectionString: restoreUrl });
    await c.connect();
    await c.query("begin");
    await c.query("set local role authenticated");
    await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: OWNER })]);
    // JSON round-trip proves the file format, not just in-memory objects.
    await importBundle(c, JSON.parse(JSON.stringify(toImportable(exported))));
    const re = await exportBundle(c);
    await c.query("commit");
    await c.end();

    const sig = (b: typeof exported) => b.units.map((u) => [u.title, u.claim, u.status, u.review_state, u.event_date, u.entities.length, u.refs.length, Boolean(u.superseded_by)].join("|")).sort();
    expect(sig(re)).toEqual(sig(exported));
    expect(re.entities.map((e) => e.name).sort()).toEqual(exported.entities.map((e) => e.name).sort());
    expect(re.ledger.length).toBe(exported.ledger.length);
  });
});

describe("AI context packages", () => {
  it("respects sensitivity, history and length limits", async () => {
    const out = await asUser(OWNER, (c) => buildContext(c, {
      preset: "everything", maxChars: 100000, includeHistorical: false, maxSensitivity: "normal", includeSources: true, format: "markdown",
    }));
    expect(out.text).toContain("Concise answers");
    expect(out.text).not.toContain("Example University for 2027"); // personal sensitivity excluded
    expect(out.text).not.toContain("stores its data in SQLite"); // superseded excluded
    const small = await asUser(OWNER, (c) => buildContext(c, {
      preset: "everything", maxChars: 800, includeHistorical: true, maxSensitivity: "restricted", includeSources: false, format: "text",
    }));
    expect(small.omitted_for_length).toBeGreaterThan(0);
    const json = await asUser(OWNER, (c) => buildContext(c, {
      preset: "task", task: "hackathon", maxChars: 20000, includeHistorical: false, maxSensitivity: "normal", includeSources: false, format: "json",
    }));
    const parsed = JSON.parse(json.text);
    expect(parsed.items.some((i: { title: string }) => i.title === "Hackathon prize")).toBe(true);
  });
});

async function counts() {
  return asUser(OWNER, async (c) => {
    const out: Record<string, number> = {};
    for (const t of ["entities", "sources", "knowledge_units", "unit_entities", "source_refs", "migration_ledger", "knowledge_revisions"]) {
      out[t] = (await c.query(`select count(*)::int n from ${t}`)).rows[0].n;
    }
    return out;
  });
}

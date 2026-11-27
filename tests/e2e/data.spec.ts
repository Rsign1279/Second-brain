import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test.describe.configure({ mode: "serial" });

test("export, duplicate import is idempotent, new import adds", async ({ page }) => {
  await signIn(page);
  const exp = await page.request.get("/api/export?format=json");
  expect(exp.status()).toBe(200);
  expect(exp.headers()["content-disposition"]).toMatch(/second-brain-\d{4}-\d{2}-\d{2}\.json/);
  const bundle = await exp.json();
  expect(bundle.units.length).toBeGreaterThanOrEqual(7);

  const again = await page.request.post("/api/import", { data: bundle });
  expect(again.status()).toBe(200);
  const rep = await again.json();
  expect(rep.units.added).toBe(0);

  const md = await page.request.get("/api/export?format=markdown");
  expect(await md.text()).toContain("# Second Brain export");
  const csv = await page.request.get("/api/export?format=csv");
  expect((await csv.text()).split("\n")[0]).toContain("claim");

  const fresh = await page.request.post("/api/import", { data: {
    format: "second-brain-bundle", version: 1,
    sources: [{ key: "s", kind: "manual", external_id: "e2e-import" }],
    units: [{ key: "n", category: "workflow", title: "Weekly review", claim: "Does a weekly review every Sunday evening.", refs: [{ source: "s" }] }],
  } });
  expect((await fresh.json()).units.added).toBe(1);
  await page.goto("/search?q=weekly%20review");
  await expect(page.getByRole("link", { name: /Weekly review/ })).toBeVisible();
});

test("resolve a conflict from the review inbox", async ({ page }) => {
  await signIn(page);
  await page.goto("/review");
  await expect(page.getByText("Hackathon first place").first()).toBeVisible();
  await page.getByRole("button", { name: "New replaces old" }).first().click();
  await expect(page.getByText("Hackathon first place")).toHaveCount(0);
  await page.goto("/search?q=hackathon");
  await page.getByRole("link", { name: /Hackathon prize/ }).click();
  await expect(page.getByText("superseded").first()).toBeVisible();
});

test("generate an AI context package", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await signIn(page);
  await page.goto("/context");
  await page.getByRole("button", { name: "Generate context package" }).click();
  const out = page.getByLabel("Generated context package");
  await expect(out).toHaveValue(/Context about me/);
  await expect(out).toHaveValue(/Concise answers/);
  const dl = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download .md" }).click();
  expect((await dl).suggestedFilename()).toMatch(/\.md$/);
});

test("encrypted backup download and restore", async ({ page }) => {
  await signIn(page);
  await page.goto("/settings");
  await page.getByLabel("Passphrase (min. 12 characters)").fill("a long backup passphrase");
  await page.getByLabel("Confirm passphrase").fill("a long backup passphrase");
  const dl = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download encrypted backup" }).click();
  const file = await (await dl).path();
  expect(readFileSync(file, "utf8")).toContain('"second-brain-encrypted-backup"');

  await page.getByLabel("Bundle (.json) or encrypted backup (.sbbackup)").setInputFiles({ name: "backup.sbbackup", mimeType: "application/octet-stream", buffer: readFileSync(file) });
  await page.getByLabel("Backup passphrase").fill("a long backup passphrase");
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await expect(page.getByText("Import report")).toBeVisible();
});

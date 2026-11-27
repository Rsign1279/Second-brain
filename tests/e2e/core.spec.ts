import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test.describe.configure({ mode: "serial" });

test("signed-out visitors are redirected and APIs refuse them", async ({ page, request }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/knowledge/new");
  await expect(page).toHaveURL(/\/login$/);
  for (const path of ["/api/export?format=json", "/api/export?format=markdown"]) {
    const r = await request.get(path);
    expect(r.status()).toBe(401);
  }
  const imp = await request.post("/api/import", { data: { format: "second-brain-bundle", version: 1 } });
  expect(imp.status()).toBe(401);
  const ctx = await request.post("/api/context", { data: { preset: "everything" } });
  expect(ctx.status()).toBe(401);
});

test("a forged session cookie is rejected", async ({ page, context }) => {
  await context.addCookies([{ name: "sb_test_session", value: "eyJpZCI6IjExMTExMTExLTExMTEtNDExMS04MTExLTExMTExMTExMTExMSIsImVtYWlsIjoib3duZXJAZXhhbXBsZS50ZXN0IiwiZXhwIjo5OTk5OTk5OTk5fQ.forged", url: "http://localhost:3200" }]);
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
});

test("wrong password is refused", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("owner@example.test");
  await page.getByLabel("Password", { exact: true }).fill("wrong-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Invalid email or password")).toBeVisible();
});

test("owner journey: overview, create, duplicate guard, edit, search, project, evidence, sign out", async ({ page }) => {
  await signIn(page);
  await expect(page.getByText("Knowledge units").first()).toBeVisible();

  await page.goto("/knowledge/new?category=goal");
  await page.getByLabel("Title").fill("Learn Rust");
  await page.getByLabel(/^Claim/).fill("Wants to learn Rust systems programming in 2027.");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { name: "Learn Rust" })).toBeVisible();
  const unitUrl = page.url();

  // duplicate guard: same claim, different case/punctuation
  await page.goto("/knowledge/new?category=goal");
  await page.getByLabel("Title").fill("Learn Rust again");
  await page.getByLabel(/^Claim/).fill("wants to learn RUST systems programming in 2027");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("This claim already exists.")).toBeVisible();

  await page.goto(unitUrl + "/edit");
  await page.getByLabel("Title").fill("Learn Rust properly");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { name: "Learn Rust properly" })).toBeVisible();
  await expect(page.getByText(/Changed .*title/)).toBeVisible();

  await page.goto("/search?q=Rust");
  await expect(page.getByRole("link", { name: /Learn Rust properly/ })).toBeVisible();
  // alias-aware search: "OT-1" is an alias of Orion Tracker
  await page.goto("/search?q=OT-1");
  await expect(page.getByRole("link", { name: /Orion Tracker/ }).first()).toBeVisible();
  // exact phrase
  await page.goto('/search?q=%22second%20place%22');
  await expect(page.getByRole("link", { name: /Hackathon prize/ })).toBeVisible();

  await page.goto("/projects");
  await page.getByRole("link", { name: /Orion Tracker/ }).click();
  await expect(page.getByRole("heading", { name: "Orion Tracker" })).toBeVisible();
  await page.getByRole("link", { name: /Orion moved to Postgres/ }).first().click();
  await expect(page.getByText("Supporting evidence (1)")).toBeVisible();
  await expect(page.getByText("Fixture source two")).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
});

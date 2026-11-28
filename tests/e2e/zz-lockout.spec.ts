import { expect, test } from "@playwright/test";
import pg from "pg";

test.afterAll(async () => {
  // Clear the lockout so later projects (e.g. mobile) can sign in again.
  const c = new pg.Client({ connectionString: process.env.E2E_DATABASE_URL ?? "postgresql://postgres@localhost:54329/sb_e2e" });
  await c.connect();
  await c.query("delete from login_attempts");
  await c.end();
});

// Runs last (file order): it intentionally triggers the login rate limit.
test("setup endpoint is invisible without the secret", async ({ request }) => {
  expect((await request.post("/api/setup", { data: { password: "x".repeat(20) } })).status()).toBe(404);
});

test("repeated wrong passwords lock the login", async ({ page }) => {
  await page.goto("/login");
  for (let i = 0; i < 8; i++) {
    await page.getByLabel("Password", { exact: true }).fill(`wrong-${i}`);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
  }
  await page.getByLabel("Password", { exact: true }).fill("correct horse battery staple");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Too many attempts")).toBeVisible();
});

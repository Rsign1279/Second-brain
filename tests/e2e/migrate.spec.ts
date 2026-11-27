import { expect, test } from "@playwright/test";

test("migration endpoint is invisible without the secret", async ({ request }) => {
  expect((await request.get("/api/migrate")).status()).toBe(404);
  expect((await request.post("/api/migrate", { data: {}, headers: { "x-migration-secret": "guess" } })).status()).toBe(404);
});

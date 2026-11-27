import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

const PAGES = ["/", "/search?q=orion", "/projects", "/personal", "/academics", "/professional", "/people", "/decisions", "/graph", "/timeline", "/context", "/migration", "/review", "/settings"];

test("no horizontal overflow on a phone and navigation drawer works", async ({ page }) => {
  await signIn(page);
  for (const p of PAGES) {
    await page.goto(p);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `horizontal overflow on ${p}`).toBeLessThanOrEqual(1);
  }
  await page.goto("/");
  await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("link", { name: "Timeline" }).click();
  await expect(page).toHaveURL(/\/timeline$/);
});

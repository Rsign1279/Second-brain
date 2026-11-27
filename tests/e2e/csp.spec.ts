import { expect, test } from "@playwright/test";
import { signIn } from "./helpers";

test("pages run under a nonce CSP with no violations or console errors", async ({ page }) => {
  const problems: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") problems.push(m.text()); });
  page.on("pageerror", (e) => problems.push(String(e)));
  await signIn(page);
  for (const p of ["/", "/graph", "/timeline", "/context", "/settings", "/search?q=orion"]) {
    const res = await page.goto(p);
    const policy = res?.headers()["content-security-policy"] ?? "";
    expect(policy).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'/);
    expect(policy).toContain("frame-ancestors 'none'");
  }
  // client interactivity still works (hydrated): theme toggle cycles
  const toggle = page.getByRole("button", { name: /Theme:/ });
  const before = await toggle.textContent();
  await toggle.click();
  await expect(toggle).not.toHaveText(before ?? "");
  expect(problems).toEqual([]);
});

import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "@/lib/password";

describe("password hashing", () => {
  it("verifies the right password and rejects others", async () => {
    const h = await hashPassword("a long owner passphrase");
    expect(h).toMatch(/^scrypt\$32768\$8\$1\$/);
    expect(await verifyPassword("a long owner passphrase", h)).toBe(true);
    expect(await verifyPassword("a long owner passphrasE", h)).toBe(false);
    expect(await verifyPassword("anything", null)).toBe(false);
  });
  it("uses a fresh salt each time", async () => {
    expect(await hashPassword("same")).not.toBe(await hashPassword("same"));
  });
});

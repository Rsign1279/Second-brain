import { describe, expect, it } from "vitest";
import { claimHash, jaccard, normalizeText, redactSecrets, sameNumericFacts } from "@/lib/knowledge/normalize";

describe("normalization", () => {
  it("ignores case, punctuation, accents and filler words", () => {
    expect(normalizeText("The Café is REALLY great!")).toBe("cafe is great");
    expect(claimHash("Prefers concise answers.")).toBe(claimHash("prefers   CONCISE answers"));
  });
  it("treats sentence-final periods after numbers as punctuation", () => {
    expect(claimHash("Wants to learn Rust in 2027.")).toBe(claimHash("wants to learn RUST in 2027"));
    expect(claimHash("Version 2.5 shipped.")).toBe(claimHash("version 2.5 shipped"));
    expect(claimHash("Version 2.5")).not.toBe(claimHash("Version 25"));
  });
  it("keeps numbers distinct", () => {
    expect(claimHash("Accuracy was 91.2%")).not.toBe(claimHash("Accuracy was 92.1%"));
    expect(sameNumericFacts("scored 91.2% on WESAD", "WESAD score 91.2%")).toBe(true);
    expect(sameNumericFacts("scored 91.2%", "scored 85%")).toBe(false);
  });
  it("jaccard similarity is symmetric and bounded", () => {
    const a = "built a kiosk with live inference", b = "kiosk with live AI inference built";
    expect(jaccard(a, b)).toBeCloseTo(jaccard(b, a));
    expect(jaccard(a, b)).toBeGreaterThan(0.6);
    expect(jaccard(a, "completely unrelated sentence")).toBeLessThan(0.2);
  });
});

describe("secret redaction", () => {
  it.each([
    ["sk-" + "ant-api03-abcdefghijklmnopqrstuvwxyz"],
    ["gh" + "p_abcdefghijklmnopqrstuvwxyz0123456789"],
    ["AK" + "IAABCDEFGHIJKLMNOP"],
    ["password: hunter2hunter2"],
    ["postgresql://postgres:supersecret@db.example.co:5432/postgres"],
    ["ey" + "JhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijklmnopqrstu"],
  ])("redacts %s", (s) => {
    const r = redactSecrets(`value ${s} end`);
    expect(r.redactions).toBeGreaterThan(0);
    expect(r.text).not.toContain(s);
  });
  it("leaves ordinary text alone", () => {
    expect(redactSecrets("I prefer TypeScript and Postgres").redactions).toBe(0);
  });
});

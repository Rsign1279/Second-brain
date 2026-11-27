import { createHash } from "node:crypto";

/**
 * Canonical normalization used for exact/normalized duplicate detection.
 * Lowercases, strips accents, collapses punctuation and whitespace, and
 * removes a small set of filler words that do not change meaning.
 */
const FILLER = new Set(["the", "a", "an", "really", "very", "just", "basically", "actually"]);

export function normalizeText(input: string): string {
  return input
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9%$.\s-]/g, " ")
    .replace(/\.(?!\d)|(?<!\d)\./g, " ") // keep only decimal points
    .split(/\s+/)
    .filter((w) => w && !FILLER.has(w))
    .join(" ")
    .trim();
}

export function claimHash(claim: string): string {
  return createHash("sha256").update(normalizeText(claim)).digest("hex");
}

/** Token-set Jaccard similarity on normalized words (deterministic candidate discovery). */
export function jaccard(a: string, b: string): number {
  const A = new Set(normalizeText(a).split(" ").filter(Boolean));
  const B = new Set(normalizeText(b).split(" ").filter(Boolean));
  if (A.size === 0 && B.size === 0) return 1;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / (A.size + B.size - inter);
}

/** Numbers and dates appearing in a claim; differing sets signal a possible conflict, not a duplicate. */
export function numericFacts(s: string): string[] {
  return (s.match(/\d+(?:[.,]\d+)?%?/g) ?? []).map((n) => n.replace(",", ".")).sort();
}

export function sameNumericFacts(a: string, b: string): boolean {
  const x = numericFacts(a);
  const y = numericFacts(b);
  return x.length === y.length && x.every((v, i) => v === y[i]);
}

/** Redacts obvious credentials before anything is stored or exported. */
const SECRET_PATTERNS: RegExp[] = [
  /\b(sk|pk|rk)-[A-Za-z0-9_-]{16,}\b/g,
  /\bsk-ant-[A-Za-z0-9_-]{10,}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
  /\bsb[ps]_[A-Za-z0-9]{20,}\b/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{16,}\b/g,
  /\bAIza[0-9A-Za-z_-]{30,}\b/g,
  /\bnpm_[A-Za-z0-9]{30,}\b/g,
  /\bvercel_[A-Za-z0-9]{20,}\b/g,
  /\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{16,}/g,
  /\bssh-(?:rsa|ed25519|dss) AAAA[0-9A-Za-z+/=]{40,}/g,
  /\b(password|passwd|passphrase|pwd|secret|api[_-]?key|access[_-]?key|token|recovery[_ ]codes?)\s*(?:[:=]|\bis\b)\s*(?:"[^"]{4,}"|'[^']{4,}'|\S{4,})/gi,
  /\b[a-z][a-z0-9+.-]{1,20}:\/\/[^\s:@/]+:[^\s@/]+@\S+/gi,
];

/** Applies redactSecrets to every string inside a JSON-like value. */
export function redactDeep<T>(value: T): { value: T; redactions: number } {
  let count = 0;
  const walk = (v: unknown): unknown => {
    if (typeof v === "string") { const r = redactSecrets(v); count += r.redactions; return r.text; }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  return { value: walk(value) as T, redactions: count };
}

export function redactSecrets(s: string): { text: string; redactions: number } {
  let count = 0;
  let out = s;
  for (const re of SECRET_PATTERNS) {
    out = out.replace(re, () => {
      count++;
      return "[REDACTED]";
    });
  }
  return { text: out, redactions: count };
}

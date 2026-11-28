# Changelog

## 0.1.0 — 2026-11-27
- Initial application: Next.js 16 + Supabase Postgres, owner-only RLS on every table, revision history trigger.
- Knowledge pages, search (full-text, exact phrase, alias-aware, fuzzy, filters), projects workspace, entities.
- Import/export bundles (JSON, Markdown, CSV), idempotent imports, secret redaction, AI context builder.
- Tests: unit, integration (RLS, idempotence, export→restore), Playwright end-to-end; CI with secret scanning.

## 0.2.0 — 2026-11-28
- Removed Supabase: built-in single-owner password auth (scrypt, signed sessions, rate limiting) and provider-neutral
  PostgreSQL (`db/migrations`, `/api/setup`). Verified TLS by default.
- Security hardening from red-team review; QA fixes; held-for-owner review items; open questions in AI context.

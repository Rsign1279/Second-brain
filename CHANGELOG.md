# Changelog

## 0.1.0 — 2026-11-27
- Initial application: Next.js 16 + Supabase Postgres, owner-only RLS on every table, revision history trigger.
- Knowledge pages, search (full-text, exact phrase, alias-aware, fuzzy, filters), projects workspace, entities.
- Import/export bundles (JSON, Markdown, CSV), idempotent imports, secret redaction, AI context builder.
- Tests: unit, integration (RLS, idempotence, export→restore), Playwright end-to-end; CI with secret scanning.

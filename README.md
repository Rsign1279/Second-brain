# Second Brain

A private, single-owner knowledge base: one canonical record per fact, with evidence, history,
relationships, search, and portable context for any AI assistant (Claude, ChatGPT, Codex, local models).
It runs as a responsive web app (desktop, tablet, phone) on Vercel with a Supabase Postgres database,
and keeps working with **no AI provider at all**.

> This repository contains **code only**. Personal knowledge lives in your database and in your own
> exports/backups — never in git. `scripts/scan-secrets.mjs` (pre-commit + CI) blocks data files and credentials.

## What's inside

| Area | Where |
| --- | --- |
| Pages | `src/app/(app)/*` — Overview, Search, Projects, Personal, Academics, Experience, People, Decisions, Graph, Timeline, AI Context Center, Migration Center, Review inbox, Settings |
| Auth | `src/lib/auth.ts`, `src/proxy.ts`, `src/app/login`, `src/app/auth/*` — Supabase Auth, owner email only, no sign-up |
| Data access | `src/lib/db.ts` (`withUser`: every query runs as role `authenticated` with your JWT claims, so Postgres RLS decides access) |
| Knowledge logic | `src/lib/knowledge/*` — normalization & dedup hashing, import/export bundles, AI context builder, queries |
| Schema | `supabase/migrations/*.sql` |
| Tests | `tests/unit`, `tests/integration` (RLS, idempotent import, restore), `tests/e2e` (Playwright) |

## Knowledge model (6 core tables)

- **entities** — people, organizations, institutions, projects, tools, places; `aliases` hold former names so a
  renamed project stays one record.
- **knowledge_units** — one atomic claim each: category, claim, original wording, event date vs recorded date,
  `status` (current / historical / superseded + `superseded_by`), evidence type (`confidence`: stated, confirmed,
  primary evidence, observed result, third-party, assistant suggestion, inferred, unverified), `sensitivity`, and
  `review_state` (inbox / approved / rejected / conflict). `claim_hash` (normalized SHA-256) is unique per owner, so
  the same fact cannot be stored twice.
- **unit_entities** — links knowledge to entities (the knowledge graph is derived only from these links).
- **sources** + **source_refs** — where each claim came from; many references per claim instead of copies.
- **knowledge_revisions** — append-only history written by a trigger on every insert/update/delete.
- **migration_runs** + **migration_ledger** — every import decision with its reasoning and reviewer verdicts.

### Migration dispositions

| Disposition | Meaning |
| --- | --- |
| `ADD` | New canonical knowledge. An *update* is an ADD that supersedes an older unit (history kept). |
| `LINK` | Already known; the new source was attached as evidence instead of creating a duplicate. |
| `CONFLICT` | Contradicts an existing unit; both kept and flagged in the Review inbox for your decision. |
| `EXCLUDE` | Not worth keeping (filler, secrets, temporary requests, unnecessary third-party detail). |
| `UNRESOLVED` | Not enough evidence; kept out of live knowledge. |

## Local development

Requirements: Node 22, PostgreSQL 16.

```bash
npm ci
```

```bash
node scripts/db-reset.mjs sb_dev   # needs LOCAL_PG_URL or a Postgres on localhost:54329
```

Run with test authentication (local only; refused on Vercel and unless `ALLOW_TEST_AUTH=1`):

```bash
DATABASE_URL=postgresql://postgres@localhost:54329/sb_dev AUTH_MODE=test ALLOW_TEST_AUTH=1 \
TEST_AUTH_SECRET=change-me-local-secret TEST_OWNER_ID=11111111-1111-4111-8111-111111111111 \
TEST_OWNER_EMAIL=owner@example.test TEST_OWNER_PASSWORD=local-password \
NEXT_PUBLIC_SUPABASE_URL=http://localhost NEXT_PUBLIC_SUPABASE_ANON_KEY=x npx next dev
```

(insert the test owner into `auth.users` and `app_owner` first — see `tests/e2e/global-setup.ts`).

```bash
npm test          # unit + integration (creates databases sb_test / sb_restore)
```

```bash
npx next build && npm run check:bundle && npm run test:e2e
```

## Environment variables (names only)

| Name | Where | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | server | Postgres connection (Supabase transaction pooler, port 6543) |
| `DATABASE_CA_CERT` | server, optional | PEM of the Supabase CA to verify TLS |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | public | Supabase Auth (the anon role has no table privileges) |
| `OWNER_EMAIL` | server | The only email allowed to sign in |
| `SITE_URL` | server | Canonical URL used in sign-in links |
| `OWNER_USER_ID` | server | Supabase user id of the owner (must match `app_owner`) |
| `MIGRATION_SECRET` | server, temporary | Enables the one-time `/api/migrate` import endpoint; remove after migration |
| `DATABASE_TLS_INSECURE` | server, discouraged | `1` allows unverified TLS when no CA is configured |

See `docs/DEPLOYMENT.md`, `docs/SECURITY.md` and `docs/DATA_OWNERSHIP.md`.

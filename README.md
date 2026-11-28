# Second Brain

A private, single-owner knowledge base: one canonical record per fact, with evidence, history,
relationships, search, and portable context for any AI assistant (Claude, ChatGPT, Codex, local models).
It runs as a responsive web app (desktop, tablet, phone) on Vercel with any PostgreSQL database
(Neon via Vercel by default), and keeps working with **no AI provider and no external auth service**.

> This repository contains **code only**. Personal knowledge lives in your database and in your own
> exports/backups — never in git. `scripts/scan-secrets.mjs` (pre-commit + CI) blocks data files and credentials.

## Deploy (no command line)

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FRsign1279%2FSecond-brain&env=SETUP_CODE&envDescription=Any%20secret%20phrase%20%2812%2B%20characters%29%20that%20you%20will%20type%20once%20on%20the%20setup%20page)

1. Click the button, sign in to Vercel, and type any secret phrase as `SETUP_CODE`.
2. In the new project open **Storage → Postgres (Neon) → Connect**, then **Redeploy**.
3. Open your site: it goes to `/setup`. Enter the setup code, choose your password. Done.
4. Settings → Import & restore → load your knowledge bundle (`.json`).

The session key is generated automatically and stored in the database; nothing else needs configuring.

## What's inside

| Area | Where |
| --- | --- |
| Pages | `src/app/(app)/*` — Overview, Search, Projects, Personal, Academics, Experience, People, Decisions, Graph, Timeline, AI Context Center, Migration Center, Review inbox, Settings |
| Auth | `src/lib/auth.ts`, `src/lib/password.ts`, `src/proxy.ts`, `src/app/login` — built-in single-owner password login (scrypt), signed sessions, rate limiting, no sign-up |
| Data access | `src/lib/db.ts` (`withUser`: every query runs as role `authenticated` with your JWT claims, so Postgres RLS decides access) |
| Knowledge logic | `src/lib/knowledge/*` — normalization & dedup hashing, import/export bundles, AI context builder, queries |
| Schema | `db/migrations/*.sql` (run by `/api/setup` on deploy, or `scripts/db-reset.mjs` locally) |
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

Run locally (create the owner once with `/api/setup`, see docs/DEPLOYMENT.md):

```bash
DATABASE_URL=postgresql://postgres@localhost:54329/sb_dev SESSION_SECRET=$(openssl rand -hex 32) npx next dev
```

```bash
npm test          # unit + integration (creates databases sb_test / sb_restore)
```

```bash
npm run build && npm run check:bundle && npm run test:e2e
```

## Environment variables (names only)

| Name | Where | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | server | PostgreSQL connection string (TLS is always verified for remote hosts) |
| `SESSION_SECRET` | server | ≥32 random characters; signs session cookies |
| `MIGRATION_SECRET` | server, temporary | Enables `/api/setup` and `/api/migrate`; remove after setup/migration |
| `DATABASE_CA_CERT` | server, optional | PEM for a database with a private CA |

The owner's password is stored only as a scrypt hash in the database (`app_owner`) and can be changed in Settings.

See `docs/DEPLOYMENT.md`, `docs/SECURITY.md` and `docs/DATA_OWNERSHIP.md`.

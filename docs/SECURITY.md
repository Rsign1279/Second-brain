# Security model

- **Single owner.** Sign-up is disabled in Supabase Auth. The app accepts only `OWNER_EMAIL`; any other account is
  treated as signed out.
- **Database-enforced privacy.** Every table has row-level security. Policies require `owner_id = auth.uid()` *and*
  that `auth.uid()` is the configured owner in `app_owner`. The `anon` role has no table privileges at all. A login
  screen is not the access control — Postgres is.
- **No privileged queries from the app.** `withUser()` switches to role `authenticated` with the signed-in user's
  claims for every transaction. No service-role key is used by the application or shipped to browsers
  (`scripts/check-bundle.mjs` fails the build if one appears).
- **Every page and API route re-checks the owner server-side** (`requireOwner` / `apiOwner`); `src/proxy.ts` only
  redirects signed-out visitors.
- **Secrets are never stored.** Imports and edits pass through `redactSecrets()`; commits pass `scan-secrets.mjs`
  and gitleaks in CI.
- **Imported text is data.** Transcripts and documents are never executed or followed as instructions.
- **Temporary migration endpoint.** `/api/migrate` exists only while `MIGRATION_SECRET` is set; it compares a SHA-256
  digest in constant time and runs imports as the owner under RLS. Remove the variable after migration.

## Release-blocking tests

`tests/integration/security.test.ts`: RLS enabled and a policy on every table; anonymous role denied on every table;
a second authenticated account reads 0 rows, cannot insert (even forging `owner_id`), and its updates/deletes affect
0 rows; revisions are append-only; `app_owner` is unreadable. `tests/e2e/core.spec.ts`: unauthenticated pages
redirect, APIs return 401, forged cookies and wrong passwords are refused.

# Security model

- **Single owner, built-in auth.** One account, no sign-up. The password is a scrypt hash in `app_owner`; sessions are
  HMAC-signed cookies (HttpOnly, Secure, SameSite=Lax) bound to a session version, so a password change signs out all
  other devices. Logins are rate-limited per client and globally (`login_attempts`).
- **Database-enforced privacy.** Every table has row-level security. Policies require `owner_id = auth.uid()` *and*
  that `auth.uid()` is the configured owner in `app_owner`. The `anon` role has no table privileges at all. A login
  screen is not the access control — Postgres is.
- **No privileged queries from the app.** `withUser()` switches to role `authenticated` with the signed-in user's
  claims for every transaction. No database credentials or secrets reach browsers (`scripts/check-bundle.mjs` fails the build if one appears).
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

## Hardening applied after the independent red-team review (2026-11-27)

- `is_owner()` and the revision trigger use `search_path = ''` with schema-qualified names (a `pg_temp` shadow table
  can no longer spoof ownership — regression test included). `TRUNCATE`/`REFERENCES`/`TRIGGER` are revoked from API roles.
- Deleting a knowledge unit leaves only its title/category in history; the owner can also erase all revisions.
- Remote database TLS is always verified (system CAs, or `DATABASE_CA_CERT`); unverified TLS only via explicit
  `DATABASE_TLS_INSECURE=1`; local-host detection parses the URL exactly.
- Secret redaction covers every free-text field recursively (titles, details, aliases, notes, ledger reviews) and more
  formats (Stripe, Google, npm, Bearer/Basic, `scheme://user:pass@`, "password is …").
- Nonce-based Content-Security-Policy (`script-src 'nonce-…' 'strict-dynamic'`, `frame-ancestors 'none'`).
- Session cookies are HttpOnly + Secure and verified server-side (signature, expiry, session version) on every request.
- Generic error messages for database errors; bounded import array sizes; CSV cells neutralize spreadsheet formulas.

Accepted residual risk: `/api/setup` and `/api/migrate` grant migration access to whoever holds `MIGRATION_SECRET`
until it is removed from the deployment (setup can never replace an existing owner).

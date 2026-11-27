# Data ownership, backup and recovery

Your knowledge is yours in three independent forms:

1. **The live database** (Supabase Postgres). Standard PostgreSQL; `pg_dump` works with your database password.
2. **Exports** from Settings → Data export:
   - **JSON bundle** — complete and restorable: entities (with aliases), sources, knowledge units (all metadata,
     event/recorded dates, supersession), entity links, evidence references, migration ledger, revision history.
   - **Markdown** — human-readable, one section per category, YAML metadata per unit. Readable in any editor.
   - **CSV** — one row per knowledge unit, for spreadsheets.
3. **Encrypted backup** (`.sbbackup`) — the JSON bundle encrypted in your browser with a passphrase using standard
   PBKDF2-SHA256 → AES-256-GCM (Web Crypto). The format is a documented JSON envelope (`src/lib/crypto-backup.ts`).
   Decrypt anywhere with Node: `SB_BACKUP_PASSPHRASE=… node scripts/decrypt-backup.mjs file.sbbackup > export.json`.
   **The passphrase cannot be recovered.** Keep it in a password manager and on paper.

## Restore

- Into this app: Settings → Import & restore → choose the `.json` (or `.sbbackup`) file. Imports are idempotent —
  restoring twice never creates duplicates.
- Into a fresh database anywhere: run `supabase/migrations/*.sql` on any PostgreSQL 16 (plus
  `supabase/test-shim/00_supabase_shim.sql` if it is not Supabase), create the owner row in `app_owner`, deploy the
  app, then import the JSON bundle.
- Without this app: the JSON is plain, documented data and the Markdown is readable as-is.

## Recommended routine

- Monthly: download an encrypted backup to a drive you control and test-open it with the decrypt script.
- Supabase's free tier pauses projects after about a week without activity. Signing in weekly, or a scheduled
  export, keeps it active; a paused project can be resumed from the Supabase dashboard without data loss.

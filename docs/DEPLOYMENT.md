# Deployment

The app is a standard Next.js project on Vercel with a PostgreSQL database.

1. Import the GitHub repository into Vercel (framework: Next.js).
2. Attach a PostgreSQL database (Vercel Storage → Neon) so `DATABASE_URL` is set.
3. Set `SESSION_SECRET` (≥32 random characters) and a temporary `MIGRATION_SECRET` (≥32 random characters).
4. Deploy, then run setup once (applies migrations, creates the owner with an initial password):

   ```bash
   curl -X POST https://<your-app>.vercel.app/api/setup -H "x-migration-secret: $MIGRATION_SECRET" -H "content-type: application/json" -d '{"password":"<initial password, ≥16 chars>"}'
   ```

5. Optionally import knowledge with `POST /api/migrate` (same header, JSON bundle body).
6. Remove `MIGRATION_SECRET` from the project and redeploy. Sign in and change the password in Settings.

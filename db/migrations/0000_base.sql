-- Base objects the schema relies on, for any PostgreSQL 16+ (Neon, Vercel Postgres, RDS, local).
-- Roles `anon` and `authenticated` and auth.uid() (which reads the per-transaction
-- request.jwt.claims setting written by the app's withUser()).
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;
-- The connecting (migration/app) role must be able to SET ROLE authenticated.
do $$ begin
  execute format('grant authenticated to %I', current_user);
exception when others then null; -- already a member / superuser
end $$;
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claims', true)::json->>'sub', '')::uuid
$$;
grant usage on schema auth to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
grant usage on schema public to anon, authenticated;

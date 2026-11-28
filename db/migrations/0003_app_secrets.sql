-- Server-generated secrets (e.g. the session signing key) so a deployment needs no manual secret setup.
create table if not exists app_secrets (
  name text primary key,
  value text not null,
  created_at timestamptz not null default now()
);
alter table app_secrets enable row level security;
revoke all on app_secrets from anon, authenticated;

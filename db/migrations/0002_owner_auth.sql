-- Built-in single-owner authentication (no external auth provider).
alter table app_owner add column if not exists password_hash text;
alter table app_owner add column if not exists password_updated_at timestamptz;
alter table app_owner add column if not exists session_version integer not null default 1;

-- Login attempts for rate limiting (no personal data: only a keyed hash of the client address).
create table if not exists login_attempts (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  client text not null,
  ok boolean not null
);
create index if not exists login_attempts_client_at on login_attempts (client, at desc);
alter table login_attempts enable row level security;
revoke all on login_attempts from anon, authenticated;

create table if not exists schema_migrations (
  name text primary key,
  applied_at timestamptz not null default now()
);
alter table schema_migrations enable row level security;
revoke all on schema_migrations from anon, authenticated;

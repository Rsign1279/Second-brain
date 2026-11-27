-- Second Brain core schema.
-- Single-owner design: every personal-data table carries owner_id and is
-- protected by row-level security that requires owner_id = auth.uid() AND
-- that auth.uid() is the configured owner in app_owner.

create extension if not exists pg_trgm;
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Owner configuration (exactly one row). Set once at deploy time:
--   insert into app_owner (owner_id) values ('<auth user uuid>');
-- ---------------------------------------------------------------------------
create table app_owner (
  singleton boolean primary key default true check (singleton),
  owner_id uuid not null unique,
  created_at timestamptz not null default now()
);
alter table app_owner enable row level security;
-- No policies for anon/authenticated: only the migration role reads it,
-- through the security-definer function below.

-- search_path = '' and fully-qualified names: a pg_temp shadow table cannot spoof ownership.
create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.app_owner where owner_id = auth.uid())
$$;
revoke all on function public.is_owner() from public;
grant execute on function public.is_owner() to authenticated, anon;

-- ---------------------------------------------------------------------------
-- Enumerations as check constraints (portable, easy to extend).
-- ---------------------------------------------------------------------------

create table entities (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  kind text not null check (kind in ('person','organization','project','institution','place','tool','other')),
  name text not null check (length(trim(name)) between 1 and 300),
  aliases text[] not null default '{}',
  summary text not null default '',
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index entities_owner_kind_name_uq on entities (owner_id, kind, lower(name));
create index entities_aliases_gin on entities using gin (aliases);
create index entities_name_trgm on entities using gin (name gin_trgm_ops);

create table sources (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  kind text not null check (kind in ('claude_code_session','claude_export','claude_memory','claude_project','vault_note','document','manual','import','other')),
  external_id text not null check (length(external_id) between 1 and 500),
  title text not null default '',
  uri text not null default '',
  fingerprint text not null default '',
  occurred_at timestamptz,
  status text not null default 'discovered' check (status in ('discovered','pending','processed','inaccessible','excluded')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, kind, external_id)
);

create table knowledge_units (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  category text not null check (category in (
    'personal','preference','instruction','goal','project','academic','professional',
    'achievement','decision','task','commitment','technical','research','workflow',
    'relationship','event','other')),
  title text not null check (length(trim(title)) between 1 and 300),
  claim text not null check (length(trim(claim)) between 1 and 20000),
  original_wording text not null default '',
  details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object'),
  event_date date,
  event_date_end date,
  date_precision text not null default 'unknown' check (date_precision in ('day','month','year','approximate','unknown')),
  recorded_at timestamptz not null default now(),
  status text not null default 'current' check (status in ('current','historical','superseded')),
  superseded_by uuid references knowledge_units(id) on delete set null,
  confidence text not null default 'user_stated' check (confidence in (
    'user_stated','user_confirmed','primary_evidence','observed_result','third_party',
    'assistant_suggestion','inferred','unverified')),
  sensitivity text not null default 'normal' check (sensitivity in ('normal','personal','sensitive','restricted')),
  review_state text not null default 'approved' check (review_state in ('inbox','approved','rejected','conflict')),
  claim_hash text not null,
  search tsvector generated always as (
    setweight(to_tsvector('english', coalesce(title,'')), 'A') ||
    setweight(to_tsvector('english', coalesce(claim,'')), 'B') ||
    setweight(to_tsvector('english', coalesce(original_wording,'')), 'C')
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (superseded_by is null or superseded_by <> id),
  check (event_date_end is null or event_date is null or event_date_end >= event_date)
);
create unique index knowledge_units_owner_hash_uq on knowledge_units (owner_id, claim_hash);
create index knowledge_units_search_gin on knowledge_units using gin (search);
create index knowledge_units_claim_trgm on knowledge_units using gin (claim gin_trgm_ops);
create index knowledge_units_cat_idx on knowledge_units (owner_id, category, status);
create index knowledge_units_event_idx on knowledge_units (owner_id, event_date);
create index knowledge_units_updated_idx on knowledge_units (owner_id, updated_at desc);

create table unit_entities (
  unit_id uuid not null references knowledge_units(id) on delete cascade,
  entity_id uuid not null references entities(id) on delete cascade,
  owner_id uuid not null default auth.uid(),
  role text not null default 'about' check (role in ('about','project','person','organization','mentions')),
  primary key (unit_id, entity_id)
);
create index unit_entities_entity_idx on unit_entities (entity_id);

create table source_refs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  unit_id uuid not null references knowledge_units(id) on delete cascade,
  source_id uuid not null references sources(id) on delete cascade,
  locator text not null default '',
  excerpt text not null default '' check (length(excerpt) <= 4000),
  created_at timestamptz not null default now(),
  unique (unit_id, source_id, locator)
);
create index source_refs_source_idx on source_refs (source_id);

create table knowledge_revisions (
  id bigint generated always as identity primary key,
  owner_id uuid not null,
  unit_id uuid not null,
  op text not null check (op in ('insert','update','delete')),
  old_row jsonb,
  new_row jsonb,
  changed_at timestamptz not null default now()
);
create index knowledge_revisions_unit_idx on knowledge_revisions (unit_id, changed_at desc);

create table migration_runs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  label text not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running','completed','failed','partial')),
  stats jsonb not null default '{}'::jsonb,
  notes text not null default ''
);

create table migration_ledger (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  run_id uuid references migration_runs(id) on delete set null,
  candidate_key text not null,
  source_id uuid references sources(id) on delete set null,
  disposition text not null check (disposition in ('ADD','LINK','CONFLICT','EXCLUDE','UNRESOLVED')),
  unit_id uuid references knowledge_units(id) on delete set null,
  candidate jsonb not null default '{}'::jsonb,
  reasoning text not null default '',
  reviews jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  unique (owner_id, candidate_key)
);

-- ---------------------------------------------------------------------------
-- Triggers: updated_at, revision history.
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

create trigger entities_touch before update on entities for each row execute function touch_updated_at();
create trigger sources_touch before update on sources for each row execute function touch_updated_at();
create trigger units_touch before update on knowledge_units for each row execute function touch_updated_at();

create or replace function public.record_revision() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into public.knowledge_revisions (owner_id, unit_id, op, new_row) values (new.owner_id, new.id, 'insert', to_jsonb(new) - 'search');
    return new;
  elsif tg_op = 'UPDATE' then
    if (to_jsonb(old) - 'search' - 'updated_at') is distinct from (to_jsonb(new) - 'search' - 'updated_at') then
      insert into public.knowledge_revisions (owner_id, unit_id, op, old_row, new_row)
      values (new.owner_id, new.id, 'update', to_jsonb(old) - 'search', to_jsonb(new) - 'search');
    end if;
    return new;
  else
    -- Deletes keep only metadata (no claim text), so deletion is real erasure of content.
    insert into public.knowledge_revisions (owner_id, unit_id, op, old_row)
    values (old.owner_id, old.id, 'delete', jsonb_build_object('title', old.title, 'category', old.category));
    return old;
  end if;
end $$;
revoke all on function public.record_revision() from public;
create trigger units_revisions after insert or update or delete on knowledge_units
  for each row execute function record_revision();

-- ---------------------------------------------------------------------------
-- Row-level security: owner only, every table.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['entities','sources','knowledge_units','unit_entities','source_refs',
                           'migration_runs','migration_ledger'] loop
    execute format('alter table %I enable row level security', t);
    execute format($p$create policy %I on %I for all to authenticated
                     using (owner_id = auth.uid() and public.is_owner())
                     with check (owner_id = auth.uid() and public.is_owner())$p$, t || '_owner_all', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
    execute format('revoke all on %I from anon', t);
  end loop;
end $$;

-- Revisions are append-only from the application's point of view.
alter table knowledge_revisions enable row level security;
create policy knowledge_revisions_owner_read on knowledge_revisions for select to authenticated
  using (owner_id = auth.uid() and public.is_owner());
-- The owner may erase history (e.g. after deleting a unit or removing a pasted secret); never insert/update.
create policy knowledge_revisions_owner_erase on knowledge_revisions for delete to authenticated
  using (owner_id = auth.uid() and public.is_owner());
grant select, delete on knowledge_revisions to authenticated;
revoke all on knowledge_revisions from anon;
revoke all on app_owner from anon, authenticated;

-- Hardening: TRUNCATE bypasses RLS; remove it (and other DDL-ish privileges) from API roles.
do $$
declare t text;
begin
  foreach t in array array['entities','sources','knowledge_units','unit_entities','source_refs',
                           'migration_runs','migration_ledger','knowledge_revisions','app_owner'] loop
    execute format('revoke truncate, references, trigger on %I from authenticated, anon', t);
  end loop;
end $$;
revoke execute on function public.record_revision() from anon, authenticated;
revoke execute on function public.touch_updated_at() from anon, authenticated;

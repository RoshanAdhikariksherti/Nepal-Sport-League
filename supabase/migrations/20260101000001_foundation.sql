-- =====================================================================
-- NSL (Nepal Sport League) - 0001 foundation
-- Schemas, privilege lock-down, error helper, text validators, rate limiter
-- =====================================================================
-- Principles
--  * Nothing is reachable by default. Every grant is explicit.
--  * `public` tables are read through RLS; every state change goes through
--    SECURITY DEFINER functions (RPC) that validate, lock and audit.
--  * Helper code lives in `private`, which must NOT be in the API's exposed schemas.
--  * Every SECURITY DEFINER function pins `search_path = ''`.

create schema if not exists private;

revoke all on schema private from public, anon, authenticated;
-- RLS policy expressions run as the calling role, so it needs USAGE on `private`
-- and EXECUTE on the specific helper functions (granted one by one below).
grant usage on schema private to authenticated, service_role;

revoke create on schema public from public, anon, authenticated;

-- Supabase grants broad default privileges to anon/authenticated. Remove them,
-- for objects that exist now and for every object created later.
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from public, anon, authenticated;
alter default privileges revoke execute on functions from public;
alter default privileges in schema private revoke execute on functions from public;

-- ---------------------------------------------------------------------
-- Errors: stable machine-readable codes + HTTP status via PostgREST "PTxxx"
-- The client maps `message` (a code) to a friendly text. No internals leak.
-- ---------------------------------------------------------------------
create or replace function private.fail(p_code text, p_http int default 400)
returns void
language plpgsql
set search_path = ''
as $$
begin
  raise exception '%', p_code using errcode = 'PT' || p_http::text;
end;
$$;

-- ---------------------------------------------------------------------
-- Text validation. Rejects control chars and bidi-override characters
-- (used for text spoofing), enforces length. Used by CHECKs and RPCs.
-- ---------------------------------------------------------------------
create or replace function private.is_clean_text(p_text text, p_min int, p_max int)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_text is not null
     and char_length(p_text) between p_min and p_max
     and p_text !~ '[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u0080-\u009F‪-‮⁦-⁩﻿]'
$$;

create or replace function private.is_clean_opt(p_text text, p_max int)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_text is null or private.is_clean_text(p_text, 0, p_max)
$$;

-- Validates + trims text inside RPCs; raises a 'validation' error on failure.
create or replace function private.v_text(p_text text, p_min int, p_max int)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare v text := btrim(coalesce(p_text, ''));
begin
  if not private.is_clean_text(v, p_min, p_max) then
    perform private.fail('validation', 400);
  end if;
  return v;
end;
$$;

create or replace function private.v_opt_text(p_text text, p_max int)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare v text := nullif(btrim(coalesce(p_text, '')), '');
begin
  if v is null then return null; end if;
  if not private.is_clean_text(v, 1, p_max) then
    perform private.fail('validation', 400);
  end if;
  return v;
end;
$$;

create or replace function private.try_uuid(p_text text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return p_text::uuid;
exception when others then
  return null;
end;
$$;

-- Escapes LIKE wildcards in user search input.
create or replace function private.like_escape(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select replace(replace(replace(coalesce(p_text, ''), '\', '\\'), '%', '\%'), '_', '\_')
$$;

-- ---------------------------------------------------------------------
-- Generic updated_at trigger
-- ---------------------------------------------------------------------
create or replace function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- Rate limiting (per user + action, sliding window, serialized per key)
-- ---------------------------------------------------------------------
create table private.rate_events (
  id      bigint generated always as identity primary key,
  user_id uuid        not null,
  action  text        not null,
  at      timestamptz not null default now()
);
create index rate_events_lookup on private.rate_events (user_id, action, at desc);
alter table private.rate_events enable row level security;
revoke all on private.rate_events from public, anon, authenticated;

create or replace function private.rate_limit(p_action text, p_max int, p_window interval)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_n   int;
begin
  if v_uid is null then perform private.fail('unauthenticated', 401); end if;
  -- serialize concurrent calls of the same user+action so the count cannot be raced
  perform pg_advisory_xact_lock(hashtextextended(v_uid::text || ':' || p_action, 0));
  select count(*) into v_n
    from private.rate_events
   where user_id = v_uid and action = p_action and at > now() - p_window;
  if v_n >= p_max then perform private.fail('rate_limited', 429); end if;
  insert into private.rate_events(user_id, action) values (v_uid, p_action);
end;
$$;

create or replace function private.cleanup_rate_events()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from private.rate_events where at < now() - interval '3 days';
$$;

-- ---------------------------------------------------------------------
-- Audit log (insert-only, never readable by clients)
-- ---------------------------------------------------------------------
create table private.audit_log (
  id        bigint generated always as identity primary key,
  at        timestamptz not null default now(),
  actor     uuid,
  action    text not null,
  entity    text not null,
  entity_id text,
  meta      jsonb not null default '{}'::jsonb
);
create index audit_log_actor on private.audit_log (actor, at desc);
alter table private.audit_log enable row level security;
revoke all on private.audit_log from public, anon, authenticated;

create or replace function private.audit(p_action text, p_entity text, p_entity_id text, p_meta jsonb default '{}'::jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.audit_log(actor, action, entity, entity_id, meta)
  values (auth.uid(), p_action, p_entity, p_entity_id, coalesce(p_meta, '{}'::jsonb));
$$;

-- Platform moderators (managed only with the service role / SQL editor)
create table private.platform_admins (
  user_id uuid primary key,
  created_at timestamptz not null default now()
);
alter table private.platform_admins enable row level security;
revoke all on private.platform_admins from public, anon, authenticated;

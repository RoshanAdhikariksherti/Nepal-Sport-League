-- NSL complete Supabase schema (all migrations in one file). Paste into the Supabase SQL Editor and Run once on a NEW project.

-- ===== 20260101000001_foundation.sql =====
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

-- ===== 20260101000002_tables.sql =====
-- =====================================================================
-- NSL - 0002 tables
-- Every table: RLS enabled in 0004. Constraints here are the last line of
-- defence (the RPCs validate first and return friendly codes).
-- =====================================================================

-- ---------------- sports (static catalogue) ----------------
create table public.sports (
  id               smallint primary key,
  slug             text not null unique check (slug ~ '^[a-z0-9_]{2,30}$'),
  name             text not null,
  min_team_size    smallint not null check (min_team_size between 1 and 30),
  max_team_size    smallint not null check (max_team_size between 1 and 30),
  default_team_size smallint not null,
  check (min_team_size <= default_team_size and default_team_size <= max_team_size)
);
insert into public.sports (id, slug, name, min_team_size, max_team_size, default_team_size) values
  (1, 'cricket',    'Cricket',    5, 15, 11),
  (2, 'futsal',     'Futsal',     3,  8,  5),
  (3, 'football',   'Football',   5, 15, 11),
  (4, 'basketball', 'Basketball', 3,  8,  5),
  (5, 'volleyball', 'Volleyball', 3, 12,  6);

-- ---------------- profiles ----------------
-- id equals auth.users.id but is NOT a foreign key on purpose: when an auth user is
-- deleted we anonymise the profile and keep history (matches, ratings) intact.
create table public.profiles (
  id             uuid primary key,
  display_name   text not null check (private.is_clean_text(display_name, 2, 40)),
  avatar_path    text,
  bio            text check (private.is_clean_opt(bio, 280)),
  is_public      boolean not null default true,
  discoverable   boolean not null default false,
  status         text not null default 'active' check (status in ('active', 'suspended', 'deleted')),
  email_verified boolean not null default false,
  phone_verified boolean not null default false,
  setup_completed boolean not null default false,
  terms_accepted_at timestamptz,
  terms_version  text check (terms_version is null or char_length(terms_version) between 1 and 20),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint avatar_path_own_folder check (
    avatar_path is null
    or (avatar_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}\.(jpg|jpeg|png|webp)$'
        and split_part(avatar_path, '/', 1) = id::text)
  )
);
create trigger profiles_touch before update on public.profiles
  for each row execute function private.touch_updated_at();

-- One account may keep several verified numbers; the global phone primary key
-- prevents a verified E.164 number from being shared by different accounts.
create table public.user_verified_phones (
  phone_e164 text primary key check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  user_id uuid not null references public.profiles(id),
  verified_at timestamptz not null default now(),
  unique (user_id, phone_e164)
);

create table public.profile_areas (
  user_id    uuid primary key references public.profiles(id) on delete cascade,
  area_label text not null check (private.is_clean_text(area_label, 2, 60)),
  show_area  boolean not null default true
);

-- Exact-ish location is never exposed to other users (no policy, no grant).
create table private.user_home (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  lat     numeric(5,2) not null check (lat between -90 and 90),
  lng     numeric(5,2) not null check (lng between -180 and 180)
);
alter table private.user_home enable row level security;
revoke all on private.user_home from public, anon, authenticated;

create table public.user_settings (
  user_id               uuid primary key references public.profiles(id) on delete cascade,
  language              text not null default 'en' check (language in ('en', 'ne')),
  notify_push           boolean not null default true,
  notify_reminders      boolean not null default true,
  notify_team_requests  boolean not null default true,
  notify_chat           boolean not null default true,
  updated_at            timestamptz not null default now()
);
create trigger user_settings_touch before update on public.user_settings
  for each row execute function private.touch_updated_at();

create table public.player_sports (
  user_id  uuid not null references public.profiles(id) on delete cascade,
  sport_id smallint not null references public.sports(id),
  skill    text not null check (skill in ('beginner', 'intermediate', 'pro')),
  position text check (private.is_clean_opt(position, 30)),
  primary key (user_id, sport_id)
);

-- System-maintained numbers. Clients can only read them.
create table public.player_stats (
  user_id        uuid primary key references public.profiles(id) on delete cascade,
  matches_played int not null default 0 check (matches_played >= 0),
  wins           int not null default 0 check (wins >= 0),
  losses         int not null default 0 check (losses >= 0),
  draws          int not null default 0 check (draws >= 0),
  late_cancels   int not null default 0 check (late_cancels >= 0),
  r_count        int not null default 0 check (r_count >= 0),
  skill_sum      int not null default 0,
  teamwork_sum   int not null default 0,
  punctuality_sum int not null default 0,
  sportsmanship_sum int not null default 0,
  skill_avg numeric(3,2) generated always as (case when r_count = 0 then null else round(skill_sum::numeric / r_count, 2) end) stored,
  teamwork_avg numeric(3,2) generated always as (case when r_count = 0 then null else round(teamwork_sum::numeric / r_count, 2) end) stored,
  punctuality_avg numeric(3,2) generated always as (case when r_count = 0 then null else round(punctuality_sum::numeric / r_count, 2) end) stored,
  sportsmanship_avg numeric(3,2) generated always as (case when r_count = 0 then null else round(sportsmanship_sum::numeric / r_count, 2) end) stored,
  rating_avg numeric(3,2) generated always as (case when r_count = 0 then null else round((skill_sum + teamwork_sum + punctuality_sum + sportsmanship_sum)::numeric / (4 * r_count), 2) end) stored,
  reliability_pct numeric(5,1) generated always as (case when matches_played + late_cancels = 0 then null else round(100.0 * matches_played / (matches_played + late_cancels), 1) end) stored
);

-- ---------------- grounds ----------------
create table public.grounds (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (private.is_clean_text(name, 2, 80)),
  area_label text check (private.is_clean_opt(area_label, 60)),
  lat        numeric(8,5) not null check (lat between -90 and 90),
  lng        numeric(8,5) not null check (lng between -180 and 180),
  verified   boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index grounds_geo on public.grounds (lat, lng);

-- ---------------- teams ----------------
create table public.teams (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (private.is_clean_text(name, 3, 40)),
  sport_id   smallint not null references public.sports(id),
  logo_path  text,
  home_area  text not null check (private.is_clean_text(home_area, 2, 60)),
  home_lat   numeric(5,2) check (home_lat between -90 and 90),
  home_lng   numeric(5,2) check (home_lng between -180 and 180),
  about      text check (private.is_clean_opt(about, 280)),
  skill      text not null default 'intermediate' check (skill in ('beginner', 'intermediate', 'pro')),
  home_ground text check (private.is_clean_opt(home_ground, 80)),
  slug       text unique check (slug is null or slug ~ '^[a-z0-9-]{3,60}$'),
  team_size  smallint not null check (team_size between 2 and 30),
  is_public  boolean not null default true,
  status     text not null default 'active' check (status in ('active', 'deleted')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint logo_path_own_folder check (
    logo_path is null
    or (logo_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}\.(jpg|jpeg|png|webp)$'
        and split_part(logo_path, '/', 1) = id::text)
  )
);
create unique index teams_name_unique on public.teams (lower(name)) where status = 'active';
create index teams_sport on public.teams (sport_id) where status = 'active';
create trigger teams_touch before update on public.teams
  for each row execute function private.touch_updated_at();

create table public.team_members (
  team_id   uuid not null references public.teams(id) on delete cascade,
  user_id   uuid not null references public.profiles(id) on delete cascade,
  role      text not null default 'player' check (role in ('captain', 'vice_captain', 'player')),
  position  text check (private.is_clean_opt(position, 30)),
  joined_at timestamptz not null default now(),
  primary key (team_id, user_id)
);
create unique index team_one_captain on public.team_members (team_id) where role = 'captain';
create unique index team_one_vice on public.team_members (team_id) where role = 'vice_captain';
create index team_members_user on public.team_members (user_id);

create table public.team_stats (
  team_id     uuid primary key references public.teams(id) on delete cascade,
  played      int not null default 0 check (played >= 0),
  won         int not null default 0 check (won >= 0),
  lost        int not null default 0 check (lost >= 0),
  draw        int not null default 0 check (draw >= 0),
  late_cancels int not null default 0 check (late_cancels >= 0),
  no_shows    int not null default 0 check (no_shows >= 0),
  r_count     int not null default 0 check (r_count >= 0),
  r_sum       int not null default 0,
  sportsmanship_sum int not null default 0,
  punctuality_sum   int not null default 0,
  skill_sum         int not null default 0,
  rating_avg  numeric(3,2) generated always as (case when r_count = 0 then null else round(r_sum::numeric / r_count, 2) end) stored,
  sportsmanship_avg numeric(3,2) generated always as (case when r_count = 0 then null else round(sportsmanship_sum::numeric / r_count, 2) end) stored,
  punctuality_avg   numeric(3,2) generated always as (case when r_count = 0 then null else round(punctuality_sum::numeric / r_count, 2) end) stored,
  skill_avg         numeric(3,2) generated always as (case when r_count = 0 then null else round(skill_sum::numeric / r_count, 2) end) stored,
  reliability_pct   numeric(5,1) generated always as (case when played + late_cancels + no_shows = 0 then null else round(100.0 * played / (played + late_cancels + no_shows), 1) end) stored
);

create table public.team_join_requests (
  id         uuid primary key default gen_random_uuid(),
  team_id    uuid not null references public.teams(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  message    text check (private.is_clean_opt(message, 200)),
  status     text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  created_at timestamptz not null default now(),
  decided_by uuid references public.profiles(id) on delete set null,
  decided_at timestamptz
);
create unique index join_request_one_pending on public.team_join_requests (team_id, user_id) where status = 'pending';
create index join_requests_team on public.team_join_requests (team_id, status);

create table public.team_invites (
  id         uuid primary key default gen_random_uuid(),
  team_id    uuid not null references public.teams(id) on delete cascade,
  created_by uuid references public.profiles(id) on delete set null,
  code_hash  bytea not null unique,
  expires_at timestamptz not null,
  max_uses   smallint not null default 10 check (max_uses between 1 and 50),
  uses       smallint not null default 0 check (uses >= 0),
  revoked    boolean not null default false,
  created_at timestamptz not null default now()
);

-- ---------------- leagues ----------------
create table public.leagues (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (private.is_clean_text(name, 3, 60)),
  sport_id    smallint not null references public.sports(id),
  description text check (private.is_clean_opt(description, 280)),
  starts_on   date not null,
  ends_on     date not null,
  registration_closes_at timestamptz,
  status      text not null default 'upcoming' check (status in ('upcoming', 'active', 'finished', 'cancelled')),
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  check (ends_on >= starts_on)
);
create unique index leagues_name_sport on public.leagues (lower(name), sport_id);

create table public.league_teams (
  league_id uuid not null references public.leagues(id) on delete cascade,
  team_id   uuid not null references public.teams(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (league_id, team_id)
);
create index league_teams_team on public.league_teams (team_id);

-- ---------------- challenges / matches ----------------
create table public.challenges (
  id               uuid primary key default gen_random_uuid(),
  team_id          uuid not null references public.teams(id) on delete cascade,
  created_by       uuid references public.profiles(id) on delete set null,
  sport_id         smallint not null references public.sports(id),
  ground_id        uuid references public.grounds(id) on delete set null,
  ground_name      text not null check (private.is_clean_text(ground_name, 2, 80)),
  lat              numeric(8,5) not null check (lat between -90 and 90),
  lng              numeric(8,5) not null check (lng between -180 and 180),
  starts_at        timestamptz not null,
  players_per_side smallint not null check (players_per_side between 2 and 22),
  skill            text not null check (skill in ('beginner', 'intermediate', 'pro')),
  notes            text check (private.is_clean_opt(notes, 200)),
  format           text check (private.is_clean_opt(format, 40)),
  league_id        uuid references public.leagues(id) on delete set null,
  status           text not null default 'open' check (status in ('open', 'confirmed', 'cancelled', 'expired')),
  accepted_request_id uuid,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index challenges_open on public.challenges (starts_at) where status = 'open';
create index challenges_geo on public.challenges (lat, lng) where status = 'open';
create index challenges_team on public.challenges (team_id, status);
create trigger challenges_touch before update on public.challenges
  for each row execute function private.touch_updated_at();

create table public.challenge_requests (
  id           uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.challenges(id) on delete cascade,
  team_id      uuid not null references public.teams(id) on delete cascade,
  requested_by uuid references public.profiles(id) on delete set null,
  message      text check (private.is_clean_opt(message, 200)),
  status       text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'withdrawn')),
  created_at   timestamptz not null default now(),
  decided_at   timestamptz,
  unique (challenge_id, team_id)
);
create index challenge_requests_team on public.challenge_requests (team_id);

create table public.matches (
  id               uuid primary key default gen_random_uuid(),
  challenge_id     uuid not null unique references public.challenges(id) on delete restrict,
  sport_id         smallint not null references public.sports(id),
  team_a           uuid not null references public.teams(id) on delete restrict,
  team_b           uuid not null references public.teams(id) on delete restrict,
  ground_name      text not null,
  lat              numeric(8,5),
  lng              numeric(8,5),
  format           text,
  league_id        uuid references public.leagues(id) on delete set null,
  reminder_sent_at timestamptz,
  starts_at        timestamptz not null,
  players_per_side smallint not null check (players_per_side between 2 and 22),
  status           text not null default 'scheduled' check (status in ('scheduled', 'awaiting_result', 'completed', 'cancelled', 'disputed')),
  cancelled_by     uuid references public.profiles(id) on delete set null,
  cancel_reason    text check (private.is_clean_opt(cancel_reason, 200)),
  completed_at     timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (team_a <> team_b)
);
create index matches_team_a on public.matches (team_a, status);
create index matches_team_b on public.matches (team_b, status);
create trigger matches_touch before update on public.matches
  for each row execute function private.touch_updated_at();

create table public.match_players (
  match_id uuid not null references public.matches(id) on delete cascade,
  user_id  uuid not null references public.profiles(id) on delete cascade,
  team_id  uuid not null references public.teams(id) on delete restrict,
  source   text not null default 'team' check (source in ('team', 'spot')),
  position text check (private.is_clean_opt(position, 30)),
  added_at timestamptz not null default now(),
  primary key (match_id, user_id)
);
create index match_players_user on public.match_players (user_id);

create table public.match_time_proposals (
  id         uuid primary key default gen_random_uuid(),
  match_id   uuid not null references public.matches(id) on delete cascade,
  proposed_by uuid references public.profiles(id) on delete set null,
  proposed_by_team uuid not null references public.teams(id) on delete cascade,
  starts_at  timestamptz not null,
  note       text check (private.is_clean_opt(note, 200)),
  status     text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'withdrawn')),
  created_at timestamptz not null default now()
);
create unique index time_proposal_one_pending on public.match_time_proposals (match_id) where status = 'pending';

-- Open spots ("players needed"). Match basics are copied so the opposing team stays hidden.
create table public.spot_posts (
  id         uuid primary key default gen_random_uuid(),
  match_id   uuid not null references public.matches(id) on delete cascade,
  team_id    uuid not null references public.teams(id) on delete cascade,
  sport_id   smallint not null references public.sports(id),
  starts_at  timestamptz not null,
  ground_name text not null,
  lat        numeric(8,5),
  lng        numeric(8,5),
  players_per_side smallint,
  min_skill  text not null default 'any' check (min_skill in ('any', 'beginner', 'intermediate', 'pro')),
  positions  text[] not null default '{}' check (cardinality(positions) <= 8),
  spots      smallint not null check (spots between 0 and 11),
  note       text check (private.is_clean_opt(note, 200)),
  status     text not null default 'open' check (status in ('open', 'filled', 'closed')),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index spot_one_open on public.spot_posts (match_id, team_id) where status = 'open';
create index spot_open on public.spot_posts (starts_at) where status = 'open';

create table public.spot_requests (
  id           uuid primary key default gen_random_uuid(),
  spot_post_id uuid not null references public.spot_posts(id) on delete cascade,
  user_id      uuid not null references public.profiles(id) on delete cascade,
  position     text check (private.is_clean_opt(position, 30)),
  message      text check (private.is_clean_opt(message, 200)),
  status       text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'withdrawn')),
  created_at   timestamptz not null default now(),
  unique (spot_post_id, user_id)
);

-- ---------------- results & ratings ----------------
create table public.match_results (
  match_id          uuid primary key references public.matches(id) on delete cascade,
  submitted_by_team uuid not null references public.teams(id) on delete restrict,
  submitted_by      uuid references public.profiles(id) on delete set null,
  a_primary         int  not null check (a_primary between 0 and 9999),
  a_secondary       int  check (a_secondary between 0 and 99),
  b_primary         int  not null check (b_primary between 0 and 9999),
  b_secondary       int  check (b_secondary between 0 and 99),
  winner            text not null check (winner in ('team_a', 'team_b', 'draw', 'no_result')),
  notes             text check (private.is_clean_opt(notes, 200)),
  status            text not null default 'pending' check (status in ('pending', 'confirmed', 'disputed')),
  attempts          smallint not null default 1 check (attempts between 1 and 3),
  responded_by      uuid references public.profiles(id) on delete set null,
  responded_at      timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create trigger match_results_touch before update on public.match_results
  for each row execute function private.touch_updated_at();

create table public.player_ratings (
  id          uuid primary key default gen_random_uuid(),
  match_id    uuid not null references public.matches(id) on delete cascade,
  rater_id    uuid not null references public.profiles(id) on delete restrict,
  ratee_id    uuid not null references public.profiles(id) on delete restrict,
  skill       smallint not null check (skill between 1 and 5),
  teamwork    smallint not null check (teamwork between 1 and 5),
  punctuality smallint not null check (punctuality between 1 and 5),
  sportsmanship smallint not null check (sportsmanship between 1 and 5),
  comment     text check (private.is_clean_opt(comment, 280)),
  hidden      boolean not null default false,
  created_at  timestamptz not null default now(),
  unique (match_id, rater_id, ratee_id),
  check (rater_id <> ratee_id)
);
create index player_ratings_ratee on public.player_ratings (ratee_id, created_at desc);

create table public.team_ratings (
  id         uuid primary key default gen_random_uuid(),
  match_id   uuid not null references public.matches(id) on delete cascade,
  rater_id   uuid not null references public.profiles(id) on delete restrict,
  team_id    uuid not null references public.teams(id) on delete restrict,
  stars      smallint not null check (stars between 1 and 5),   -- overall, computed server-side
  sportsmanship smallint not null check (sportsmanship between 1 and 5),
  punctuality   smallint not null check (punctuality between 1 and 5),
  skill         smallint not null check (skill between 1 and 5),
  arrival    text check (arrival in ('on_time', 'late', 'no_show')),
  level_match text check (level_match in ('weaker', 'about_right', 'stronger')),
  comment    text check (private.is_clean_opt(comment, 280)),
  hidden     boolean not null default false,
  created_at timestamptz not null default now(),
  unique (match_id, rater_id, team_id)
);
create index team_ratings_team on public.team_ratings (team_id, created_at desc);

-- ---------------- team posts ----------------
create table public.team_posts (
  id         uuid primary key default gen_random_uuid(),
  team_id    uuid not null references public.teams(id) on delete cascade,
  author_id  uuid references public.profiles(id) on delete set null,
  kind       text not null check (kind in ('announcement', 'result', 'looking')),
  body       text not null check (private.is_clean_text(body, 1, 1000)),
  image_path text,
  like_count int not null default 0 check (like_count >= 0),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint post_image_team_folder check (
    image_path is null
    or (image_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}\.(jpg|jpeg|png|webp)$'
        and split_part(image_path, '/', 1) = team_id::text))
);
create index team_posts_team on public.team_posts (team_id, created_at desc) where deleted_at is null;

create table public.team_post_likes (
  post_id    uuid not null references public.team_posts(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);

-- ---------------- chat ----------------
create table public.conversations (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null check (kind in ('match', 'team')),
  match_id   uuid unique references public.matches(id) on delete cascade,
  team_id    uuid unique references public.teams(id) on delete cascade,
  created_at timestamptz not null default now(),
  check ((kind = 'match' and match_id is not null and team_id is null)
      or (kind = 'team'  and team_id  is not null and match_id is null))
);

create table public.conversation_members (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id         uuid not null references public.profiles(id) on delete cascade,
  last_read_at    timestamptz not null default now(),
  muted           boolean not null default false,
  primary key (conversation_id, user_id)
);
create index conversation_members_user on public.conversation_members (user_id);

create table public.messages (
  id              bigint generated always as identity primary key,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id       uuid not null references public.profiles(id) on delete cascade,
  body            text not null check (private.is_clean_text(body, 1, 2000)),
  created_at      timestamptz not null default now(),
  deleted_at      timestamptz
);
create index messages_conv on public.messages (conversation_id, id desc);

-- ---------------- notifications / devices ----------------
create table public.notifications (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  kind       text not null check (kind ~ '^[a-z_]{3,40}$'),
  title      text not null check (char_length(title) between 1 and 120),
  body       text not null check (char_length(body) between 0 and 300),
  data       jsonb not null default '{}'::jsonb check (pg_column_size(data) <= 1024),
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user on public.notifications (user_id, id desc);

create table public.device_tokens (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles(id) on delete cascade,
  token        text not null unique check (char_length(token) between 20 and 300),
  platform     text not null check (platform in ('ios', 'android', 'web')),
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index device_tokens_user on public.device_tokens (user_id);

-- ---------------- safety ----------------
create table public.blocks (
  blocker_id uuid not null references public.profiles(id) on delete cascade,
  blocked_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index blocks_blocked on public.blocks (blocked_id);

create table public.reports (
  id          uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  target_type text not null check (target_type in ('user', 'team', 'message', 'post', 'challenge', 'rating', 'match', 'ground')),
  target_id   text not null check (char_length(target_id) between 1 and 64),
  reason      text not null check (reason in ('spam', 'abuse', 'fake', 'unsafe', 'other')),
  details     text check (private.is_clean_opt(details, 500)),
  status      text not null default 'open' check (status in ('open', 'reviewing', 'closed')),
  admin_note  text check (private.is_clean_opt(admin_note, 500)),
  resolved_by uuid references public.profiles(id) on delete set null,
  resolved_at timestamptz,
  created_at  timestamptz not null default now()
);
create unique index report_one_open on public.reports (reporter_id, target_type, target_id) where status = 'open';

-- ===== 20260101000003_helpers_triggers.sql =====
-- =====================================================================
-- NSL - 0003 access helpers + triggers
-- Helpers are SECURITY DEFINER (they read tables without recursive RLS),
-- STABLE, with a pinned search_path. Policies and RPCs both use them, so the
-- access rules are written exactly once.
-- =====================================================================

-- ---------- current-user guards ----------
create or replace function private.require_user(p_verified boolean default false)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v uuid := auth.uid();
  p public.profiles%rowtype;
begin
  if v is null then perform private.fail('unauthenticated', 401); end if;
  select * into p from public.profiles where id = v;
  if not found or p.status <> 'active' then perform private.fail('forbidden', 403); end if;
  if p_verified and not (p.email_verified or p.phone_verified) then
    perform private.fail('verify_account', 403);
  end if;
  return v;
end;
$$;

create or replace function private.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles where id = auth.uid() and status = 'active')
$$;

create or replace function private.is_verified_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.profiles
                  where id = auth.uid() and status = 'active' and (email_verified or phone_verified))
$$;

-- ---------- relationship helpers ----------
create or replace function private.is_blocked_between(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.blocks
                  where (blocker_id = p_a and blocked_id = p_b)
                     or (blocker_id = p_b and blocked_id = p_a))
$$;

create or replace function private.team_role(p_team uuid, p_user uuid default auth.uid())
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select role from public.team_members where team_id = p_team and user_id = p_user
$$;

create or replace function private.is_team_member(p_team uuid, p_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.team_members where team_id = p_team and user_id = p_user)
$$;

create or replace function private.is_team_admin(p_team uuid, p_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.team_members
                  where team_id = p_team and user_id = p_user and role in ('captain', 'vice_captain'))
$$;

create or replace function private.is_team_captain(p_team uuid, p_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.team_members
                  where team_id = p_team and user_id = p_user and role = 'captain')
$$;

create or replace function private.shares_team(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.team_members x join public.team_members y on y.team_id = x.team_id
                  where x.user_id = p_a and y.user_id = p_b)
$$;

create or replace function private.shares_match(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.match_players x join public.match_players y on y.match_id = x.match_id
                  where x.user_id = p_a and y.user_id = p_b)
$$;

create or replace function private.shares_conversation(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.conversation_members x join public.conversation_members y
                    on y.conversation_id = x.conversation_id
                  where x.user_id = p_a and y.user_id = p_b)
$$;

-- Who may see a profile: yourself; public & active profiles; or people you play with.
-- Blocks cut visibility in both directions.
create or replace function private.can_see_profile(p_target uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v uuid := auth.uid();
  t public.profiles%rowtype;
begin
  if v is null then return false; end if;
  if p_target = v then return true; end if;
  select * into t from public.profiles where id = p_target;
  if not found or t.status <> 'active' then return false; end if;
  if private.is_blocked_between(v, p_target) then return false; end if;
  return t.is_public
      or private.shares_team(v, p_target)
      or private.shares_match(v, p_target)
      or private.shares_conversation(v, p_target);
end;
$$;

create or replace function private.can_view_team(p_team uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
     and exists (select 1 from public.teams t
                  where t.id = p_team and t.status = 'active'
                    and (t.is_public or private.is_team_member(t.id)))
$$;

create or replace function private.in_match(p_match uuid, p_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.match_players where match_id = p_match and user_id = p_user)
      or exists (select 1 from public.matches m
                   join public.team_members tm on tm.team_id in (m.team_a, m.team_b)
                  where m.id = p_match and tm.user_id = p_user and tm.role in ('captain', 'vice_captain'))
$$;

create or replace function private.is_match_admin(p_match uuid, p_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.matches m
                   join public.team_members tm on tm.team_id in (m.team_a, m.team_b)
                  where m.id = p_match and tm.user_id = p_user and tm.role in ('captain', 'vice_captain'))
$$;

create or replace function private.can_view_challenge(p_challenge uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v uuid := auth.uid();
  c public.challenges%rowtype;
begin
  if v is null then return false; end if;
  select * into c from public.challenges where id = p_challenge;
  if not found then return false; end if;
  if private.is_team_member(c.team_id, v) then return true; end if;
  if c.status = 'open' then
    return not private.is_blocked_between(v, c.created_by)
       and exists (select 1 from public.teams t where t.id = c.team_id and t.status = 'active');
  end if;
  return exists (select 1 from public.matches m
                  where m.challenge_id = c.id and private.in_match(m.id, v));
end;
$$;

create or replace function private.challenge_team(p_challenge uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select team_id from public.challenges where id = p_challenge
$$;

create or replace function private.spot_team(p_post uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select team_id from public.spot_posts where id = p_post
$$;

create or replace function private.is_conv_member(p_conv uuid, p_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.conversation_members where conversation_id = p_conv and user_id = p_user)
$$;

-- Can the current user post in this conversation right now?
create or replace function private.can_post_in(p_conv uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v uuid := auth.uid();
  c public.conversations%rowtype;
  m public.matches%rowtype;
begin
  if v is null or not private.is_verified_user() then return false; end if;
  select * into c from public.conversations where id = p_conv;
  if not found or not private.is_conv_member(p_conv, v) then return false; end if;
  if c.kind = 'team' then
    return exists (select 1 from public.teams where id = c.team_id and status = 'active');
  end if;
  select * into m from public.matches where id = c.match_id;
  if not found or m.status = 'cancelled' then return false; end if;
  -- blocked in either direction with any other member => cannot post
  return not exists (
    select 1 from public.conversation_members cm
     where cm.conversation_id = p_conv and cm.user_id <> v
       and private.is_blocked_between(v, cm.user_id));
end;
$$;

-- Safe cast helpers used by storage policies
create or replace function private.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from private.platform_admins where user_id = auth.uid())
$$;

-- Everything the policies/CHECKs call must be executable by the API roles.
grant execute on function
  private.is_clean_text(text, int, int),
  private.is_clean_opt(text, int),
  private.try_uuid(text),
  private.is_active_user(),
  private.is_verified_user(),
  private.is_blocked_between(uuid, uuid),
  private.team_role(uuid, uuid),
  private.is_team_member(uuid, uuid),
  private.is_team_admin(uuid, uuid),
  private.is_team_captain(uuid, uuid),
  private.can_see_profile(uuid),
  private.can_view_team(uuid),
  private.in_match(uuid, uuid),
  private.is_match_admin(uuid, uuid),
  private.can_view_challenge(uuid),
  private.challenge_team(uuid),
  private.spot_team(uuid),
  private.is_conv_member(uuid, uuid),
  private.can_post_in(uuid),
  private.is_platform_admin()
to authenticated, service_role;

-- ---------------------------------------------------------------------
-- Notifications (written only by server code)
-- ---------------------------------------------------------------------
create or replace function private.notify(p_user uuid, p_kind text, p_title text, p_body text, p_data jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare st public.user_settings%rowtype;
begin
  if p_user is null or p_user = auth.uid() then return; end if;
  if not exists (select 1 from public.profiles where id = p_user and status = 'active') then return; end if;
  -- respect the notification toggles from Settings (critical kinds such as results/cancellations always go through)
  select * into st from public.user_settings where user_id = p_user;
  if found then
    if p_kind in ('match_reminder') and not st.notify_reminders then return; end if;
    if p_kind in ('join_request', 'join_accepted', 'join_declined', 'spot_request', 'spot_accepted', 'spot_declined',
                  'challenge_request', 'request_declined', 'member_joined', 'team_invite', 'invite_accepted', 'invite_declined')
       and not st.notify_team_requests then return; end if;
  end if;
  insert into public.notifications(user_id, kind, title, body, data)
  values (p_user, p_kind, left(p_title, 120), left(coalesce(p_body, ''), 300), coalesce(p_data, '{}'::jsonb));
end;
$$;

create or replace function private.notify_team_admins(p_team uuid, p_kind text, p_title text, p_body text, p_data jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare r record;
begin
  for r in select user_id from public.team_members where team_id = p_team and role in ('captain', 'vice_captain') loop
    perform private.notify(r.user_id, p_kind, p_title, p_body, p_data);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------
-- New auth user -> profile (+ settings, stats). Display name is sanitised and
-- never derived from the email address (that would leak it publicly).
-- ---------------------------------------------------------------------
create or replace function private.clean_name(p_raw text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare v text;
begin
  v := btrim(regexp_replace(coalesce(p_raw, ''),
        '[\u0000-\u001F\u007F\u0080-\u009F‪-‮⁦-⁩﻿]', '', 'g'));
  v := left(v, 40);
  if char_length(v) < 2 then return 'Player ' || lpad((floor(random() * 10000))::int::text, 4, '0'); end if;
  return v;
end;
$$;

create or replace function private.auth_user_name(p_metadata jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(btrim(coalesce(
    nullif(btrim(p_metadata ->> 'full_name'), ''),
    nullif(btrim(p_metadata ->> 'name'), ''),
    nullif(btrim(p_metadata ->> 'display_name'), ''),
    nullif(btrim(concat_ws(' ',
      nullif(btrim(p_metadata ->> 'given_name'), ''),
      nullif(btrim(p_metadata ->> 'family_name'), '')
    )), '')
  )), '');
$$;
revoke all on function private.auth_user_name(jsonb) from public, anon, authenticated;

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_name text;
begin
  v_name := private.clean_name(coalesce(private.auth_user_name(new.raw_user_meta_data), ''));
  insert into public.profiles (id, display_name, email_verified, phone_verified)
  values (new.id, v_name, new.email_confirmed_at is not null, new.phone_confirmed_at is not null)
  on conflict (id) do nothing;
  insert into public.user_settings (user_id) values (new.id) on conflict do nothing;
  insert into public.player_stats (user_id) values (new.id) on conflict do nothing;
  return new;
end;
$$;

create or replace function private.sync_verification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles
     set email_verified = new.email_confirmed_at is not null,
         phone_verified = new.phone_confirmed_at is not null
   where id = new.id;
  return new;
end;
$$;

create or replace function private.record_verified_phone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_phone text;
begin
  if new.phone is null or new.phone_confirmed_at is null then return new; end if;
  v_phone := '+' || private.norm_phone(new.phone);
  if v_phone is null then return new; end if;
  insert into public.user_verified_phones (phone_e164, user_id, verified_at)
  values (v_phone, new.id, new.phone_confirmed_at)
  on conflict (phone_e164) do update
    set verified_at = excluded.verified_at
    where public.user_verified_phones.user_id = excluded.user_id;
  if not found then
    raise exception using errcode = '23505', message = 'phone_exists',
      detail = 'This phone number is already verified on another account.';
  end if;
  return new;
end;
$$;

create or replace function private.release_deleted_user_phones()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.user_verified_phones where user_id = old.id;
  return old;
end;
$$;

-- Anonymise (keep history: matches, ratings) when the auth user disappears.
create or replace function private.anonymize_user(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare r record; v_succ uuid;
begin
  -- teams: leave every team; a captain hands over to the vice-captain (or the
  -- longest-standing member); a captain who is alone closes the team.
  for r in select team_id, role from public.team_members where user_id = p_user loop
    delete from public.team_members where team_id = r.team_id and user_id = p_user;
    if r.role = 'captain' then
      select user_id into v_succ from public.team_members
       where team_id = r.team_id
       order by (role = 'vice_captain') desc, joined_at asc
       limit 1;
      if v_succ is null then
        update public.teams set status = 'deleted', deleted_at = now() where id = r.team_id;
      else
        update public.team_members set role = 'captain' where team_id = r.team_id and user_id = v_succ;
      end if;
    end if;
  end loop;
  update public.team_join_requests set status = 'cancelled', decided_at = now() where user_id = p_user and status = 'pending';
  update public.spot_requests set status = 'withdrawn' where user_id = p_user and status = 'pending';
  delete from public.match_players mp using public.matches m
   where mp.user_id = p_user and mp.match_id = m.id and m.status = 'scheduled' and m.starts_at > now();
  delete from public.device_tokens where user_id = p_user;
  update public.team_member_invites set status = 'cancelled' where invited_user = p_user and status = 'pending';
  delete from public.notifications where user_id = p_user;
  delete from public.player_sports where user_id = p_user;
  delete from public.profile_areas where user_id = p_user;
  delete from private.user_home where user_id = p_user;
  delete from public.user_settings where user_id = p_user;
  update public.messages set deleted_at = coalesce(deleted_at, now()) where sender_id = p_user;
  update public.profiles
     set display_name = 'Deleted player', avatar_path = null, bio = null,
         is_public = false, discoverable = false, status = 'deleted',
         email_verified = false, phone_verified = false
   where id = p_user;
end;
$$;

create or replace function private.handle_deleted_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.anonymize_user(old.id);
  return old;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();
create trigger on_auth_user_verified after update of email_confirmed_at, phone_confirmed_at on auth.users
  for each row execute function private.sync_verification();
create trigger record_verified_auth_phone after insert or update of phone, phone_confirmed_at on auth.users
  for each row execute function private.record_verified_phone();
create trigger on_auth_user_deleted after delete on auth.users
  for each row execute function private.handle_deleted_user();
create trigger release_deleted_auth_user_phones after delete on auth.users
  for each row execute function private.release_deleted_user_phones();

-- ---------------------------------------------------------------------
-- Chat membership follows team / match membership (no client writes)
-- ---------------------------------------------------------------------
create or replace function private.sync_match_conv(p_match uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_conv uuid; m public.matches%rowtype;
begin
  select * into m from public.matches where id = p_match;
  if not found then return; end if;
  select id into v_conv from public.conversations where match_id = p_match;
  if v_conv is null then return; end if;
  delete from public.conversation_members cm
   where cm.conversation_id = v_conv
     and cm.user_id not in (select user_id from public.team_members
                             where team_id in (m.team_a, m.team_b) and role in ('captain', 'vice_captain'));
  insert into public.conversation_members (conversation_id, user_id)
  select v_conv, user_id from public.team_members
   where team_id in (m.team_a, m.team_b) and role in ('captain', 'vice_captain')
  on conflict do nothing;
end;
$$;

create or replace function private.on_team_member_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_team uuid; v_user uuid; v_conv uuid; r record;
begin
  v_team := coalesce(new.team_id, old.team_id);
  v_user := coalesce(new.user_id, old.user_id);
  select id into v_conv from public.conversations where team_id = v_team;
  if tg_op = 'INSERT' and v_conv is not null then
    insert into public.conversation_members (conversation_id, user_id) values (v_conv, v_user) on conflict do nothing;
  elsif tg_op = 'DELETE' and v_conv is not null then
    delete from public.conversation_members where conversation_id = v_conv and user_id = v_user;
  end if;
  -- captains/vices changed -> refresh the match chats of this team
  for r in select id from public.matches
            where (team_a = v_team or team_b = v_team) and status in ('scheduled', 'awaiting_result') loop
    perform private.sync_match_conv(r.id);
  end loop;
  return coalesce(new, old);
end;
$$;

create trigger team_member_change after insert or update of role or delete on public.team_members
  for each row execute function private.on_team_member_change();

-- ---------------------------------------------------------------------
-- Guard rails on direct inserts (RLS lets clients insert only these)
-- ---------------------------------------------------------------------
create or replace function private.before_message_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.body := btrim(new.body);
  if not private.is_clean_text(new.body, 1, 2000) then perform private.fail('validation', 400); end if;
  perform private.rate_limit('send_message', 30, interval '1 minute');
  perform private.rate_limit('send_message_day', 1500, interval '1 day');
  return new;
end;
$$;
create trigger messages_before_insert before insert on public.messages
  for each row execute function private.before_message_insert();

-- blocks / grounds / player_sports: cap volume
create or replace function private.before_ground_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.rate_limit('add_ground', 5, interval '1 day');
  new.verified := false;
  new.created_by := auth.uid();
  new.name := btrim(new.name);
  return new;
end;
$$;
create trigger grounds_before_insert before insert on public.grounds
  for each row execute function private.before_ground_insert();

create or replace function private.before_block_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.rate_limit('block_user', 50, interval '1 day');
  return new;
end;
$$;
create trigger blocks_before_insert before insert on public.blocks
  for each row execute function private.before_block_insert();

-- ===== 20260101000004_rls.sql =====
-- =====================================================================
-- NSL - 0004 row level security + table grants
-- Rule: anon gets NOTHING. authenticated gets column-limited SELECT and a
-- handful of safe direct writes. Everything else is an RPC (0005).
-- =====================================================================

do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- ---------------- sports (read-only catalogue) ----------------
grant select on public.sports to authenticated;
create policy sports_read on public.sports for select to authenticated using (true);

-- ---------------- profiles ----------------
grant select on public.profiles to authenticated;
grant update (display_name, avatar_path, bio, is_public, discoverable) on public.profiles to authenticated;
create policy profiles_read on public.profiles for select to authenticated
  using (private.can_see_profile(id));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid() and status = 'active')
  with check (id = auth.uid() and status = 'active');

alter table public.user_verified_phones enable row level security;
revoke all on table public.user_verified_phones from public, anon, authenticated;
grant select on table public.user_verified_phones to authenticated;
create policy user_verified_phones_read_own on public.user_verified_phones for select to authenticated
  using (user_id = auth.uid());

-- coarse area label (exact home coordinates live in private.user_home)
grant select on public.profile_areas to authenticated;
grant insert (user_id, area_label, show_area), update (area_label, show_area), delete on public.profile_areas to authenticated;
create policy areas_read on public.profile_areas for select to authenticated
  using (user_id = auth.uid() or (show_area and private.can_see_profile(user_id)));
create policy areas_insert on public.profile_areas for insert to authenticated
  with check (user_id = auth.uid() and private.is_active_user());
create policy areas_update on public.profile_areas for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy areas_delete on public.profile_areas for delete to authenticated
  using (user_id = auth.uid());

grant select on public.user_settings to authenticated;
grant update (language, notify_push, notify_reminders, notify_team_requests, notify_chat) on public.user_settings to authenticated;
create policy settings_read on public.user_settings for select to authenticated using (user_id = auth.uid());
create policy settings_update on public.user_settings for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select on public.player_sports to authenticated;
grant insert (user_id, sport_id, skill, position), update (skill, position), delete on public.player_sports to authenticated;
create policy psports_read on public.player_sports for select to authenticated
  using (private.can_see_profile(user_id));
create policy psports_insert on public.player_sports for insert to authenticated
  with check (user_id = auth.uid() and private.is_active_user());
create policy psports_update on public.player_sports for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy psports_delete on public.player_sports for delete to authenticated
  using (user_id = auth.uid());

grant select on public.player_stats to authenticated;
create policy pstats_read on public.player_stats for select to authenticated
  using (private.can_see_profile(user_id));

-- ---------------- grounds ----------------
grant select (id, name, area_label, lat, lng, verified, created_at, created_by) on public.grounds to authenticated;
grant insert (name, area_label, lat, lng) on public.grounds to authenticated;
create policy grounds_read on public.grounds for select to authenticated
  using (verified or created_by = auth.uid());
create policy grounds_insert on public.grounds for insert to authenticated
  with check (created_by = auth.uid() and verified = false and private.is_verified_user());

-- ---------------- teams ----------------
grant select on public.teams to authenticated;
create policy teams_read on public.teams for select to authenticated
  using (private.can_view_team(id));

grant select on public.team_members to authenticated;
create policy members_read on public.team_members for select to authenticated
  using (private.can_view_team(team_id));

grant select on public.team_stats to authenticated;
create policy tstats_read on public.team_stats for select to authenticated
  using (private.can_view_team(team_id));

grant select on public.team_join_requests to authenticated;
create policy jreq_read on public.team_join_requests for select to authenticated
  using (user_id = auth.uid() or private.is_team_admin(team_id));

grant select (id, team_id, created_by, expires_at, max_uses, uses, revoked, created_at) on public.team_invites to authenticated;
create policy invites_read on public.team_invites for select to authenticated
  using (private.is_team_admin(team_id));

-- ---------------- challenges & matches ----------------
grant select on public.challenges to authenticated;
create policy challenges_read on public.challenges for select to authenticated
  using (private.can_view_challenge(id));

grant select on public.challenge_requests to authenticated;
create policy creq_read on public.challenge_requests for select to authenticated
  using (private.is_team_admin(team_id) or private.is_team_admin(private.challenge_team(challenge_id)));

grant select on public.matches to authenticated;
create policy matches_read on public.matches for select to authenticated
  using (private.in_match(id));

grant select on public.match_players to authenticated;
create policy mplayers_read on public.match_players for select to authenticated
  using (private.in_match(match_id));

grant select on public.match_time_proposals to authenticated;
create policy mtime_read on public.match_time_proposals for select to authenticated
  using (private.is_match_admin(match_id));

grant select on public.spot_posts to authenticated;
create policy spots_read on public.spot_posts for select to authenticated
  using ((status = 'open' and starts_at > now() and private.can_view_team(team_id))
         or private.is_team_admin(team_id));

grant select on public.spot_requests to authenticated;
create policy sreq_read on public.spot_requests for select to authenticated
  using (user_id = auth.uid() or private.is_team_admin(private.spot_team(spot_post_id)));

grant select on public.match_results to authenticated;
create policy results_read on public.match_results for select to authenticated
  using (private.in_match(match_id));

-- ---------------- ratings ----------------
grant select on public.player_ratings to authenticated;
create policy pratings_read on public.player_ratings for select to authenticated
  using (rater_id = auth.uid() or ratee_id = auth.uid()
         or (not hidden and private.can_see_profile(ratee_id)));

grant select on public.team_ratings to authenticated;
create policy tratings_read on public.team_ratings for select to authenticated
  using (rater_id = auth.uid() or (not hidden and private.can_view_team(team_id)));

-- ---------------- team posts ----------------
grant select on public.team_posts to authenticated;
create policy posts_read on public.team_posts for select to authenticated
  using (deleted_at is null and private.can_view_team(team_id));

grant select on public.team_post_likes to authenticated;
create policy likes_read on public.team_post_likes for select to authenticated
  using (user_id = auth.uid());

-- ---------------- chat ----------------
grant select on public.conversations to authenticated;
create policy conv_read on public.conversations for select to authenticated
  using (private.is_conv_member(id));

grant select on public.conversation_members to authenticated;
create policy convm_read on public.conversation_members for select to authenticated
  using (user_id = auth.uid());

grant select on public.messages to authenticated;
grant insert (conversation_id, body, sender_id) on public.messages to authenticated;
create policy messages_read on public.messages for select to authenticated
  using (deleted_at is null and private.is_conv_member(conversation_id));
create policy messages_insert on public.messages for insert to authenticated
  with check (sender_id = auth.uid() and private.can_post_in(conversation_id));

-- ---------------- notifications ----------------
grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
create policy notif_read on public.notifications for select to authenticated using (user_id = auth.uid());
create policy notif_update on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notif_delete on public.notifications for delete to authenticated using (user_id = auth.uid());

-- device_tokens: no direct access at all (RPC only)

-- ---------------- safety ----------------
grant select, delete on public.blocks to authenticated;
grant insert (blocker_id, blocked_id) on public.blocks to authenticated;
create policy blocks_read on public.blocks for select to authenticated using (blocker_id = auth.uid());
create policy blocks_insert on public.blocks for insert to authenticated
  with check (blocker_id = auth.uid() and private.is_verified_user());
create policy blocks_delete on public.blocks for delete to authenticated using (blocker_id = auth.uid());

grant select on public.reports to authenticated;
grant insert (target_type, target_id, reason, details, reporter_id) on public.reports to authenticated;
create policy reports_read on public.reports for select to authenticated
  using (reporter_id = auth.uid() or private.is_platform_admin());
create policy reports_insert on public.reports for insert to authenticated
  with check (reporter_id = auth.uid() and private.is_verified_user());

create or replace function private.before_report_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.rate_limit('report', 10, interval '1 day');
  return new;
end;
$$;
create trigger reports_before_insert before insert on public.reports
  for each row execute function private.before_report_insert();

-- ===== 20260101000005_rpc_part1.sql =====
-- =====================================================================
-- NSL - 0005a RPC: profile, teams, join requests, invites
-- Every function: SECURITY DEFINER, search_path = '', validates input,
-- checks the caller's role itself, locks rows it changes, audits sensitive
-- actions, returns stable error codes (see private.fail).
-- =====================================================================

-- ---------- internal helpers ----------
create or replace function private.admin_team_in_match(p_match uuid, p_user uuid)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_teams uuid[];
begin
  select array_agg(distinct tm.team_id) into v_teams
    from public.matches m
    join public.team_members tm on tm.team_id in (m.team_a, m.team_b)
   where m.id = p_match and tm.user_id = p_user and tm.role in ('captain', 'vice_captain');
  if v_teams is null then return null; end if;
  if cardinality(v_teams) > 1 then perform private.fail('conflict', 409); end if;
  return v_teams[1];
end;
$$;

create or replace function private.has_overlap(p_team uuid, p_start timestamptz, p_exclude_match uuid default null)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.matches m
     where (m.team_a = p_team or m.team_b = p_team)
       and m.status in ('scheduled', 'awaiting_result')
       and m.starts_at between p_start - interval '3 hours' and p_start + interval '3 hours'
       and (p_exclude_match is null or m.id <> p_exclude_match))
$$;

create or replace function private.team_member_count(p_team uuid)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::int from public.team_members where team_id = p_team
$$;

-- remove a user from the lineup of upcoming matches of a team
create or replace function private.drop_from_upcoming_lineups(p_team uuid, p_user uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.match_players mp
   using public.matches m
   where mp.match_id = m.id and mp.user_id = p_user and mp.team_id = p_team
     and m.status = 'scheduled' and m.starts_at > now();
$$;

-- ---------------------------------------------------------------------
-- Profile
-- ---------------------------------------------------------------------
create or replace function public.set_home_location(p_lat numeric, p_lng numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user();
begin
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    perform private.fail('validation', 400);
  end if;
  perform private.rate_limit('set_home', 30, interval '1 day');
  -- rounded to ~1 km on purpose: we never store a precise home address
  insert into private.user_home (user_id, lat, lng) values (v_uid, round(p_lat, 2), round(p_lng, 2))
  on conflict (user_id) do update set lat = excluded.lat, lng = excluded.lng;
end;
$$;

create or replace function public.get_my_home()
returns table (lat numeric, lng numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user();
begin
  return query select h.lat, h.lng from private.user_home h where h.user_id = v_uid;
end;
$$;

create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user();
begin
  perform private.audit('account_delete', 'profile', v_uid::text);
  perform private.anonymize_user(v_uid);
end;
$$;

-- ---------------------------------------------------------------------
-- Teams
-- ---------------------------------------------------------------------
create or replace function public.create_team(
  p_name text, p_sport_id smallint, p_home_area text, p_about text,
  p_team_size smallint, p_is_public boolean default true,
  p_home_lat numeric default null, p_home_lng numeric default null,
  p_skill text default 'intermediate', p_home_ground text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := private.require_user(true);
  v_name  text := private.v_text(p_name, 3, 40);
  v_area  text := private.v_text(p_home_area, 2, 60);
  v_about text := private.v_opt_text(p_about, 280);
  v_ground text := private.v_opt_text(p_home_ground, 80);
  v_sport public.sports%rowtype;
  v_id    uuid;
  v_conv  uuid;
begin
  perform private.rate_limit('create_team', 3, interval '1 day');
  if p_skill is null or p_skill not in ('beginner', 'intermediate', 'pro') then perform private.fail('validation', 400); end if;
  select * into v_sport from public.sports where id = p_sport_id;
  if not found then perform private.fail('validation', 400); end if;
  if p_team_size is null or p_team_size < v_sport.min_team_size or p_team_size > v_sport.max_team_size then
    perform private.fail('validation', 400);
  end if;
  if (p_home_lat is not null and p_home_lat not between -90 and 90)
     or (p_home_lng is not null and p_home_lng not between -180 and 180)
     or ((p_home_lat is null) <> (p_home_lng is null)) then
    perform private.fail('validation', 400);
  end if;
  if (select count(*) from public.team_members tm join public.teams t on t.id = tm.team_id
       where tm.user_id = v_uid and tm.role = 'captain' and t.status = 'active') >= 5 then
    perform private.fail('limit_reached', 409);
  end if;

  begin
    insert into public.teams (name, sport_id, home_area, home_lat, home_lng, about, team_size, is_public, created_by, skill, home_ground)
    values (v_name, p_sport_id, v_area, round(p_home_lat, 2), round(p_home_lng, 2), v_about, p_team_size, coalesce(p_is_public, true), v_uid, p_skill, v_ground)
    returning id into v_id;
  exception when unique_violation then
    perform private.fail('name_taken', 409);
  end;

  insert into public.conversations (kind, team_id) values ('team', v_id) returning id into v_conv;
  insert into public.team_stats (team_id) values (v_id);
  insert into public.team_members (team_id, user_id, role) values (v_id, v_uid, 'captain');  -- trigger adds chat member
  perform private.audit('team_create', 'team', v_id::text);
  return v_id;
end;
$$;

create or replace function public.update_team(
  p_team_id uuid, p_name text, p_home_area text, p_about text,
  p_team_size smallint, p_is_public boolean,
  p_logo_path text default null, p_home_lat numeric default null, p_home_lng numeric default null,
  p_skill text default null, p_home_ground text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := private.require_user(true);
  v_name  text := private.v_text(p_name, 3, 40);
  v_area  text := private.v_text(p_home_area, 2, 60);
  v_about text := private.v_opt_text(p_about, 280);
  v_ground text := private.v_opt_text(p_home_ground, 80);
  t       public.teams%rowtype;
  v_sport public.sports%rowtype;
begin
  perform private.rate_limit('update_team', 30, interval '1 day');
  select * into t from public.teams where id = p_team_id and status = 'active' for update;
  if not found then perform private.fail('not_found', 404); end if;
  if not private.is_team_captain(p_team_id, v_uid) then perform private.fail('forbidden', 403); end if;
  select * into v_sport from public.sports where id = t.sport_id;
  if p_skill is not null and p_skill not in ('beginner', 'intermediate', 'pro') then perform private.fail('validation', 400); end if;
  if p_team_size is null or p_team_size < v_sport.min_team_size or p_team_size > v_sport.max_team_size
     or p_team_size < private.team_member_count(p_team_id) then
    perform private.fail('validation', 400);
  end if;
  if p_logo_path is not null and not (
       p_logo_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}\.(jpg|jpeg|png|webp)$'
       and split_part(p_logo_path, '/', 1) = p_team_id::text) then
    perform private.fail('validation', 400);
  end if;
  if (p_home_lat is not null and p_home_lat not between -90 and 90)
     or (p_home_lng is not null and p_home_lng not between -180 and 180)
     or ((p_home_lat is null) <> (p_home_lng is null)) then
    perform private.fail('validation', 400);
  end if;
  begin
    update public.teams
       set name = v_name, home_area = v_area, about = v_about, team_size = p_team_size,
           is_public = coalesce(p_is_public, is_public),
           logo_path = coalesce(p_logo_path, logo_path),
           home_lat = coalesce(round(p_home_lat, 2), home_lat),
           home_lng = coalesce(round(p_home_lng, 2), home_lng),
           skill = coalesce(p_skill, skill),
           home_ground = case when p_home_ground is null then home_ground else v_ground end
     where id = p_team_id;
  exception when unique_violation then
    perform private.fail('name_taken', 409);
  end;
  perform private.audit('team_update', 'team', p_team_id::text);
end;
$$;

create or replace function public.delete_team(p_team_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user(true); t public.teams%rowtype; r record;
begin
  select * into t from public.teams where id = p_team_id and status = 'active' for update;
  if not found then perform private.fail('not_found', 404); end if;
  if not private.is_team_captain(p_team_id, v_uid) then perform private.fail('forbidden', 403); end if;
  if exists (select 1 from public.matches
              where (team_a = p_team_id or team_b = p_team_id) and status in ('scheduled', 'awaiting_result')) then
    perform private.fail('has_active_matches', 409);
  end if;
  update public.challenges set status = 'cancelled' where team_id = p_team_id and status = 'open';
  update public.challenge_requests set status = 'withdrawn', decided_at = now()
   where team_id = p_team_id and status = 'pending';
  update public.team_join_requests set status = 'cancelled', decided_at = now()
   where team_id = p_team_id and status = 'pending';
  update public.spot_posts set status = 'closed' where team_id = p_team_id and status = 'open';
  update public.team_invites set revoked = true where team_id = p_team_id;
  update public.teams set status = 'deleted', deleted_at = now() where id = p_team_id;
  for r in select user_id from public.team_members where team_id = p_team_id and user_id <> v_uid loop
    perform private.notify(r.user_id, 'team_deleted', 'Team deleted', t.name || ' was deleted by its captain.',
                           jsonb_build_object('team_id', p_team_id));
  end loop;
  perform private.audit('team_delete', 'team', p_team_id::text, jsonb_build_object('name', t.name));
end;
$$;

create or replace function public.transfer_captain(p_team_id uuid, p_new_captain uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user(true); t public.teams%rowtype;
begin
  select * into t from public.teams where id = p_team_id and status = 'active' for update;
  if not found then perform private.fail('not_found', 404); end if;
  if not private.is_team_captain(p_team_id, v_uid) then perform private.fail('forbidden', 403); end if;
  if p_new_captain is null or p_new_captain = v_uid or not private.is_team_member(p_team_id, p_new_captain) then
    perform private.fail('validation', 400);
  end if;
  if not exists (select 1 from public.profiles where id = p_new_captain and status = 'active'
                 and (email_verified or phone_verified)) then
    perform private.fail('validation', 400);
  end if;
  update public.team_members set role = 'player' where team_id = p_team_id and user_id = v_uid;
  update public.team_members set role = 'captain' where team_id = p_team_id and user_id = p_new_captain;
  update public.teams set created_by = p_new_captain where id = p_team_id;
  perform private.notify(p_new_captain, 'captain_assigned', 'You are the captain', 'You are now captain of ' || t.name || '.',
                         jsonb_build_object('team_id', p_team_id));
  perform private.audit('captain_transfer', 'team', p_team_id::text, jsonb_build_object('to', p_new_captain));
end;
$$;

create or replace function public.set_vice_captain(p_team_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user(true); t public.teams%rowtype;
begin
  select * into t from public.teams where id = p_team_id and status = 'active' for update;
  if not found then perform private.fail('not_found', 404); end if;
  if not private.is_team_captain(p_team_id, v_uid) then perform private.fail('forbidden', 403); end if;
  update public.team_members set role = 'player' where team_id = p_team_id and role = 'vice_captain';
  if p_user_id is not null then
    if p_user_id = v_uid or not private.is_team_member(p_team_id, p_user_id) then
      perform private.fail('validation', 400);
    end if;
    update public.team_members set role = 'vice_captain' where team_id = p_team_id and user_id = p_user_id;
    perform private.notify(p_user_id, 'vice_assigned', 'You are vice-captain', 'You can now manage ' || t.name || ' with the captain.',
                           jsonb_build_object('team_id', p_team_id));
  end if;
  perform private.audit('vice_set', 'team', p_team_id::text, jsonb_build_object('user', p_user_id));
end;
$$;

create or replace function public.set_member_position(p_team_id uuid, p_user_id uuid, p_position text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user(true); v_pos text := private.v_opt_text(p_position, 30);
begin
  if not private.is_team_admin(p_team_id, v_uid) then perform private.fail('forbidden', 403); end if;
  update public.team_members set position = v_pos where team_id = p_team_id and user_id = p_user_id;
  if not found then perform private.fail('not_found', 404); end if;
end;
$$;

create or replace function public.remove_member(p_team_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user(true); t public.teams%rowtype;
begin
  select * into t from public.teams where id = p_team_id and status = 'active' for update;
  if not found then perform private.fail('not_found', 404); end if;
  if not private.is_team_captain(p_team_id, v_uid) then perform private.fail('forbidden', 403); end if;
  if p_user_id = v_uid then perform private.fail('validation', 400); end if;
  if not private.is_team_member(p_team_id, p_user_id) then perform private.fail('not_found', 404); end if;
  perform private.drop_from_upcoming_lineups(p_team_id, p_user_id);
  delete from public.team_members where team_id = p_team_id and user_id = p_user_id;
  perform private.notify(p_user_id, 'removed_from_team', 'Removed from team', 'You were removed from ' || t.name || '.',
                         jsonb_build_object('team_id', p_team_id));
  perform private.audit('member_remove', 'team', p_team_id::text, jsonb_build_object('user', p_user_id));
end;
$$;

create or replace function public.leave_team(p_team_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user();
begin
  if not private.is_team_member(p_team_id, v_uid) then perform private.fail('not_found', 404); end if;
  if private.is_team_captain(p_team_id, v_uid) then perform private.fail('transfer_captain_first', 409); end if;
  perform private.drop_from_upcoming_lineups(p_team_id, v_uid);
  delete from public.team_members where team_id = p_team_id and user_id = v_uid;
  perform private.audit('team_leave', 'team', p_team_id::text);
end;
$$;

-- ---------------------------------------------------------------------
-- Join requests
-- ---------------------------------------------------------------------
create or replace function public.request_to_join_team(p_team_id uuid, p_message text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  v_msg text := private.v_opt_text(p_message, 200);
  t public.teams%rowtype;
  v_id uuid;
begin
  perform private.rate_limit('join_request', 20, interval '1 day');
  select * into t from public.teams where id = p_team_id and status = 'active' and is_public;
  if not found then perform private.fail('not_found', 404); end if;
  if private.is_team_member(p_team_id, v_uid) then perform private.fail('already_member', 409); end if;
  if private.is_blocked_between(v_uid, t.created_by) then perform private.fail('not_found', 404); end if;
  if private.team_member_count(p_team_id) >= t.team_size then perform private.fail('team_full', 409); end if;
  begin
    insert into public.team_join_requests (team_id, user_id, message) values (p_team_id, v_uid, v_msg) returning id into v_id;
  exception when unique_violation then
    perform private.fail('already_requested', 409);
  end;
  perform private.notify_team_admins(p_team_id, 'join_request', 'New join request', 'Someone wants to join ' || t.name || '.',
                                     jsonb_build_object('team_id', p_team_id, 'request_id', v_id));
  return v_id;
end;
$$;

create or replace function public.cancel_join_request(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user();
begin
  update public.team_join_requests set status = 'cancelled', decided_at = now()
   where id = p_request_id and user_id = v_uid and status = 'pending';
  if not found then perform private.fail('not_found', 404); end if;
end;
$$;

create or replace function public.decide_join_request(p_request_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  r public.team_join_requests%rowtype;
  t public.teams%rowtype;
begin
  select * into r from public.team_join_requests where id = p_request_id for update;
  if not found then perform private.fail('not_found', 404); end if;
  if not private.is_team_admin(r.team_id, v_uid) then perform private.fail('forbidden', 403); end if;
  if r.status <> 'pending' then perform private.fail('invalid_state', 409); end if;
  select * into t from public.teams where id = r.team_id and status = 'active' for update;
  if not found then perform private.fail('not_found', 404); end if;
  if p_accept then
    if private.team_member_count(r.team_id) >= t.team_size then perform private.fail('team_full', 409); end if;
    if not exists (select 1 from public.profiles where id = r.user_id and status = 'active') then
      perform private.fail('not_found', 404);
    end if;
    insert into public.team_members (team_id, user_id, role) values (r.team_id, r.user_id, 'player')
    on conflict do nothing;
  end if;
  update public.team_join_requests
     set status = case when p_accept then 'accepted' else 'declined' end, decided_by = v_uid, decided_at = now()
   where id = p_request_id;
  perform private.notify(r.user_id,
    case when p_accept then 'join_accepted' else 'join_declined' end,
    case when p_accept then 'Request accepted' else 'Request declined' end,
    case when p_accept then 'You joined ' || t.name || '.' else t.name || ' declined your request.' end,
    jsonb_build_object('team_id', r.team_id));
  perform private.audit('join_decide', 'team', r.team_id::text, jsonb_build_object('user', r.user_id, 'accepted', p_accept));
end;
$$;

-- ---------------------------------------------------------------------
-- Invite links (the code is shown once; only its SHA-256 is stored)
-- ---------------------------------------------------------------------
create or replace function public.create_team_invite(p_team_id uuid, p_ttl_hours int default 72, p_max_uses int default 10)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := private.require_user(true);
  v_code text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if not private.is_team_admin(p_team_id, v_uid) then perform private.fail('forbidden', 403); end if;
  if not exists (select 1 from public.teams where id = p_team_id and status = 'active') then
    perform private.fail('not_found', 404);
  end if;
  if p_ttl_hours is null or p_ttl_hours not between 1 and 168 or p_max_uses is null or p_max_uses not between 1 and 50 then
    perform private.fail('validation', 400);
  end if;
  perform private.rate_limit('create_invite', 20, interval '1 day');
  insert into public.team_invites (team_id, created_by, code_hash, expires_at, max_uses)
  values (p_team_id, v_uid, sha256(convert_to(v_code, 'UTF8')), now() + make_interval(hours => p_ttl_hours), p_max_uses);
  return v_code;
end;
$$;

create or replace function public.revoke_team_invite(p_invite_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user(); i public.team_invites%rowtype;
begin
  select * into i from public.team_invites where id = p_invite_id;
  if not found or not private.is_team_admin(i.team_id, v_uid) then perform private.fail('not_found', 404); end if;
  update public.team_invites set revoked = true where id = p_invite_id;
end;
$$;

create or replace function public.accept_team_invite(p_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  i public.team_invites%rowtype;
  t public.teams%rowtype;
begin
  -- counted before the lookup so failed guesses are throttled too
  perform private.rate_limit('accept_invite', 10, interval '1 hour');
  -- NOTE: unknown codes RETURN NULL instead of raising. A raise would roll the transaction back
  -- and erase the rate-limit counter above, letting an attacker guess for free.
  if p_code is null or p_code !~ '^[0-9a-f]{64}$' then return null; end if;
  select * into i from public.team_invites
   where code_hash = sha256(convert_to(p_code, 'UTF8'))
     and not revoked and expires_at > now() and uses < max_uses
   for update;
  if not found then return null; end if;
  select * into t from public.teams where id = i.team_id and status = 'active' for update;
  if not found then return null; end if;
  if private.is_blocked_between(v_uid, t.created_by) then return null; end if;
  if private.is_team_member(t.id, v_uid) then perform private.fail('already_member', 409); end if;
  if private.team_member_count(t.id) >= t.team_size then perform private.fail('team_full', 409); end if;
  insert into public.team_members (team_id, user_id, role) values (t.id, v_uid, 'player');
  update public.team_invites set uses = uses + 1 where id = i.id;
  update public.team_join_requests set status = 'accepted', decided_at = now()
   where team_id = t.id and user_id = v_uid and status = 'pending';
  perform private.notify_team_admins(t.id, 'member_joined', 'New member', 'A player joined ' || t.name || ' with an invite link.',
                                     jsonb_build_object('team_id', t.id));
  return t.id;
end;
$$;

-- ===== 20260101000006_rpc_part2.sql =====
-- =====================================================================
-- NSL - 0006 RPC: challenges, matches, results, ratings
-- =====================================================================

-- ---------- stats application (only called from locked, state-checked RPCs) ----------
create or replace function private.apply_result(p_match uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare m public.matches%rowtype; r public.match_results%rowtype;
begin
  select * into m from public.matches where id = p_match for update;
  select * into r from public.match_results where match_id = p_match;
  if m.status = 'completed' or r.winner = 'no_result' then
    update public.matches set status = 'completed', completed_at = coalesce(completed_at, now()) where id = p_match;
    return;
  end if;
  update public.matches set status = 'completed', completed_at = now() where id = p_match;

  update public.team_stats set played = played + 1,
    won  = won  + (case when r.winner = 'team_a' then 1 else 0 end),
    lost = lost + (case when r.winner = 'team_b' then 1 else 0 end),
    draw = draw + (case when r.winner = 'draw'   then 1 else 0 end)
   where team_id = m.team_a;
  update public.team_stats set played = played + 1,
    won  = won  + (case when r.winner = 'team_b' then 1 else 0 end),
    lost = lost + (case when r.winner = 'team_a' then 1 else 0 end),
    draw = draw + (case when r.winner = 'draw'   then 1 else 0 end)
   where team_id = m.team_b;

  update public.player_stats ps set
    matches_played = ps.matches_played + 1,
    wins   = ps.wins   + (case when (r.winner = 'team_a' and mp.team_id = m.team_a) or (r.winner = 'team_b' and mp.team_id = m.team_b) then 1 else 0 end),
    losses = ps.losses + (case when (r.winner = 'team_a' and mp.team_id = m.team_b) or (r.winner = 'team_b' and mp.team_id = m.team_a) then 1 else 0 end),
    draws  = ps.draws  + (case when r.winner = 'draw' then 1 else 0 end)
   from public.match_players mp
   where mp.match_id = p_match and ps.user_id = mp.user_id;

  insert into public.notifications (user_id, kind, title, body, data)
  select distinct mp.user_id, 'match_completed', 'Match completed', 'You can now rate players and the opponent.',
         jsonb_build_object('match_id', p_match)
    from public.match_players mp where mp.match_id = p_match
     and exists (select 1 from public.profiles p where p.id = mp.user_id and p.status = 'active');
end;
$$;

-- ---------------------------------------------------------------------
-- Challenges
-- ---------------------------------------------------------------------
create or replace function public.create_challenge(
  p_team_id uuid, p_ground_id uuid, p_ground_name text, p_lat numeric, p_lng numeric,
  p_starts_at timestamptz, p_players_per_side smallint, p_skill text, p_notes text default null,
  p_format text default null, p_league_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := private.require_user(true);
  v_notes text := private.v_opt_text(p_notes, 200);
  v_format text := private.v_opt_text(p_format, 40);
  t public.teams%rowtype;
  g public.grounds%rowtype;
  lg public.leagues%rowtype;
  v_name text; v_lat numeric; v_lng numeric; v_id uuid;
begin
  perform private.rate_limit('create_challenge', 20, interval '1 day');
  select * into t from public.teams where id = p_team_id and status = 'active';
  if not found or not private.is_team_admin(p_team_id, v_uid) then perform private.fail('forbidden', 403); end if;
  if p_starts_at is null or p_starts_at < now() + interval '1 hour' or p_starts_at > now() + interval '90 days' then
    perform private.fail('validation', 400);
  end if;
  if p_skill is null or p_skill not in ('beginner', 'intermediate', 'pro')
     or p_players_per_side is null or p_players_per_side not between 2 and 22 then
    perform private.fail('validation', 400);
  end if;
  if p_ground_id is not null then
    select * into g from public.grounds where id = p_ground_id and (verified or created_by = v_uid);
    if not found then perform private.fail('validation', 400); end if;
    v_name := g.name; v_lat := g.lat; v_lng := g.lng;
  else
    v_name := private.v_text(p_ground_name, 2, 80);
    if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
      perform private.fail('validation', 400);
    end if;
    v_lat := p_lat; v_lng := p_lng;
  end if;
  if p_league_id is not null then
    select * into lg from public.leagues where id = p_league_id and status in ('upcoming', 'active');
    if not found or lg.sport_id <> t.sport_id
       or not exists (select 1 from public.league_teams where league_id = p_league_id and team_id = p_team_id)
       or p_starts_at::date < lg.starts_on or p_starts_at::date > lg.ends_on then
      perform private.fail('validation', 400);
    end if;
  end if;
  if (select count(*) from public.challenges where team_id = p_team_id and status = 'open') >= 5 then
    perform private.fail('limit_reached', 409);
  end if;
  if private.has_overlap(p_team_id, p_starts_at) then perform private.fail('time_conflict', 409); end if;
  insert into public.challenges (team_id, created_by, sport_id, ground_id, ground_name, lat, lng, starts_at,
                                 players_per_side, skill, notes, format, league_id)
  values (p_team_id, v_uid, t.sport_id, p_ground_id, v_name, round(v_lat, 5), round(v_lng, 5), p_starts_at,
          p_players_per_side, p_skill, v_notes, v_format, p_league_id)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.cancel_challenge(p_challenge_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user(true); c public.challenges%rowtype; r record;
begin
  select * into c from public.challenges where id = p_challenge_id for update;
  if not found or not private.is_team_admin(c.team_id, v_uid) then perform private.fail('not_found', 404); end if;
  if c.status <> 'open' then perform private.fail('invalid_state', 409); end if;
  update public.challenges set status = 'cancelled' where id = c.id;
  for r in update public.challenge_requests set status = 'declined', decided_at = now()
            where challenge_id = c.id and status = 'pending' returning team_id loop
    perform private.notify_team_admins(r.team_id, 'challenge_cancelled', 'Challenge cancelled',
                                       'A challenge you requested was cancelled.', jsonb_build_object('challenge_id', c.id));
  end loop;
end;
$$;

create or replace function public.request_challenge(p_challenge_id uuid, p_team_id uuid, p_message text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  v_msg text := private.v_opt_text(p_message, 200);
  c public.challenges%rowtype; t public.teams%rowtype; v_id uuid;
begin
  perform private.rate_limit('challenge_request', 30, interval '1 day');
  if not private.is_team_admin(p_team_id, v_uid) then perform private.fail('forbidden', 403); end if;
  select * into t from public.teams where id = p_team_id and status = 'active';
  if not found then perform private.fail('not_found', 404); end if;
  select * into c from public.challenges where id = p_challenge_id and status = 'open' for share;
  if not found or c.starts_at < now() + interval '30 minutes' then perform private.fail('not_found', 404); end if;
  if c.team_id = p_team_id or c.sport_id <> t.sport_id then perform private.fail('validation', 400); end if;
  if c.league_id is not null and not exists (select 1 from public.league_teams where league_id = c.league_id and team_id = p_team_id) then
    perform private.fail('not_in_league', 403);
  end if;
  if private.is_blocked_between(v_uid, c.created_by) then perform private.fail('not_found', 404); end if;
  if private.has_overlap(p_team_id, c.starts_at) then perform private.fail('time_conflict', 409); end if;
  begin
    insert into public.challenge_requests (challenge_id, team_id, requested_by, message)
    values (c.id, p_team_id, v_uid, v_msg) returning id into v_id;
  exception when unique_violation then
    perform private.fail('already_requested', 409);
  end;
  perform private.notify_team_admins(c.team_id, 'challenge_request', 'New match request',
                                     t.name || ' wants to play your challenge.',
                                     jsonb_build_object('challenge_id', c.id, 'request_id', v_id));
  return v_id;
end;
$$;

create or replace function public.withdraw_challenge_request(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user(); r public.challenge_requests%rowtype;
begin
  select * into r from public.challenge_requests where id = p_request_id for update;
  if not found or not private.is_team_admin(r.team_id, v_uid) then perform private.fail('not_found', 404); end if;
  if r.status <> 'pending' then perform private.fail('invalid_state', 409); end if;
  update public.challenge_requests set status = 'withdrawn', decided_at = now() where id = r.id;
end;
$$;

create or replace function public.decide_challenge_request(p_request_id uuid, p_accept boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  r public.challenge_requests%rowtype;
  c public.challenges%rowtype;
  v_match uuid;
begin
  select * into r from public.challenge_requests where id = p_request_id;
  if not found then perform private.fail('not_found', 404); end if;
  -- lock order: challenge first, then request (same everywhere -> no deadlocks)
  select * into c from public.challenges where id = r.challenge_id for update;
  if not private.is_team_admin(c.team_id, v_uid) then perform private.fail('forbidden', 403); end if;
  select * into r from public.challenge_requests where id = p_request_id for update;
  if r.status <> 'pending' or c.status <> 'open' then perform private.fail('invalid_state', 409); end if;

  if not p_accept then
    update public.challenge_requests set status = 'declined', decided_at = now() where id = r.id;
    perform private.notify_team_admins(r.team_id, 'request_declined', 'Request declined',
                                       'Your match request was declined.', jsonb_build_object('challenge_id', c.id));
    return null;
  end if;

  if c.starts_at < now() + interval '30 minutes' then perform private.fail('invalid_state', 409); end if;
  if not exists (select 1 from public.teams where id = r.team_id and status = 'active')
     or private.has_overlap(c.team_id, c.starts_at) or private.has_overlap(r.team_id, c.starts_at) then
    perform private.fail('time_conflict', 409);
  end if;

  insert into public.matches (challenge_id, sport_id, team_a, team_b, ground_name, lat, lng, format, league_id, starts_at, players_per_side)
  values (c.id, c.sport_id, c.team_id, r.team_id, c.ground_name, c.lat, c.lng, c.format, c.league_id, c.starts_at, c.players_per_side)
  returning id into v_match;
  insert into public.conversations (kind, match_id) values ('match', v_match);
  perform private.sync_match_conv(v_match);

  -- seed lineups: captain, vice, then earliest members, up to players_per_side.
  -- Challenger first; a person who belongs to both teams plays for the challenger only (PK is match+user).
  insert into public.match_players (match_id, user_id, team_id, source, position)
  select v_match, x.user_id, x.team_id, 'team', x.position
    from (select tm.user_id, tm.team_id, tm.position,
                 row_number() over (partition by tm.team_id order by
                   case tm.role when 'captain' then 0 when 'vice_captain' then 1 else 2 end, tm.joined_at, tm.user_id) rn
            from public.team_members tm
            join public.profiles p on p.id = tm.user_id and p.status = 'active'
           where tm.team_id = c.team_id) x
   where x.rn <= c.players_per_side
  on conflict do nothing;
  insert into public.match_players (match_id, user_id, team_id, source, position)
  select v_match, x.user_id, x.team_id, 'team', x.position
    from (select tm.user_id, tm.team_id, tm.position,
                 row_number() over (partition by tm.team_id order by
                   case tm.role when 'captain' then 0 when 'vice_captain' then 1 else 2 end, tm.joined_at, tm.user_id) rn
            from public.team_members tm
            join public.profiles p on p.id = tm.user_id and p.status = 'active'
           where tm.team_id = r.team_id and tm.user_id not in (select user_id from public.match_players where match_id = v_match)) x
   where x.rn <= c.players_per_side
  on conflict do nothing;

  update public.challenges set status = 'confirmed', accepted_request_id = r.id where id = c.id;
  update public.challenge_requests set status = 'accepted', decided_at = now() where id = r.id;
  for r in update public.challenge_requests set status = 'declined', decided_at = now()
            where challenge_id = c.id and status = 'pending' returning team_id loop
    perform private.notify_team_admins(r.team_id, 'request_declined', 'Request declined',
                                       'The challenge was taken by another team.', jsonb_build_object('challenge_id', c.id));
  end loop;
  select * into r from public.challenge_requests where id = p_request_id;
  perform private.notify_team_admins(r.team_id, 'match_confirmed', 'Match confirmed',
                                     'Your request was accepted. Chat with the other captain.', jsonb_build_object('match_id', v_match));
  perform private.audit('match_create', 'match', v_match::text);
  return v_match;
end;
$$;

-- ---------------------------------------------------------------------
-- Matches
-- ---------------------------------------------------------------------
create or replace function public.set_match_lineup(p_match_id uuid, p_user_ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  m public.matches%rowtype; v_team uuid; v_ids uuid[]; v_spot int;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found then perform private.fail('not_found', 404); end if;
  v_team := private.admin_team_in_match(p_match_id, v_uid);
  if v_team is null then perform private.fail('forbidden', 403); end if;
  if m.status <> 'scheduled' or m.starts_at <= now() then perform private.fail('invalid_state', 409); end if;
  select coalesce(array_agg(distinct u), '{}') into v_ids from unnest(coalesce(p_user_ids, '{}')) u where u is not null;
  select count(*) into v_spot from public.match_players where match_id = p_match_id and team_id = v_team and source = 'spot';
  if cardinality(v_ids) + v_spot > m.players_per_side then perform private.fail('validation', 400); end if;
  if exists (select 1 from unnest(v_ids) u where not private.is_team_member(v_team, u)) then
    perform private.fail('validation', 400);
  end if;
  delete from public.match_players where match_id = p_match_id and team_id = v_team and source = 'team';
  insert into public.match_players (match_id, user_id, team_id, source, position)
  select p_match_id, u, v_team, 'team', tm.position
    from unnest(v_ids) u join public.team_members tm on tm.team_id = v_team and tm.user_id = u
  on conflict do nothing;
end;
$$;

create or replace function private.late_penalty(p_match uuid, p_team uuid, p_user uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user is null then
    update public.player_stats set late_cancels = late_cancels + 1
     where user_id in (select user_id from public.match_players where match_id = p_match and team_id = p_team);
    update public.team_stats set late_cancels = late_cancels + 1 where team_id = p_team;
  else
    update public.player_stats set late_cancels = late_cancels + 1 where user_id = p_user;
  end if;
end;
$$;

create or replace function public.cancel_match(p_match_id uuid, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  v_reason text := private.v_opt_text(p_reason, 200);
  m public.matches%rowtype; v_team uuid; v_other uuid;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found then perform private.fail('not_found', 404); end if;
  v_team := private.admin_team_in_match(p_match_id, v_uid);
  if v_team is null then perform private.fail('forbidden', 403); end if;
  if m.status <> 'scheduled' then perform private.fail('invalid_state', 409); end if;
  if m.starts_at - now() < interval '6 hours' then perform private.late_penalty(m.id, v_team); end if;
  update public.matches set status = 'cancelled', cancelled_by = v_uid, cancel_reason = v_reason where id = m.id;
  update public.spot_posts set status = 'closed' where match_id = m.id and status = 'open';
  update public.match_time_proposals set status = 'withdrawn' where match_id = m.id and status = 'pending';
  v_other := case when v_team = m.team_a then m.team_b else m.team_a end;
  perform private.notify_team_admins(v_other, 'match_cancelled', 'Match cancelled', 'The other team cancelled the match.',
                                     jsonb_build_object('match_id', m.id));
  insert into public.notifications (user_id, kind, title, body, data)
  select mp.user_id, 'match_cancelled', 'Match cancelled', 'Your match was cancelled.', jsonb_build_object('match_id', m.id)
    from public.match_players mp
   where mp.match_id = m.id and mp.user_id <> v_uid
     and not exists (select 1 from public.team_members tm where tm.user_id = mp.user_id and tm.team_id in (m.team_a, m.team_b)
                       and tm.role in ('captain', 'vice_captain'));
  perform private.audit('match_cancel', 'match', m.id::text);
end;
$$;

create or replace function public.leave_match(p_match_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user(); m public.matches%rowtype; mp public.match_players%rowtype;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found then perform private.fail('not_found', 404); end if;
  select * into mp from public.match_players where match_id = p_match_id and user_id = v_uid;
  if not found then perform private.fail('not_found', 404); end if;
  if m.status <> 'scheduled' or m.starts_at <= now() then perform private.fail('invalid_state', 409); end if;
  if m.starts_at - now() < interval '6 hours' then perform private.late_penalty(m.id, mp.team_id, v_uid); end if;
  delete from public.match_players where match_id = p_match_id and user_id = v_uid;
  perform private.notify_team_admins(mp.team_id, 'player_left', 'Player left the match', 'A player dropped out of your match.',
                                     jsonb_build_object('match_id', m.id));
end;
$$;

create or replace function public.propose_match_time(p_match_id uuid, p_starts_at timestamptz, p_note text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  v_note text := private.v_opt_text(p_note, 200);
  m public.matches%rowtype; v_team uuid; v_id uuid; v_other uuid;
begin
  perform private.rate_limit('propose_time', 20, interval '1 day');
  select * into m from public.matches where id = p_match_id for update;
  if not found then perform private.fail('not_found', 404); end if;
  v_team := private.admin_team_in_match(p_match_id, v_uid);
  if v_team is null then perform private.fail('forbidden', 403); end if;
  if m.status <> 'scheduled' or m.starts_at <= now() then perform private.fail('invalid_state', 409); end if;
  if p_starts_at is null or p_starts_at < now() + interval '1 hour' or p_starts_at > now() + interval '90 days' then
    perform private.fail('validation', 400);
  end if;
  v_other := case when v_team = m.team_a then m.team_b else m.team_a end;
  if private.has_overlap(v_team, p_starts_at, m.id) or private.has_overlap(v_other, p_starts_at, m.id) then
    perform private.fail('time_conflict', 409);
  end if;
  update public.match_time_proposals set status = 'withdrawn' where match_id = m.id and status = 'pending';
  insert into public.match_time_proposals (match_id, proposed_by, proposed_by_team, starts_at, note)
  values (m.id, v_uid, v_team, p_starts_at, v_note) returning id into v_id;
  perform private.notify_team_admins(v_other, 'time_proposal', 'New time proposed', 'The other team proposed a new match time.',
                                     jsonb_build_object('match_id', m.id, 'proposal_id', v_id));
  return v_id;
end;
$$;

create or replace function public.respond_match_time(p_proposal_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  pr public.match_time_proposals%rowtype; m public.matches%rowtype; v_team uuid;
begin
  select * into pr from public.match_time_proposals where id = p_proposal_id;
  if not found then perform private.fail('not_found', 404); end if;
  select * into m from public.matches where id = pr.match_id for update;
  select * into pr from public.match_time_proposals where id = p_proposal_id for update;
  v_team := private.admin_team_in_match(m.id, v_uid);
  if v_team is null or v_team = pr.proposed_by_team then perform private.fail('forbidden', 403); end if;
  if pr.status <> 'pending' or m.status <> 'scheduled' then perform private.fail('invalid_state', 409); end if;
  if p_accept then
    if pr.starts_at < now() + interval '30 minutes'
       or private.has_overlap(m.team_a, pr.starts_at, m.id) or private.has_overlap(m.team_b, pr.starts_at, m.id) then
      perform private.fail('time_conflict', 409);
    end if;
    update public.matches set starts_at = pr.starts_at where id = m.id;
    update public.challenges set starts_at = pr.starts_at where id = m.challenge_id;
    update public.spot_posts set starts_at = pr.starts_at where match_id = m.id and status = 'open';
  end if;
  update public.match_time_proposals set status = case when p_accept then 'accepted' else 'declined' end where id = pr.id;
  perform private.notify_team_admins(pr.proposed_by_team, 'time_response',
    case when p_accept then 'New time accepted' else 'New time declined' end, 'Check the match details.',
    jsonb_build_object('match_id', m.id));
end;
$$;

-- ---------------------------------------------------------------------
-- Results (winner is computed here, never trusted from the client)
-- ---------------------------------------------------------------------
create or replace function public.submit_result(
  p_match_id uuid, p_a_primary int, p_a_secondary int, p_b_primary int, p_b_secondary int,
  p_no_result boolean default false, p_notes text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  v_notes text := private.v_opt_text(p_notes, 200);
  m public.matches%rowtype; r public.match_results%rowtype; v_team uuid; v_win text; v_other uuid;
begin
  perform private.rate_limit('submit_result', 20, interval '1 day');
  select * into m from public.matches where id = p_match_id for update;
  if not found then perform private.fail('not_found', 404); end if;
  v_team := private.admin_team_in_match(p_match_id, v_uid);
  if v_team is null then perform private.fail('forbidden', 403); end if;
  if m.status not in ('scheduled', 'awaiting_result') or m.starts_at > now() then perform private.fail('invalid_state', 409); end if;
  if p_a_primary is null or p_b_primary is null or p_a_primary not between 0 and 9999 or p_b_primary not between 0 and 9999
     or (p_a_secondary is not null and p_a_secondary not between 0 and 99)
     or (p_b_secondary is not null and p_b_secondary not between 0 and 99) then
    perform private.fail('validation', 400);
  end if;
  v_win := case when coalesce(p_no_result, false) then 'no_result'
                when p_a_primary > p_b_primary then 'team_a'
                when p_a_primary < p_b_primary then 'team_b'
                else 'draw' end;
  select * into r from public.match_results where match_id = p_match_id for update;
  if found then
    if r.status <> 'disputed' or r.attempts >= 3 then perform private.fail('invalid_state', 409); end if;
    update public.match_results set submitted_by_team = v_team, submitted_by = v_uid,
      a_primary = p_a_primary, a_secondary = p_a_secondary, b_primary = p_b_primary, b_secondary = p_b_secondary,
      winner = v_win, notes = v_notes, status = 'pending', attempts = attempts + 1, responded_by = null, responded_at = null
     where match_id = p_match_id;
  else
    insert into public.match_results (match_id, submitted_by_team, submitted_by, a_primary, a_secondary, b_primary, b_secondary, winner, notes)
    values (p_match_id, v_team, v_uid, p_a_primary, p_a_secondary, p_b_primary, p_b_secondary, v_win, v_notes);
  end if;
  update public.matches set status = 'awaiting_result' where id = p_match_id;
  v_other := case when v_team = m.team_a then m.team_b else m.team_a end;
  perform private.notify_team_admins(v_other, 'result_submitted', 'Confirm the result', 'The other team submitted the score.',
                                     jsonb_build_object('match_id', p_match_id));
end;
$$;

create or replace function public.respond_result(p_match_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  m public.matches%rowtype; r public.match_results%rowtype; v_team uuid;
begin
  select * into m from public.matches where id = p_match_id for update;
  if not found then perform private.fail('not_found', 404); end if;
  v_team := private.admin_team_in_match(p_match_id, v_uid);
  select * into r from public.match_results where match_id = p_match_id for update;
  if v_team is null or not found or v_team = r.submitted_by_team then perform private.fail('forbidden', 403); end if;
  if r.status <> 'pending' or m.status <> 'awaiting_result' then perform private.fail('invalid_state', 409); end if;
  update public.match_results set status = case when p_accept then 'confirmed' else 'disputed' end,
         responded_by = v_uid, responded_at = now() where match_id = p_match_id;
  if p_accept then
    perform private.apply_result(p_match_id);
  elsif r.attempts >= 3 then
    update public.matches set status = 'disputed' where id = p_match_id;
  end if;
  perform private.notify_team_admins(r.submitted_by_team, 'result_response',
    case when p_accept then 'Result confirmed' else 'Result disputed' end, 'Open the match for details.',
    jsonb_build_object('match_id', p_match_id));
  perform private.audit('result_respond', 'match', p_match_id::text, jsonb_build_object('accepted', p_accept));
end;
$$;

-- ---------------------------------------------------------------------
-- Ratings: only verified players of a completed match, within 7 days
-- ---------------------------------------------------------------------
create or replace function public.rate_player(
  p_match_id uuid, p_ratee uuid, p_skill smallint, p_teamwork smallint, p_punctuality smallint,
  p_sportsmanship smallint, p_comment text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  v_comment text := private.v_opt_text(p_comment, 280);
  m public.matches%rowtype;
begin
  perform private.rate_limit('rate_player', 60, interval '1 day');
  if p_ratee is null or p_ratee = v_uid
     or coalesce(p_skill, 0) not between 1 and 5 or coalesce(p_teamwork, 0) not between 1 and 5
     or coalesce(p_punctuality, 0) not between 1 and 5 or coalesce(p_sportsmanship, 0) not between 1 and 5 then
    perform private.fail('validation', 400);
  end if;
  select * into m from public.matches where id = p_match_id and status = 'completed';
  if not found or m.completed_at < now() - interval '7 days' then perform private.fail('rating_closed', 409); end if;
  if not exists (select 1 from public.match_players where match_id = p_match_id and user_id = v_uid)
     or not exists (select 1 from public.match_players where match_id = p_match_id and user_id = p_ratee) then
    perform private.fail('forbidden', 403);
  end if;
  if private.is_blocked_between(v_uid, p_ratee) then perform private.fail('forbidden', 403); end if;
  begin
    insert into public.player_ratings (match_id, rater_id, ratee_id, skill, teamwork, punctuality, sportsmanship, comment)
    values (p_match_id, v_uid, p_ratee, p_skill, p_teamwork, p_punctuality, p_sportsmanship, v_comment);
  exception when unique_violation then
    perform private.fail('already_rated', 409);
  end;
  update public.player_stats set r_count = r_count + 1, skill_sum = skill_sum + p_skill, teamwork_sum = teamwork_sum + p_teamwork,
         punctuality_sum = punctuality_sum + p_punctuality, sportsmanship_sum = sportsmanship_sum + p_sportsmanship
   where user_id = p_ratee;
  perform private.notify(p_ratee, 'rated', 'You were rated', 'A teammate or opponent rated you.', jsonb_build_object('match_id', p_match_id));
end;
$$;

create or replace function public.rate_team(
  p_match_id uuid, p_team_id uuid, p_sportsmanship smallint, p_punctuality smallint, p_skill smallint,
  p_arrival text default null, p_level_match text default null, p_comment text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  v_comment text := private.v_opt_text(p_comment, 280);
  m public.matches%rowtype; v_my_team uuid; v_stars smallint;
begin
  perform private.rate_limit('rate_team', 30, interval '1 day');
  if coalesce(p_sportsmanship, 0) not between 1 and 5 or coalesce(p_punctuality, 0) not between 1 and 5
     or coalesce(p_skill, 0) not between 1 and 5
     or (p_arrival is not null and p_arrival not in ('on_time', 'late', 'no_show'))
     or (p_level_match is not null and p_level_match not in ('weaker', 'about_right', 'stronger')) then
    perform private.fail('validation', 400);
  end if;
  select * into m from public.matches where id = p_match_id and status = 'completed';
  if not found or m.completed_at < now() - interval '7 days' then perform private.fail('rating_closed', 409); end if;
  select team_id into v_my_team from public.match_players where match_id = p_match_id and user_id = v_uid;
  -- only the opponent's players may rate a team
  if v_my_team is null or p_team_id is null or p_team_id = v_my_team or p_team_id not in (m.team_a, m.team_b) then
    perform private.fail('forbidden', 403);
  end if;
  v_stars := round((p_sportsmanship + p_punctuality + p_skill) / 3.0);
  begin
    insert into public.team_ratings (match_id, rater_id, team_id, stars, sportsmanship, punctuality, skill, arrival, level_match, comment)
    values (p_match_id, v_uid, p_team_id, v_stars, p_sportsmanship, p_punctuality, p_skill, p_arrival, p_level_match, v_comment);
  exception when unique_violation then
    perform private.fail('already_rated', 409);
  end;
  update public.team_stats set r_count = r_count + 1, r_sum = r_sum + v_stars,
         sportsmanship_sum = sportsmanship_sum + p_sportsmanship, punctuality_sum = punctuality_sum + p_punctuality,
         skill_sum = skill_sum + p_skill,
         no_shows = no_shows + (case when p_arrival = 'no_show' then 1 else 0 end)
   where team_id = p_team_id;
end;
$$;

-- ===== 20260101000007_rpc_part3.sql =====
-- =====================================================================
-- NSL - 0007 RPC: spots, posts, chat, safety, devices, search, public cards, maintenance
-- =====================================================================

-- ---------------- open spots ----------------
create or replace function public.create_spot_post(p_match_id uuid, p_positions text[], p_spots smallint, p_note text default null, p_min_skill text default 'any')
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  v_note text := private.v_opt_text(p_note, 200);
  m public.matches%rowtype; v_team uuid; v_id uuid; v_pos text[]; x text;
begin
  perform private.rate_limit('spot_post', 10, interval '1 day');
  select * into m from public.matches where id = p_match_id for update;
  if not found then perform private.fail('not_found', 404); end if;
  v_team := private.admin_team_in_match(p_match_id, v_uid);
  if v_team is null then perform private.fail('forbidden', 403); end if;
  if m.status <> 'scheduled' or m.starts_at <= now() then perform private.fail('invalid_state', 409); end if;
  if p_min_skill is null or p_min_skill not in ('any', 'beginner', 'intermediate', 'pro') then perform private.fail('validation', 400); end if;
  if p_spots is null or p_spots not between 1 and 11 or cardinality(coalesce(p_positions, '{}')) > 8 then
    perform private.fail('validation', 400);
  end if;
  v_pos := '{}';
  foreach x in array coalesce(p_positions, '{}') loop
    v_pos := v_pos || private.v_text(x, 1, 30);
  end loop;
  begin
    insert into public.spot_posts (match_id, team_id, sport_id, starts_at, ground_name, lat, lng, players_per_side, min_skill, positions, spots, note, created_by)
    values (m.id, v_team, m.sport_id, m.starts_at, m.ground_name, m.lat, m.lng, m.players_per_side, p_min_skill, v_pos, p_spots, v_note, v_uid) returning id into v_id;
  exception when unique_violation then
    perform private.fail('already_open', 409);
  end;
  return v_id;
end;
$$;

create or replace function public.close_spot_post(p_post_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user(); p public.spot_posts%rowtype;
begin
  select * into p from public.spot_posts where id = p_post_id for update;
  if not found or not private.is_team_admin(p.team_id, v_uid) then perform private.fail('not_found', 404); end if;
  if p.status <> 'open' then perform private.fail('invalid_state', 409); end if;
  update public.spot_posts set status = 'closed' where id = p.id;
  update public.spot_requests set status = 'declined' where spot_post_id = p.id and status = 'pending';
end;
$$;

create or replace function public.request_spot(p_post_id uuid, p_position text default null, p_message text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  v_pos text := private.v_opt_text(p_position, 30);
  v_msg text := private.v_opt_text(p_message, 200);
  p public.spot_posts%rowtype; v_id uuid;
begin
  perform private.rate_limit('spot_request', 30, interval '1 day');
  select * into p from public.spot_posts where id = p_post_id and status = 'open' and starts_at > now();
  if not found then perform private.fail('not_found', 404); end if;
  if private.in_match(p.match_id, v_uid) then perform private.fail('already_member', 409); end if;
  if p.min_skill <> 'any' and not exists (
       select 1 from public.player_sports ps
        where ps.user_id = v_uid and ps.sport_id = p.sport_id
          and array_position(array['beginner', 'intermediate', 'pro'], ps.skill) >= array_position(array['beginner', 'intermediate', 'pro'], p.min_skill)) then
    perform private.fail('skill_too_low', 403);
  end if;
  if private.is_blocked_between(v_uid, p.created_by) then perform private.fail('not_found', 404); end if;
  begin
    insert into public.spot_requests (spot_post_id, user_id, position, message) values (p.id, v_uid, v_pos, v_msg) returning id into v_id;
  exception when unique_violation then
    perform private.fail('already_requested', 409);
  end;
  perform private.notify_team_admins(p.team_id, 'spot_request', 'Player wants to join', 'Someone asked for an open spot.',
                                     jsonb_build_object('match_id', p.match_id, 'request_id', v_id));
  return v_id;
end;
$$;

create or replace function public.withdraw_spot_request(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user();
begin
  update public.spot_requests set status = 'withdrawn' where id = p_request_id and user_id = v_uid and status = 'pending';
  if not found then perform private.fail('not_found', 404); end if;
end;
$$;

create or replace function public.decide_spot_request(p_request_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  r public.spot_requests%rowtype; p public.spot_posts%rowtype; m public.matches%rowtype; v_cnt int;
begin
  select * into r from public.spot_requests where id = p_request_id;
  if not found then perform private.fail('not_found', 404); end if;
  select * into p from public.spot_posts where id = r.spot_post_id for update;
  if not private.is_team_admin(p.team_id, v_uid) then perform private.fail('forbidden', 403); end if;
  select * into r from public.spot_requests where id = p_request_id for update;
  if r.status <> 'pending' then perform private.fail('invalid_state', 409); end if;
  if p_accept then
    select * into m from public.matches where id = p.match_id for update;
    if p.status <> 'open' or m.status <> 'scheduled' or m.starts_at <= now() then perform private.fail('invalid_state', 409); end if;
    select count(*) into v_cnt from public.match_players where match_id = m.id and team_id = p.team_id;
    if v_cnt >= m.players_per_side or p.spots <= 0 then perform private.fail('team_full', 409); end if;
    if not exists (select 1 from public.profiles where id = r.user_id and status = 'active') then perform private.fail('not_found', 404); end if;
    insert into public.match_players (match_id, user_id, team_id, source, position)
    values (m.id, r.user_id, p.team_id, 'spot', r.position) on conflict do nothing;
    update public.spot_posts set spots = spots - 1, status = case when spots - 1 <= 0 then 'filled' else status end where id = p.id;
  end if;
  update public.spot_requests set status = case when p_accept then 'accepted' else 'declined' end where id = r.id;
  perform private.notify(r.user_id, case when p_accept then 'spot_accepted' else 'spot_declined' end,
    case when p_accept then 'You are in!' else 'Spot request declined' end, 'Open the match for details.',
    jsonb_build_object('match_id', p.match_id));
end;
$$;

-- ---------------- team posts ----------------
create or replace function public.create_team_post(p_team_id uuid, p_kind text, p_body text, p_image_path text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  v_body text := private.v_text(p_body, 1, 1000);
  v_id uuid;
begin
  perform private.rate_limit('team_post', 20, interval '1 day');
  if p_kind is null or p_kind not in ('announcement', 'result', 'looking') then perform private.fail('validation', 400); end if;
  if p_image_path is not null and not (p_image_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}\.(jpg|jpeg|png|webp)$'
       and split_part(p_image_path, '/', 1) = p_team_id::text) then
    perform private.fail('validation', 400);
  end if;
  if not private.is_team_admin(p_team_id, v_uid)
     or not exists (select 1 from public.teams where id = p_team_id and status = 'active') then
    perform private.fail('forbidden', 403);
  end if;
  insert into public.team_posts (team_id, author_id, kind, body, image_path) values (p_team_id, v_uid, p_kind, v_body, p_image_path) returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.delete_team_post(p_post_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user(); p public.team_posts%rowtype;
begin
  select * into p from public.team_posts where id = p_post_id and deleted_at is null for update;
  if not found or not (p.author_id = v_uid or private.is_team_admin(p.team_id, v_uid)) then perform private.fail('not_found', 404); end if;
  update public.team_posts set deleted_at = now() where id = p.id;
end;
$$;

create or replace function public.toggle_post_like(p_post_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user(true); p public.team_posts%rowtype; v_liked boolean;
begin
  perform private.rate_limit('post_like', 200, interval '1 day');
  select * into p from public.team_posts where id = p_post_id and deleted_at is null for update;
  if not found or not private.can_view_team(p.team_id) then perform private.fail('not_found', 404); end if;
  delete from public.team_post_likes where post_id = p.id and user_id = v_uid;
  if found then
    update public.team_posts set like_count = greatest(like_count - 1, 0) where id = p.id;
    v_liked := false;
  else
    insert into public.team_post_likes (post_id, user_id) values (p.id, v_uid);
    update public.team_posts set like_count = like_count + 1 where id = p.id;
    v_liked := true;
  end if;
  return v_liked;
end;
$$;

-- ---------------- chat ----------------
create or replace function public.delete_message(p_message_id bigint)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user();
begin
  update public.messages set deleted_at = now(), body = '[deleted]'
   where id = p_message_id and sender_id = v_uid and deleted_at is null
     and private.is_conv_member(conversation_id);
  if not found then perform private.fail('not_found', 404); end if;
end;
$$;

create or replace function public.mark_conversation_read(p_conversation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user();
begin
  update public.conversation_members set last_read_at = now() where conversation_id = p_conversation_id and user_id = v_uid;
end;
$$;

create or replace function public.set_conversation_muted(p_conversation_id uuid, p_muted boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user();
begin
  update public.conversation_members set muted = coalesce(p_muted, false) where conversation_id = p_conversation_id and user_id = v_uid;
  if not found then perform private.fail('not_found', 404); end if;
end;
$$;

-- ---------------- safety ----------------
create or replace function public.block_user(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user(true);
begin
  perform private.rate_limit('block_user', 50, interval '1 day');
  if p_user_id is null or p_user_id = v_uid or not exists (select 1 from public.profiles where id = p_user_id) then
    perform private.fail('validation', 400);
  end if;
  insert into public.blocks (blocker_id, blocked_id) values (v_uid, p_user_id) on conflict do nothing;
  update public.team_join_requests set status = 'cancelled', decided_at = now()
   where status = 'pending' and ((user_id = v_uid and team_id in (select id from public.teams where created_by = p_user_id))
                              or (user_id = p_user_id and team_id in (select id from public.teams where created_by = v_uid)));
end;
$$;

create or replace function public.unblock_user(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user();
begin
  delete from public.blocks where blocker_id = v_uid and blocked_id = p_user_id;
end;
$$;

create or replace function public.report_content(p_type text, p_target_id text, p_reason text, p_details text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  v_details text := private.v_opt_text(p_details, 500);
begin
  perform private.rate_limit('report', 20, interval '1 day');
  if p_type not in ('user', 'team', 'message', 'post', 'challenge', 'rating', 'match', 'ground')
     or p_reason not in ('spam', 'abuse', 'fake', 'unsafe', 'other')
     or p_target_id is null or char_length(p_target_id) not between 1 and 64 or p_target_id !~ '^[A-Za-z0-9-]+$'
     or p_target_id = v_uid::text then
    perform private.fail('validation', 400);
  end if;
  begin
    insert into public.reports (reporter_id, target_type, target_id, reason, details) values (v_uid, p_type, p_target_id, p_reason, v_details);
  exception when unique_violation then
    perform private.fail('already_reported', 409);
  end;
end;
$$;

-- ---------------- devices ----------------
create or replace function public.register_device_token(p_token text, p_platform text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user();
begin
  perform private.rate_limit('device_token', 30, interval '1 day');
  if p_token is null or char_length(p_token) not between 20 and 300 or p_token ~ '[[:cntrl:][:space:]]'
     or p_platform not in ('ios', 'android', 'web') then
    perform private.fail('validation', 400);
  end if;
  insert into public.device_tokens (user_id, token, platform) values (v_uid, p_token, p_platform)
  on conflict (token) do update set user_id = excluded.user_id, platform = excluded.platform, last_seen_at = now();
  delete from public.device_tokens where user_id = v_uid and id not in
    (select id from public.device_tokens where user_id = v_uid order by last_seen_at desc limit 10);
end;
$$;

create or replace function public.unregister_device_token(p_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user();
begin
  delete from public.device_tokens where token = p_token and user_id = v_uid;
end;
$$;

-- ---------------- maintenance (service_role / pg_cron only) ----------------
create or replace function public.run_maintenance()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare r record; v_exp int; v_fin int := 0; v_old int;
begin
  with e as (update public.challenges set status = 'expired' where status = 'open' and starts_at < now() returning id)
  select count(*) into v_exp from e;
  update public.challenge_requests set status = 'declined', decided_at = now()
   where status = 'pending' and challenge_id in (select id from public.challenges where status in ('expired', 'cancelled'));
  update public.spot_posts set status = 'closed' where status = 'open' and starts_at < now();
  update public.spot_requests set status = 'declined' where status = 'pending' and spot_post_id in (select id from public.spot_posts where status <> 'open');
  update public.match_time_proposals set status = 'withdrawn' where status = 'pending' and match_id in (select id from public.matches where starts_at < now());

  -- unanswered results auto-confirm after 48h
  for r in select mr.match_id from public.match_results mr join public.matches m on m.id = mr.match_id
            where mr.status = 'pending' and mr.updated_at < now() - interval '48 hours' and m.status = 'awaiting_result'
            for update of mr skip locked loop
    update public.match_results set status = 'confirmed', responded_at = now() where match_id = r.match_id;
    perform private.apply_result(r.match_id);
    v_fin := v_fin + 1;
  end loop;

  -- matches nobody reported on for 14 days are closed without stats
  update public.matches set status = 'cancelled', cancel_reason = 'No result reported'
   where status in ('scheduled', 'awaiting_result') and starts_at < now() - interval '14 days'
     and not exists (select 1 from public.match_results mr where mr.match_id = matches.id and mr.status = 'pending');

  -- 24h match reminders (respects each player's reminder setting inside private.notify)
  for r in select m.id, m.starts_at, m.ground_name from public.matches m
            where m.status = 'scheduled' and m.reminder_sent_at is null
              and m.starts_at > now() and m.starts_at <= now() + interval '24 hours' for update skip locked loop
    perform private.notify(mp.user_id, 'match_reminder', 'Match reminder', 'Your match starts soon at ' || r.ground_name || '.',
                           jsonb_build_object('match_id', r.id))
       from public.match_players mp where mp.match_id = r.id;
    update public.matches set reminder_sent_at = now() where id = r.id;
  end loop;

  delete from public.notifications where created_at < now() - interval '90 days';
  delete from public.team_invites where expires_at < now() - interval '7 days';
  delete from public.device_tokens where last_seen_at < now() - interval '180 days';
  perform private.cleanup_rate_events();
  select count(*) into v_old from public.challenges where status = 'expired';
  return jsonb_build_object('expired_challenges', v_exp, 'auto_confirmed_results', v_fin);
end;
$$;

-- ===== 20260101000009_features_a.sql =====
-- =====================================================================
-- NSL - 0009a Features: invites, live scores, helpers, RLS for new tables, profile/notification RPCs
-- =====================================================================

-- ---------- pure helpers ----------
create or replace function private.km(lat1 numeric, lng1 numeric, lat2 numeric, lng2 numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select round((6371 * 2 * asin(sqrt(least(1, power(sin(radians(lat2 - lat1) / 2), 2)
         + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)))))::numeric, 1)
$$;

-- digits-only international form; Nepali local numbers (98XXXXXXXX / 098...) become 977...
create or replace function private.norm_phone(p text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare d text := regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g');
begin
  if d like '00%' then d := substr(d, 3); end if;
  if length(d) = 10 and d like '9%' then d := '977' || d;
  elsif length(d) = 11 and d like '09%' then d := '977' || substr(d, 2); end if;
  if length(d) not between 8 and 15 then return null; end if;
  return d;
end;
$$;

insert into public.user_verified_phones (phone_e164, user_id, verified_at)
select '+' || private.norm_phone(u.phone), u.id, u.phone_confirmed_at
  from auth.users u join public.profiles p on p.id = u.id
 where u.phone is not null and u.phone_confirmed_at is not null
   and private.norm_phone(u.phone) is not null
on conflict (phone_e164) do nothing;

-- Distance to another player's saved home, coarsened to whole km (min 1) so it cannot be used to pin down a home.
-- Only for public + discoverable players that are not blocked either way.
create or replace function private.user_distance_km(p_user uuid, p_lat numeric, p_lng numeric)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(1, round(private.km(h.lat, h.lng, p_lat, p_lng)))
    from private.user_home h
    join public.profiles p on p.id = h.user_id
   where h.user_id = p_user and p_lat is not null and p_lng is not null
     and p.status = 'active' and p.is_public and p.discoverable
     and not private.is_blocked_between(auth.uid(), p_user)
$$;

create or replace function private.require_admin()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v uuid := private.require_user();
begin
  if not private.is_platform_admin() then perform private.fail('forbidden', 403); end if;
  return v;
end;
$$;

-- ---------- team slug (for share links like nsl.app/team/patan-warriors) ----------
create or replace function private.set_team_slug()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare base text; cand text;
begin
  if new.slug is not null then return new; end if;
  base := trim(both '-' from regexp_replace(lower(new.name), '[^a-z0-9]+', '-', 'g'));
  base := left(base, 40);
  if length(base) < 3 then base := 'team'; end if;
  cand := base;
  while exists (select 1 from public.teams where slug = cand) loop
    cand := base || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 5);
  end loop;
  new.slug := cand;
  return new;
end;
$$;
create trigger teams_set_slug before insert on public.teams for each row execute function private.set_team_slug();

-- ---------- invites to a person (by user id or phone number) ----------
create table public.team_member_invites (
  id           uuid primary key default gen_random_uuid(),
  team_id      uuid not null references public.teams(id) on delete cascade,
  invited_user uuid references public.profiles(id) on delete cascade,
  phone_hash   bytea,
  phone_mask   text check (phone_mask is null or char_length(phone_mask) <= 20),
  invited_by   uuid references public.profiles(id) on delete set null,
  status       text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled', 'expired')),
  expires_at   timestamptz not null,
  created_at   timestamptz not null default now(),
  check ((invited_user is not null) <> (phone_hash is not null))
);
create unique index invite_one_pending_user  on public.team_member_invites (team_id, invited_user) where status = 'pending' and invited_user is not null;
create unique index invite_one_pending_phone on public.team_member_invites (team_id, phone_hash)   where status = 'pending' and phone_hash is not null;
create index invites_phone on public.team_member_invites (phone_hash) where status = 'pending';
alter table public.team_member_invites enable row level security;
grant select (id, team_id, invited_user, phone_mask, invited_by, status, expires_at, created_at) on public.team_member_invites to authenticated;
create policy tmi_read on public.team_member_invites for select to authenticated
  using (invited_user = auth.uid() or private.is_team_admin(team_id));

-- ---------- live scores ("LIVE NOW" on Home) ----------
create table public.match_live (
  match_id    uuid primary key references public.matches(id) on delete cascade,
  a_primary   int not null default 0 check (a_primary between 0 and 9999),
  a_secondary int check (a_secondary between 0 and 99),
  b_primary   int not null default 0 check (b_primary between 0 and 9999),
  b_secondary int check (b_secondary between 0 and 99),
  status_text text check (private.is_clean_opt(status_text, 60)),
  is_live     boolean not null default true,
  updated_by  uuid references public.profiles(id) on delete set null,
  updated_at  timestamptz not null default now()
);
alter table public.match_live enable row level security;

create or replace function private.can_view_live(p_match uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1 from public.matches m
     where m.id = p_match
       and (private.in_match(m.id)
            or (m.status in ('scheduled', 'awaiting_result')
                and exists (select 1 from public.teams t where t.id = m.team_a and t.status = 'active' and t.is_public)
                and exists (select 1 from public.teams t where t.id = m.team_b and t.status = 'active' and t.is_public))))
$$;
grant execute on function private.can_view_live(uuid) to authenticated, service_role;
grant select on public.match_live to authenticated;
create policy live_read on public.match_live for select to authenticated using (private.can_view_live(match_id));

create or replace function private.matches_status_live()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status <> 'scheduled' then update public.match_live set is_live = false where match_id = new.id; end if;
  return new;
end;
$$;
create trigger matches_status_live after update of status on public.matches
  for each row when (old.status is distinct from new.status) execute function private.matches_status_live();

-- ---------- RLS for leagues ----------
grant select on public.leagues, public.league_teams to authenticated;
create policy leagues_read on public.leagues for select to authenticated
  using (status <> 'cancelled' or private.is_platform_admin());
create policy league_teams_read on public.league_teams for select to authenticated
  using (private.can_view_team(team_id));

-- =====================================================================
-- RPCs: profile / settings
-- =====================================================================
create or replace function public.save_profile(
  p_display_name text, p_avatar_path text default null, p_sports jsonb default null,
  p_area text default null, p_lat numeric default null, p_lng numeric default null,
  p_clear_avatar boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := private.require_user();
  v_name text := private.v_text(p_display_name, 2, 40);
  v_area text := private.v_opt_text(p_area, 60);
  e jsonb; v_seen int[] := '{}'; v_sport int; v_skill text; v_pos text;
begin
  perform private.rate_limit('save_profile', 60, interval '1 day');
  if p_avatar_path is not null and not (p_avatar_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}\.(jpg|jpeg|png|webp)$'
       and split_part(p_avatar_path, '/', 1) = v_uid::text) then
    perform private.fail('validation', 400);
  end if;
  if (p_lat is null) <> (p_lng is null) or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    perform private.fail('validation', 400);
  end if;
  if p_sports is not null then
    if jsonb_typeof(p_sports) <> 'array' or jsonb_array_length(p_sports) > 5 then perform private.fail('validation', 400); end if;
    for e in select value from jsonb_array_elements(p_sports) loop
      if jsonb_typeof(e) <> 'object' or coalesce(e ->> 'sport_id', '') !~ '^[0-9]{1,3}$' then perform private.fail('validation', 400); end if;
      v_sport := (e ->> 'sport_id')::int; v_skill := e ->> 'skill'; v_pos := private.v_opt_text(e ->> 'position', 30);
      if v_sport = any (v_seen) or not exists (select 1 from public.sports where id = v_sport)
         or v_skill is null or v_skill not in ('beginner', 'intermediate', 'pro') then
        perform private.fail('validation', 400);
      end if;
      v_seen := v_seen || v_sport;
    end loop;
  end if;

  update public.profiles
     set display_name = v_name,
         avatar_path = case when coalesce(p_clear_avatar, false) then null else coalesce(p_avatar_path, avatar_path) end,
         setup_completed = true
   where id = v_uid;

  if p_sports is not null then
    delete from public.player_sports where user_id = v_uid;
    insert into public.player_sports (user_id, sport_id, skill, position)
    select v_uid, (x ->> 'sport_id')::smallint, x ->> 'skill', private.v_opt_text(x ->> 'position', 30)
      from jsonb_array_elements(p_sports) x;
  end if;
  if v_area is not null then
    insert into public.profile_areas (user_id, area_label) values (v_uid, v_area)
    on conflict (user_id) do update set area_label = excluded.area_label;
  end if;
  if p_lat is not null then
    insert into private.user_home (user_id, lat, lng) values (v_uid, round(p_lat, 2), round(p_lng, 2))
    on conflict (user_id) do update set lat = excluded.lat, lng = excluded.lng;
  end if;
end;
$$;

create or replace function public.accept_terms(p_version text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user(); v text := private.v_text(p_version, 1, 20);
begin
  update public.profiles set terms_accepted_at = now(), terms_version = v where id = v_uid;
end;
$$;

create or replace function public.mark_all_notifications_read()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user();
begin
  update public.notifications set read_at = now() where user_id = v_uid and read_at is null;
end;
$$;

create or replace function public.list_my_blocks()
returns table (user_id uuid, display_name text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user();
begin
  return query select b.blocked_id, p.display_name, b.created_at
    from public.blocks b join public.profiles p on p.id = b.blocked_id
   where b.blocker_id = v_uid order by b.created_at desc limit 200;
end;
$$;

-- =====================================================================
-- RPCs: invite a player (by user id or phone number)
-- =====================================================================
create or replace function public.invite_player(p_team_id uuid, p_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user(true); t public.teams%rowtype; v_id uuid;
begin
  perform private.rate_limit('invite_person', 30, interval '1 day');
  if not private.is_team_admin(p_team_id, v_uid) then perform private.fail('forbidden', 403); end if;
  select * into t from public.teams where id = p_team_id and status = 'active';
  if not found then perform private.fail('not_found', 404); end if;
  if p_user_id is null or p_user_id = v_uid or not private.can_see_profile(p_user_id) then perform private.fail('not_found', 404); end if;
  if private.is_team_member(p_team_id, p_user_id) then perform private.fail('already_member', 409); end if;
  if (select count(*) from public.team_member_invites where team_id = p_team_id and status = 'pending') >= 50 then
    perform private.fail('limit_reached', 409);
  end if;
  begin
    insert into public.team_member_invites (team_id, invited_user, invited_by, expires_at)
    values (p_team_id, p_user_id, v_uid, now() + interval '14 days') returning id into v_id;
  exception when unique_violation then perform private.fail('already_requested', 409);
  end;
  perform private.notify(p_user_id, 'team_invite', 'Team invite', 'You were invited to join ' || t.name || '.',
                         jsonb_build_object('team_id', p_team_id, 'invite_id', v_id));
  return v_id;
end;
$$;

create or replace function public.invite_by_phone(p_team_id uuid, p_phone text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  v_norm text := private.norm_phone(p_phone);
  v_hash bytea; v_id uuid; v_target uuid;
begin
  perform private.rate_limit('invite_phone', 20, interval '1 day');
  if not private.is_team_admin(p_team_id, v_uid) then perform private.fail('forbidden', 403); end if;
  if v_norm is null or not exists (select 1 from public.teams where id = p_team_id and status = 'active') then
    perform private.fail('validation', 400);
  end if;
  if (select count(*) from public.team_member_invites where team_id = p_team_id and status = 'pending') >= 50 then
    perform private.fail('limit_reached', 409);
  end if;
  v_hash := sha256(convert_to(v_norm, 'UTF8'));
  begin
    insert into public.team_member_invites (team_id, phone_hash, phone_mask, invited_by, expires_at)
    values (p_team_id, v_hash, '+' || left(v_norm, 5) || repeat('X', length(v_norm) - 5), v_uid, now() + interval '14 days')
    returning id into v_id;
  exception when unique_violation then perform private.fail('already_requested', 409);
  end;
  -- if that number already belongs to a verified user, tell them right away (the invite itself reveals nothing about who it is)
  select p.id into v_target from auth.users u join public.profiles p on p.id = u.id
   where private.norm_phone(u.phone) = v_norm and p.phone_verified and p.status = 'active' limit 1;
  if v_target is not null then
    perform private.notify(v_target, 'team_invite', 'Team invite', 'You were invited to join a team.',
                           jsonb_build_object('team_id', p_team_id, 'invite_id', v_id));
  end if;
  return v_id;
end;
$$;

create or replace function public.cancel_team_member_invite(p_invite_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user(); i public.team_member_invites%rowtype;
begin
  select * into i from public.team_member_invites where id = p_invite_id for update;
  if not found or not private.is_team_admin(i.team_id, v_uid) then perform private.fail('not_found', 404); end if;
  if i.status <> 'pending' then perform private.fail('invalid_state', 409); end if;
  update public.team_member_invites set status = 'cancelled' where id = i.id;
end;
$$;

create or replace function public.list_team_member_invites(p_team_id uuid)
returns table (id uuid, kind text, display text, status text, expires_at timestamptz, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user();
begin
  if not private.is_team_admin(p_team_id, v_uid) then perform private.fail('forbidden', 403); end if;
  return query
    select i.id, case when i.invited_user is not null then 'user' else 'phone' end,
           coalesce(p.display_name, i.phone_mask),
           case when i.status = 'pending' and i.expires_at < now() then 'expired' else i.status end,
           i.expires_at, i.created_at
      from public.team_member_invites i left join public.profiles p on p.id = i.invited_user
     where i.team_id = p_team_id order by i.created_at desc limit 100;
end;
$$;

create or replace function private.my_phone_hash(p_user uuid)
returns bytea
language sql
stable
security definer
set search_path = ''
as $$
  select sha256(convert_to(private.norm_phone(u.phone), 'UTF8'))
    from auth.users u join public.profiles p on p.id = u.id
   where u.id = p_user and p.phone_verified and private.norm_phone(u.phone) is not null
$$;

create or replace function public.list_my_team_invites()
returns table (id uuid, team_id uuid, team_name text, sport_id smallint, invited_by_name text, expires_at timestamptz, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user(); v_hash bytea := private.my_phone_hash(v_uid);
begin
  return query
    select i.id, t.id, t.name, t.sport_id, p.display_name, i.expires_at, i.created_at
      from public.team_member_invites i
      join public.teams t on t.id = i.team_id and t.status = 'active'
      left join public.profiles p on p.id = i.invited_by
     where i.status = 'pending' and i.expires_at > now()
       and (i.invited_user = v_uid or (v_hash is not null and i.phone_hash = v_hash))
     order by i.created_at desc limit 50;
end;
$$;

create or replace function public.respond_team_member_invite(p_invite_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true); v_hash bytea := private.my_phone_hash(v_uid);
  i public.team_member_invites%rowtype; t public.teams%rowtype;
begin
  select * into i from public.team_member_invites where id = p_invite_id for update;
  if not found or not (i.invited_user = v_uid or (v_hash is not null and i.phone_hash = v_hash)) then
    perform private.fail('not_found', 404);
  end if;
  if i.status <> 'pending' or i.expires_at <= now() then perform private.fail('invalid_state', 409); end if;
  select * into t from public.teams where id = i.team_id and status = 'active' for update;
  if not found then perform private.fail('not_found', 404); end if;
  if p_accept then
    if private.is_blocked_between(v_uid, t.created_by) then perform private.fail('not_found', 404); end if;
    if private.is_team_member(t.id, v_uid) then perform private.fail('already_member', 409); end if;
    if private.team_member_count(t.id) >= t.team_size then perform private.fail('team_full', 409); end if;
    insert into public.team_members (team_id, user_id, role) values (t.id, v_uid, 'player');
    update public.team_join_requests set status = 'accepted', decided_at = now()
     where team_id = t.id and user_id = v_uid and status = 'pending';
  end if;
  update public.team_member_invites
     set status = case when p_accept then 'accepted' else 'declined' end,
         invited_user = coalesce(invited_user, case when p_accept then v_uid end),
         phone_hash = case when p_accept and invited_user is null then null else phone_hash end
   where id = i.id;
  perform private.notify_team_admins(t.id, case when p_accept then 'invite_accepted' else 'invite_declined' end,
    case when p_accept then 'Invite accepted' else 'Invite declined' end, 'A player answered your team invite.',
    jsonb_build_object('team_id', t.id));
end;
$$;

-- =====================================================================
-- RPCs: live scores
-- =====================================================================
create or replace function public.set_live_score(
  p_match_id uuid, p_a_primary int, p_a_secondary int, p_b_primary int, p_b_secondary int,
  p_status_text text default null, p_is_live boolean default true)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  v_text text := private.v_opt_text(p_status_text, 60);
  m public.matches%rowtype;
begin
  perform private.rate_limit('live_score', 600, interval '1 day');
  select * into m from public.matches where id = p_match_id for update;
  if not found then perform private.fail('not_found', 404); end if;
  if private.admin_team_in_match(p_match_id, v_uid) is null then perform private.fail('forbidden', 403); end if;
  if m.status <> 'scheduled' or m.starts_at > now() or m.starts_at < now() - interval '12 hours' then
    perform private.fail('invalid_state', 409);
  end if;
  if coalesce(p_a_primary, -1) not between 0 and 9999 or coalesce(p_b_primary, -1) not between 0 and 9999
     or (p_a_secondary is not null and p_a_secondary not between 0 and 99)
     or (p_b_secondary is not null and p_b_secondary not between 0 and 99) then
    perform private.fail('validation', 400);
  end if;
  insert into public.match_live (match_id, a_primary, a_secondary, b_primary, b_secondary, status_text, is_live, updated_by)
  values (p_match_id, p_a_primary, p_a_secondary, p_b_primary, p_b_secondary, v_text, coalesce(p_is_live, true), v_uid)
  on conflict (match_id) do update set a_primary = excluded.a_primary, a_secondary = excluded.a_secondary,
    b_primary = excluded.b_primary, b_secondary = excluded.b_secondary, status_text = excluded.status_text,
    is_live = excluded.is_live, updated_by = excluded.updated_by, updated_at = now();
end;
$$;

create or replace function public.list_live_matches(p_limit int default 10)
returns table (match_id uuid, sport_id smallint, team_a_name text, team_b_name text, a_primary int, a_secondary int,
               b_primary int, b_secondary int, status_text text, ground_name text, updated_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_user();
  return query
    select m.id, m.sport_id, ta.name, tb.name, l.a_primary, l.a_secondary, l.b_primary, l.b_secondary, l.status_text, m.ground_name, l.updated_at
      from public.match_live l
      join public.matches m on m.id = l.match_id and m.status = 'scheduled'
      join public.teams ta on ta.id = m.team_a join public.teams tb on tb.id = m.team_b
     where l.is_live and l.updated_at > now() - interval '6 hours' and private.can_view_live(m.id)
     order by l.updated_at desc limit least(greatest(coalesce(p_limit, 10), 1), 20);
end;
$$;

-- ===== 20260101000009_features_b.sql =====
-- =====================================================================
-- NSL - 0009b Features: leagues, leaderboards, admin moderation
-- =====================================================================

-- ---------------- leagues ----------------
create or replace function public.admin_create_league(
  p_name text, p_sport_id smallint, p_description text, p_starts_on date, p_ends_on date,
  p_registration_closes_at timestamptz default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_admin();
  v_name text := private.v_text(p_name, 3, 60);
  v_desc text := private.v_opt_text(p_description, 280);
  v_id uuid;
begin
  if not exists (select 1 from public.sports where id = p_sport_id) or p_starts_on is null or p_ends_on is null
     or p_ends_on < p_starts_on or p_ends_on > p_starts_on + 366 then
    perform private.fail('validation', 400);
  end if;
  begin
    insert into public.leagues (name, sport_id, description, starts_on, ends_on, registration_closes_at, created_by)
    values (v_name, p_sport_id, v_desc, p_starts_on, p_ends_on, p_registration_closes_at, v_uid) returning id into v_id;
  exception when unique_violation then perform private.fail('name_taken', 409);
  end;
  perform private.audit('league_create', 'league', v_id::text);
  return v_id;
end;
$$;

create or replace function public.admin_set_league_status(p_league_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_admin();
begin
  if p_status not in ('upcoming', 'active', 'finished', 'cancelled') then perform private.fail('validation', 400); end if;
  update public.leagues set status = p_status where id = p_league_id;
  if not found then perform private.fail('not_found', 404); end if;
  perform private.audit('league_status', 'league', p_league_id::text, jsonb_build_object('status', p_status));
end;
$$;

create or replace function public.list_leagues(p_sport smallint default null, p_status text default null)
returns table (id uuid, name text, sport_id smallint, description text, starts_on date, ends_on date,
               registration_closes_at timestamptz, status text, teams_count int, my_team_joined boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_user();
  return query
    select l.id, l.name, l.sport_id, l.description, l.starts_on, l.ends_on, l.registration_closes_at, l.status,
           (select count(*)::int from public.league_teams lt where lt.league_id = l.id),
           exists (select 1 from public.league_teams lt where lt.league_id = l.id and private.is_team_member(lt.team_id))
      from public.leagues l
     where l.status <> 'cancelled' and (p_sport is null or l.sport_id = p_sport) and (p_status is null or l.status = p_status)
     order by l.starts_on desc limit 50;
end;
$$;

create or replace function public.join_league(p_league_id uuid, p_team_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user(true); l public.leagues%rowtype; t public.teams%rowtype;
begin
  perform private.rate_limit('join_league', 20, interval '1 day');
  select * into t from public.teams where id = p_team_id and status = 'active';
  if not found or not private.is_team_captain(p_team_id, v_uid) then perform private.fail('forbidden', 403); end if;
  select * into l from public.leagues where id = p_league_id and status in ('upcoming', 'active') for update;
  if not found or l.sport_id <> t.sport_id then perform private.fail('not_found', 404); end if;
  if l.registration_closes_at is not null and l.registration_closes_at < now() then perform private.fail('registration_closed', 409); end if;
  if (select count(*) from public.league_teams where league_id = p_league_id) >= 64 then perform private.fail('league_full', 409); end if;
  insert into public.league_teams (league_id, team_id) values (p_league_id, p_team_id) on conflict do nothing;
end;
$$;

create or replace function public.leave_league(p_league_id uuid, p_team_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user(true);
begin
  if not private.is_team_captain(p_team_id, v_uid) then perform private.fail('forbidden', 403); end if;
  if exists (select 1 from public.matches m where m.league_id = p_league_id and p_team_id in (m.team_a, m.team_b)
              and m.status in ('scheduled', 'awaiting_result', 'completed', 'disputed'))
     or exists (select 1 from public.challenges c where c.league_id = p_league_id and c.team_id = p_team_id and c.status = 'open') then
    perform private.fail('has_active_matches', 409);
  end if;
  delete from public.league_teams where league_id = p_league_id and team_id = p_team_id;
end;
$$;

create or replace function public.league_standings(p_league_id uuid)
returns table (rank int, team_id uuid, team_name text, logo_path text, played int, won int, drawn int, lost int,
               goals_for int, goals_against int, points int)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_user();
  if not exists (select 1 from public.leagues where id = p_league_id and status <> 'cancelled') then perform private.fail('not_found', 404); end if;
  return query
  with res as (
    select m.team_a, m.team_b, r.a_primary, r.b_primary, r.winner
      from public.matches m join public.match_results r on r.match_id = m.id
     where m.league_id = p_league_id and m.status = 'completed' and r.status = 'confirmed' and r.winner <> 'no_result'),
  g as (
    select team_a as tid, a_primary as gf, b_primary as ga, case winner when 'team_a' then 3 when 'draw' then 1 else 0 end as pts,
           (winner = 'team_a')::int as w, (winner = 'draw')::int as d, (winner = 'team_b')::int as l from res
    union all
    select team_b, b_primary, a_primary, case winner when 'team_b' then 3 when 'draw' then 1 else 0 end,
           (winner = 'team_b')::int, (winner = 'draw')::int, (winner = 'team_a')::int from res),
  tab as (
    select lt.team_id as tid, t.name as tname, t.logo_path as logo,
           count(g.tid)::int as pl, coalesce(sum(g.w), 0)::int as w, coalesce(sum(g.d), 0)::int as d, coalesce(sum(g.l), 0)::int as l,
           coalesce(sum(g.gf), 0)::int as gf, coalesce(sum(g.ga), 0)::int as ga, coalesce(sum(g.pts), 0)::int as pts
      from public.league_teams lt join public.teams t on t.id = lt.team_id and t.status = 'active'
      left join g on g.tid = lt.team_id
     where lt.league_id = p_league_id group by lt.team_id, t.name, t.logo_path)
  select (row_number() over (order by tab.pts desc, (tab.gf - tab.ga) desc, tab.gf desc, tab.tname))::int,
         tab.tid, tab.tname, tab.logo, tab.pl, tab.w, tab.d, tab.l, tab.gf, tab.ga, tab.pts
    from tab order by 1;
end;
$$;

-- ---------------- leaderboards ("see how your team ranks") ----------------
create or replace function public.team_leaderboard(p_sport smallint default null, p_limit int default 20, p_offset int default 0)
returns table (rank bigint, team_id uuid, team_name text, logo_path text, sport_id smallint, played int, won int, points int, rating_avg numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_user();
  return query
    select row_number() over (order by (s.won * 3 + s.draw) desc, s.won desc, t.name),
           t.id, t.name, t.logo_path, t.sport_id, s.played, s.won, (s.won * 3 + s.draw)::int, s.rating_avg
      from public.teams t join public.team_stats s on s.team_id = t.id
     where t.status = 'active' and t.is_public and s.played >= 3 and (p_sport is null or t.sport_id = p_sport)
     order by 1
     limit least(greatest(coalesce(p_limit, 20), 1), 50) offset least(greatest(coalesce(p_offset, 0), 0), 1000);
end;
$$;

create or replace function public.player_leaderboard(p_limit int default 20, p_offset int default 0)
returns table (rank bigint, user_id uuid, display_name text, avatar_path text, matches_played int, rating_avg numeric, r_count int)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_user();
  return query
    select row_number() over (order by s.rating_avg desc, s.r_count desc, p.display_name),
           p.id, p.display_name, p.avatar_path, s.matches_played, s.rating_avg, s.r_count
      from public.profiles p join public.player_stats s on s.user_id = p.id
     where p.status = 'active' and p.is_public and p.discoverable and s.r_count >= 5
       and not private.is_blocked_between(auth.uid(), p.id)
     order by 1
     limit least(greatest(coalesce(p_limit, 20), 1), 50) offset least(greatest(coalesce(p_offset, 0), 0), 1000);
end;
$$;

-- =====================================================================
-- Admin moderation (platform_admins only; every action is audited)
-- =====================================================================
create or replace function public.admin_list_reports(p_status text default 'open', p_limit int default 30, p_offset int default 0)
returns table (id uuid, reporter_id uuid, reporter_name text, target_type text, target_id text, reason text,
               details text, status text, admin_note text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_admin();
  return query
    select r.id, r.reporter_id, p.display_name, r.target_type, r.target_id, r.reason, r.details, r.status, r.admin_note, r.created_at
      from public.reports r join public.profiles p on p.id = r.reporter_id
     where p_status is null or r.status = p_status
     order by r.created_at desc
     limit least(greatest(coalesce(p_limit, 30), 1), 100) offset least(greatest(coalesce(p_offset, 0), 0), 5000);
end;
$$;

create or replace function public.admin_resolve_report(p_report_id uuid, p_status text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_admin(); v_note text := private.v_opt_text(p_note, 500);
begin
  if p_status not in ('reviewing', 'closed') then perform private.fail('validation', 400); end if;
  update public.reports set status = p_status, admin_note = v_note, resolved_by = v_uid,
         resolved_at = case when p_status = 'closed' then now() end where id = p_report_id;
  if not found then perform private.fail('not_found', 404); end if;
  perform private.audit('report_resolve', 'report', p_report_id::text, jsonb_build_object('status', p_status));
end;
$$;

create or replace function public.admin_set_user_status(p_user_id uuid, p_status text, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_admin(); v_reason text := private.v_opt_text(p_reason, 300); cur text;
begin
  if p_status not in ('active', 'suspended') or p_user_id = v_uid then perform private.fail('validation', 400); end if;
  if exists (select 1 from private.platform_admins where user_id = p_user_id) then perform private.fail('forbidden', 403); end if;
  select status into cur from public.profiles where id = p_user_id for update;
  if not found or cur = 'deleted' then perform private.fail('not_found', 404); end if;
  update public.profiles set status = p_status where id = p_user_id;
  if p_status = 'suspended' then
    update public.team_join_requests set status = 'cancelled', decided_at = now() where user_id = p_user_id and status = 'pending';
    update public.spot_requests set status = 'withdrawn' where user_id = p_user_id and status = 'pending';
    update public.team_member_invites set status = 'cancelled' where invited_user = p_user_id and status = 'pending';
    delete from public.device_tokens where user_id = p_user_id;
  end if;
  perform private.audit('user_status', 'profile', p_user_id::text, jsonb_build_object('status', p_status, 'reason', v_reason));
end;
$$;

create or replace function public.admin_hide_rating(p_kind text, p_id uuid, p_hidden boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_admin(); pr public.player_ratings%rowtype; tr public.team_ratings%rowtype; d int;
begin
  if p_hidden is null or p_kind not in ('player', 'team') then perform private.fail('validation', 400); end if;
  if p_kind = 'player' then
    select * into pr from public.player_ratings where id = p_id for update;
    if not found then perform private.fail('not_found', 404); end if;
    if pr.hidden <> p_hidden then
      d := case when p_hidden then -1 else 1 end;
      update public.player_ratings set hidden = p_hidden where id = p_id;
      update public.player_stats set r_count = r_count + d, skill_sum = skill_sum + d * pr.skill, teamwork_sum = teamwork_sum + d * pr.teamwork,
             punctuality_sum = punctuality_sum + d * pr.punctuality, sportsmanship_sum = sportsmanship_sum + d * pr.sportsmanship
       where user_id = pr.ratee_id;
    end if;
  else
    select * into tr from public.team_ratings where id = p_id for update;
    if not found then perform private.fail('not_found', 404); end if;
    if tr.hidden <> p_hidden then
      d := case when p_hidden then -1 else 1 end;
      update public.team_ratings set hidden = p_hidden where id = p_id;
      update public.team_stats set r_count = r_count + d, r_sum = r_sum + d * tr.stars, sportsmanship_sum = sportsmanship_sum + d * tr.sportsmanship,
             punctuality_sum = punctuality_sum + d * tr.punctuality, skill_sum = skill_sum + d * tr.skill,
             no_shows = greatest(no_shows + d * (case when tr.arrival = 'no_show' then 1 else 0 end), 0)
       where team_id = tr.team_id;
    end if;
  end if;
  perform private.audit('rating_hide', p_kind, p_id::text, jsonb_build_object('hidden', p_hidden));
end;
$$;

create or replace function public.admin_delete_post(p_post_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_admin();
begin
  update public.team_posts set deleted_at = now() where id = p_post_id and deleted_at is null;
  if not found then perform private.fail('not_found', 404); end if;
  perform private.audit('post_delete', 'post', p_post_id::text);
end;
$$;

create or replace function public.admin_verify_ground(p_ground_id uuid, p_verified boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_admin();
begin
  update public.grounds set verified = coalesce(p_verified, false) where id = p_ground_id;
  if not found then perform private.fail('not_found', 404); end if;
  perform private.audit('ground_verify', 'ground', p_ground_id::text, jsonb_build_object('verified', p_verified));
end;
$$;

-- ===== 20260101000009_features_c.sql =====
-- =====================================================================
-- NSL - 0009c Read APIs: chats, my matches, rating tasks, profiles, squads, search, public cards
-- =====================================================================

-- ---------------- chat list ----------------
create or replace function public.list_my_chats(p_q text default null, p_limit int default 30, p_offset int default 0)
returns table (conversation_id uuid, kind text, title text, match_id uuid, team_id uuid, starts_at timestamptz,
               last_body text, last_at timestamptz, last_sender text, unread_count int, muted boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user();
begin
  return query
  select * from (
    select c.id, c.kind,
           case c.kind when 'team' then t.name else coalesce(opp.name, 'Match chat') end as title,
           c.match_id, c.team_id, m.starts_at,
           lm.body, coalesce(lm.created_at, c.created_at) as last_at, lm.display_name,
           (select count(*)::int from public.messages x where x.conversation_id = c.id and x.id > 0
               and x.created_at > cm.last_read_at and x.sender_id <> v_uid and x.deleted_at is null),
           cm.muted
      from public.conversation_members cm
      join public.conversations c on c.id = cm.conversation_id
      left join public.teams t on t.id = c.team_id
      left join public.matches m on m.id = c.match_id
      left join lateral (select tm.team_id from public.team_members tm
                          where tm.user_id = v_uid and tm.team_id in (m.team_a, m.team_b) limit 1) mine on true
      left join public.teams opp on opp.id = case when mine.team_id = m.team_a then m.team_b else m.team_a end
      left join lateral (select ms.body, ms.created_at, p.display_name from public.messages ms
                           join public.profiles p on p.id = ms.sender_id
                          where ms.conversation_id = c.id order by ms.id desc limit 1) lm on true
     where cm.user_id = v_uid
  ) q
  where p_q is null or q.title ilike '%' || private.like_escape(left(p_q, 40)) || '%' escape '\'
  order by q.last_at desc
  limit least(greatest(coalesce(p_limit, 30), 1), 50) offset least(greatest(coalesce(p_offset, 0), 0), 1000);
end;
$$;

-- ---------------- my matches (Upcoming / Played / Cancelled) ----------------
create or replace function public.list_my_matches(p_tab text default 'upcoming', p_limit int default 30, p_offset int default 0)
returns table (match_id uuid, status text, sport_id smallint, starts_at timestamptz, ground_name text, format text,
               my_team_id uuid, my_team_name text, opponent_team_id uuid, opponent_name text,
               my_score int, opponent_score int, result text, result_status text, cancel_reason text, league_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user();
begin
  if p_tab not in ('upcoming', 'played', 'cancelled') then perform private.fail('validation', 400); end if;
  return query
  select * from (
    select m.id, m.status, m.sport_id, m.starts_at, m.ground_name, m.format, mt.id, mt.name, ot.id, ot.name,
           case when r.status = 'confirmed' then (case when mt.id = m.team_a then r.a_primary else r.b_primary end) end,
           case when r.status = 'confirmed' then (case when mt.id = m.team_a then r.b_primary else r.a_primary end) end,
           case when m.status = 'completed' and r.winner is not null then
                  case when r.winner = 'draw' then 'draw' when r.winner = 'no_result' then 'no_result'
                       when (r.winner = 'team_a') = (mt.id = m.team_a) then 'won' else 'lost' end end,
           r.status, m.cancel_reason, m.league_id
      from public.matches m
      cross join lateral (select coalesce(
              (select mp.team_id from public.match_players mp where mp.match_id = m.id and mp.user_id = v_uid),
              (select tm.team_id from public.team_members tm where tm.user_id = v_uid and tm.team_id in (m.team_a, m.team_b) limit 1)) as tid) me
      join public.teams mt on mt.id = me.tid
      join public.teams ot on ot.id = case when me.tid = m.team_a then m.team_b else m.team_a end
      left join public.match_results r on r.match_id = m.id
     where m.id in (select mp.match_id from public.match_players mp where mp.user_id = v_uid
                    union
                    select m2.id from public.matches m2 join public.team_members tm on tm.team_id in (m2.team_a, m2.team_b)
                     where tm.user_id = v_uid and tm.role in ('captain', 'vice_captain'))
       and ((p_tab = 'upcoming'  and m.status in ('scheduled', 'awaiting_result'))
         or (p_tab = 'played'    and m.status in ('completed', 'disputed'))
         or (p_tab = 'cancelled' and m.status = 'cancelled'))
  ) q
  order by case when p_tab = 'upcoming' then q.starts_at end asc, q.starts_at desc
  limit least(greatest(coalesce(p_limit, 30), 1), 50) offset least(greatest(coalesce(p_offset, 0), 0), 1000);
end;
$$;

-- ---------------- "Rate players from the last match" ----------------
create or replace function public.list_rating_tasks()
returns table (match_id uuid, completed_at timestamptz, opponent_team_id uuid, opponent_name text, players_unrated int, team_rated boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user();
begin
  return query
  select m.id, m.completed_at, ot.id, ot.name,
         (select count(*)::int from public.match_players o where o.match_id = m.id and o.user_id <> v_uid
             and not exists (select 1 from public.player_ratings pr where pr.match_id = m.id and pr.rater_id = v_uid and pr.ratee_id = o.user_id)),
         exists (select 1 from public.team_ratings tr where tr.match_id = m.id and tr.rater_id = v_uid and tr.team_id = ot.id)
    from public.matches m
    join public.match_players mp on mp.match_id = m.id and mp.user_id = v_uid
    join public.teams ot on ot.id = case when mp.team_id = m.team_a then m.team_b else m.team_a end
   where m.status = 'completed' and m.completed_at > now() - interval '7 days'
   order by m.completed_at desc limit 20;
end;
$$;

-- ---------------- admin inboxes ----------------
create or replace function public.list_join_requests(p_team_id uuid)
returns table (request_id uuid, user_id uuid, display_name text, avatar_path text, "position" text, skill text,
               matches_played int, reliability_pct numeric, message text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user();
begin
  if not private.is_team_admin(p_team_id, v_uid) then perform private.fail('forbidden', 403); end if;
  return query
  select r.id, p.id, p.display_name, p.avatar_path, ps.position, ps.skill, s.matches_played, s.reliability_pct, r.message, r.created_at
    from public.team_join_requests r
    join public.teams t on t.id = r.team_id
    join public.profiles p on p.id = r.user_id and p.status = 'active'
    left join public.player_sports ps on ps.user_id = p.id and ps.sport_id = t.sport_id
    left join public.player_stats s on s.user_id = p.id
   where r.team_id = p_team_id and r.status = 'pending' order by r.created_at limit 100;
end;
$$;

create or replace function public.list_spot_requests(p_team_id uuid)
returns table (request_id uuid, spot_post_id uuid, match_id uuid, starts_at timestamptz, user_id uuid, display_name text,
               avatar_path text, "position" text, matches_played int, reliability_pct numeric, message text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user();
begin
  if not private.is_team_admin(p_team_id, v_uid) then perform private.fail('forbidden', 403); end if;
  return query
  select r.id, sp.id, sp.match_id, sp.starts_at, p.id, p.display_name, p.avatar_path, r.position, s.matches_played, s.reliability_pct, r.message, r.created_at
    from public.spot_requests r
    join public.spot_posts sp on sp.id = r.spot_post_id and sp.team_id = p_team_id
    join public.profiles p on p.id = r.user_id and p.status = 'active'
    left join public.player_stats s on s.user_id = p.id
   where r.status = 'pending' order by r.created_at limit 100;
end;
$$;

-- ---------------- team squad / team profile / player profile ----------------
create or replace function public.get_team_squad(p_team_id uuid)
returns table (user_id uuid, display_name text, avatar_path text, role text, "position" text, matches_played int, rating_avg numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_user();
  if not private.can_view_team(p_team_id) then perform private.fail('not_found', 404); end if;
  return query
  select case when private.can_see_profile(tm.user_id) then tm.user_id end,
         case when private.can_see_profile(tm.user_id) then p.display_name else 'Private player' end,
         case when private.can_see_profile(tm.user_id) then p.avatar_path end,
         tm.role, tm.position, s.matches_played, s.rating_avg
    from public.team_members tm
    join public.profiles p on p.id = tm.user_id
    left join public.player_stats s on s.user_id = tm.user_id
   where tm.team_id = p_team_id
   order by case tm.role when 'captain' then 0 when 'vice_captain' then 1 else 2 end, tm.joined_at;
end;
$$;

create or replace function public.get_team_profile(p_team_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user(); t public.teams%rowtype; v jsonb;
begin
  if not private.can_view_team(p_team_id) then perform private.fail('not_found', 404); end if;
  select * into t from public.teams where id = p_team_id;
  select jsonb_build_object(
    'id', t.id, 'name', t.name, 'slug', t.slug, 'sport_id', t.sport_id, 'skill', t.skill, 'home_area', t.home_area,
    'home_ground', t.home_ground, 'logo_path', t.logo_path, 'about', t.about, 'team_size', t.team_size, 'is_public', t.is_public,
    'members', private.team_member_count(t.id), 'is_full', private.team_member_count(t.id) >= t.team_size,
    'admin_name', (select case when private.can_see_profile(tm.user_id) then p.display_name else 'Admin' end
                     from public.team_members tm join public.profiles p on p.id = tm.user_id
                    where tm.team_id = t.id and tm.role = 'captain'),
    'stats', (select to_jsonb(x) from (select played, won, lost, draw, rating_avg, r_count, sportsmanship_avg, punctuality_avg,
                                              skill_avg, reliability_pct from public.team_stats where team_id = t.id) x),
    'looking_for', (select coalesce(jsonb_agg(distinct pos), '[]'::jsonb) from public.spot_posts sp, unnest(sp.positions) pos
                     where sp.team_id = t.id and sp.status = 'open' and sp.starts_at > now()),
    'posts', (select coalesce(jsonb_agg(q), '[]'::jsonb) from (
                select tp.id, tp.kind, tp.body, tp.image_path, tp.like_count, tp.created_at,
                       case when private.can_see_profile(tp.author_id) then pa.display_name else 'Admin' end as author_name,
                       exists (select 1 from public.team_post_likes l where l.post_id = tp.id and l.user_id = v_uid) as liked
                  from public.team_posts tp left join public.profiles pa on pa.id = tp.author_id
                 where tp.team_id = t.id and tp.deleted_at is null order by tp.created_at desc limit 10) q),
    'my_role', private.team_role(t.id, v_uid),
    'my_join_request', (select r.status from public.team_join_requests r where r.team_id = t.id and r.user_id = v_uid and r.status = 'pending')
  ) into v;
  return v;
end;
$$;

create or replace function public.get_player_profile(p_user_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_user(); p public.profiles%rowtype; v jsonb;
begin
  if not private.can_see_profile(p_user_id) then perform private.fail('not_found', 404); end if;
  select * into p from public.profiles where id = p_user_id;
  select jsonb_build_object(
    'id', p.id, 'display_name', p.display_name, 'avatar_path', p.avatar_path, 'bio', p.bio, 'is_me', p.id = v_uid,
    'area', (select a.area_label from public.profile_areas a where a.user_id = p.id and (a.show_area or p.id = v_uid)),
    'sports', (select coalesce(jsonb_agg(jsonb_build_object('sport_id', ps.sport_id, 'skill', ps.skill, 'position', ps.position)), '[]'::jsonb)
                 from public.player_sports ps where ps.user_id = p.id),
    'stats', (select to_jsonb(x) from (select matches_played, wins, losses, draws, r_count, skill_avg, teamwork_avg,
                                              punctuality_avg, sportsmanship_avg, rating_avg, reliability_pct
                                         from public.player_stats where user_id = p.id) x),
    'teams', (select coalesce(jsonb_agg(jsonb_build_object('team_id', t.id, 'name', t.name, 'sport_id', t.sport_id, 'role', tm.role,
                                                           'rating_avg', ts.rating_avg)), '[]'::jsonb)
                from public.team_members tm join public.teams t on t.id = tm.team_id and t.status = 'active'
                left join public.team_stats ts on ts.team_id = t.id
               where tm.user_id = p.id and (t.is_public or private.is_team_member(t.id))),
    'reviews', (select coalesce(jsonb_agg(q), '[]'::jsonb) from (
                  select case when private.can_see_profile(pr.rater_id) then rp.display_name else 'Player' end as rater,
                         round((pr.skill + pr.teamwork + pr.punctuality + pr.sportsmanship) / 4.0)::int as stars,
                         pr.comment, pr.created_at
                    from public.player_ratings pr join public.profiles rp on rp.id = pr.rater_id
                   where pr.ratee_id = p.id and not pr.hidden and pr.comment is not null
                   order by pr.created_at desc limit 10) q),
    'can_rate', p.id <> v_uid and exists (
                  select 1 from public.match_players a join public.match_players b on b.match_id = a.match_id
                    join public.matches m on m.id = a.match_id
                   where a.user_id = v_uid and b.user_id = p.id and m.status = 'completed' and m.completed_at > now() - interval '7 days'
                     and not exists (select 1 from public.player_ratings x where x.match_id = m.id and x.rater_id = v_uid and x.ratee_id = p.id))
  ) into v;
  return v;
end;
$$;

-- =====================================================================
-- Search (SECURITY INVOKER: RLS decides what is visible)
-- =====================================================================
create or replace function public.search_challenges(
  p_sport smallint default null, p_lat numeric default null, p_lng numeric default null,
  p_radius_km numeric default 25, p_from timestamptz default null, p_to timestamptz default null,
  p_skill text default null, p_limit int default 20, p_offset int default 0, p_league uuid default null)
returns table (id uuid, team_id uuid, team_name text, team_logo_path text, team_rating_avg numeric, team_reliability_pct numeric,
               team_played int, sport_id smallint, ground_name text, lat numeric, lng numeric, starts_at timestamptz,
               players_per_side smallint, skill text, format text, notes text, league_id uuid, distance_km numeric,
               is_mine boolean, my_request_status text, total_count bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with q as (
    select c.id, c.team_id, t.name as team_name, t.logo_path, s.rating_avg, s.reliability_pct, s.played, c.sport_id, c.ground_name,
           c.lat::numeric as lat, c.lng::numeric as lng, c.starts_at, c.players_per_side, c.skill, c.format, c.notes, c.league_id,
           case when p_lat is null or p_lng is null then null else private.km(p_lat, p_lng, c.lat, c.lng) end as dist,
           private.is_team_admin(c.team_id) as mine,
           (select cr.status from public.challenge_requests cr
             where cr.challenge_id = c.id and private.is_team_admin(cr.team_id) order by cr.created_at desc limit 1) as req
      from public.challenges c
      join public.teams t on t.id = c.team_id
      left join public.team_stats s on s.team_id = c.team_id
     where c.status = 'open' and c.starts_at > now()
       and (p_sport is null or c.sport_id = p_sport) and (p_skill is null or c.skill = p_skill)
       and (p_from is null or c.starts_at >= p_from) and (p_to is null or c.starts_at <= p_to)
       and (p_league is null or c.league_id = p_league))
  select q.id, q.team_id, q.team_name, q.logo_path, q.rating_avg, q.reliability_pct, q.played, q.sport_id, q.ground_name, q.lat, q.lng,
         q.starts_at, q.players_per_side, q.skill, q.format, q.notes, q.league_id, q.dist, q.mine, q.req, count(*) over ()
    from q
   where q.dist is null or q.dist <= least(greatest(coalesce(p_radius_km, 25), 1), 100)
   order by q.starts_at, q.id
   limit least(greatest(coalesce(p_limit, 20), 1), 50) offset least(greatest(coalesce(p_offset, 0), 0), 1000)
$$;

create or replace function public.search_teams(
  p_q text default null, p_sport smallint default null, p_skill text default null,
  p_lat numeric default null, p_lng numeric default null, p_radius_km numeric default null,
  p_sort text default 'top', p_limit int default 20, p_offset int default 0)
returns table (id uuid, name text, slug text, sport_id smallint, skill text, home_area text, logo_path text, team_size smallint,
               members int, rating_avg numeric, r_count int, reliability_pct numeric, distance_km numeric, is_full boolean,
               my_membership text, total_count bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with q as (
    select t.id, t.name, t.slug, t.sport_id, t.skill, t.home_area, t.logo_path, t.team_size,
           (select count(*)::int from public.team_members tm where tm.team_id = t.id) as members,
           s.rating_avg, s.r_count, s.reliability_pct,
           case when p_lat is null or p_lng is null or t.home_lat is null then null else private.km(p_lat, p_lng, t.home_lat, t.home_lng) end as dist,
           case when private.is_team_member(t.id) then 'member'
                when exists (select 1 from public.team_join_requests r where r.team_id = t.id and r.user_id = auth.uid() and r.status = 'pending') then 'pending' end as mem
      from public.teams t left join public.team_stats s on s.team_id = t.id
     where t.status = 'active' and t.is_public
       and (p_sport is null or t.sport_id = p_sport) and (p_skill is null or t.skill = p_skill)
       and (p_q is null or t.name ilike '%' || private.like_escape(left(p_q, 40)) || '%' escape '\'))
  select q.id, q.name, q.slug, q.sport_id, q.skill, q.home_area, q.logo_path, q.team_size, q.members, q.rating_avg, q.r_count,
         q.reliability_pct, q.dist, q.members >= q.team_size, q.mem, count(*) over ()
    from q
   where p_radius_km is null or q.dist is null or q.dist <= least(greatest(p_radius_km, 1), 100)
   order by case when p_sort = 'distance' then q.dist end asc nulls last,
            case when p_sort = 'name' then q.name end asc,
            q.rating_avg desc nulls last, q.r_count desc, q.name
   limit least(greatest(coalesce(p_limit, 20), 1), 50) offset least(greatest(coalesce(p_offset, 0), 0), 1000)
$$;

create or replace function public.search_players(
  p_q text default null, p_sport smallint default null, p_skill text default null,
  p_lat numeric default null, p_lng numeric default null, p_radius_km numeric default null,
  p_sort text default 'top', p_limit int default 20, p_offset int default 0)
returns table (id uuid, display_name text, avatar_path text, "position" text, skill text, matches_played int, rating_avg numeric,
               r_count int, reliability_pct numeric, distance_km numeric, area_label text, is_me boolean, total_count bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with q as (
    select p.id, p.display_name, p.avatar_path, ps.position, ps.skill, s.matches_played, s.rating_avg, s.r_count, s.reliability_pct,
           private.user_distance_km(p.id, p_lat, p_lng) as dist, a.area_label, p.id = auth.uid() as me
      from public.profiles p
      left join public.player_stats s on s.user_id = p.id
      left join public.profile_areas a on a.user_id = p.id and a.show_area
      left join lateral (select x.position, x.skill, x.sport_id from public.player_sports x
                          where x.user_id = p.id and (p_sport is null or x.sport_id = p_sport) order by x.sport_id limit 1) ps on true
     where p.status = 'active' and p.discoverable and p.is_public
       and (p_sport is null or ps.sport_id is not null) and (p_skill is null or ps.skill = p_skill)
       and (p_q is null or p.display_name ilike '%' || private.like_escape(left(p_q, 40)) || '%' escape '\'))
  select q.id, q.display_name, q.avatar_path, q.position, q.skill, q.matches_played, q.rating_avg, q.r_count, q.reliability_pct,
         q.dist, q.area_label, q.me, count(*) over ()
    from q
   where p_radius_km is null or p_lat is null or q.dist is null or q.dist <= least(greatest(p_radius_km, 1), 100)
   order by case when p_sort = 'distance' then q.dist end asc nulls last,
            case when p_sort = 'name' then q.display_name end asc,
            q.rating_avg desc nulls last, q.r_count desc, q.display_name
   limit least(greatest(coalesce(p_limit, 20), 1), 50) offset least(greatest(coalesce(p_offset, 0), 0), 1000)
$$;

create or replace function public.search_spots(
  p_sport smallint default null, p_lat numeric default null, p_lng numeric default null, p_radius_km numeric default 25,
  p_from timestamptz default null, p_to timestamptz default null, p_limit int default 20, p_offset int default 0)
returns table (spot_post_id uuid, team_id uuid, team_name text, team_skill text, sport_id smallint, players_per_side smallint,
               spots smallint, positions text[], min_skill text, note text, starts_at timestamptz, ground_name text,
               distance_km numeric, my_request_status text, total_count bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  with q as (
    select sp.id, sp.team_id, t.name as tname, t.skill as tskill, sp.sport_id, sp.players_per_side, sp.spots, sp.positions, sp.min_skill,
           sp.note, sp.starts_at, sp.ground_name,
           case when p_lat is null or p_lng is null or sp.lat is null then null else private.km(p_lat, p_lng, sp.lat, sp.lng) end as dist,
           (select sr.status from public.spot_requests sr where sr.spot_post_id = sp.id and sr.user_id = auth.uid()) as req
      from public.spot_posts sp join public.teams t on t.id = sp.team_id
     where sp.status = 'open' and sp.starts_at > now()
       and (p_sport is null or sp.sport_id = p_sport)
       and (p_from is null or sp.starts_at >= p_from) and (p_to is null or sp.starts_at <= p_to))
  select q.id, q.team_id, q.tname, q.tskill, q.sport_id, q.players_per_side, q.spots, q.positions, q.min_skill, q.note, q.starts_at,
         q.ground_name, q.dist, q.req, count(*) over ()
    from q
   where q.dist is null or q.dist <= least(greatest(coalesce(p_radius_km, 25), 1), 100)
   order by q.starts_at, q.id
   limit least(greatest(coalesce(p_limit, 20), 1), 50) offset least(greatest(coalesce(p_offset, 0), 0), 1000)
$$;

create or replace function public.search_grounds(
  p_q text default null, p_lat numeric default null, p_lng numeric default null, p_radius_km numeric default 25,
  p_limit int default 20, p_offset int default 0)
returns table (id uuid, name text, area_label text, lat numeric, lng numeric, verified boolean, distance_km numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from (
    select g.id, g.name, g.area_label, g.lat::numeric, g.lng::numeric, g.verified,
           case when p_lat is null or p_lng is null then null else private.km(p_lat, p_lng, g.lat, g.lng) end as dist
      from public.grounds g
     where (p_q is null or g.name ilike '%' || private.like_escape(left(p_q, 40)) || '%' escape '\'
            or g.area_label ilike '%' || private.like_escape(left(p_q, 40)) || '%' escape '\')
  ) q
  where q.dist is null or q.dist <= least(greatest(coalesce(p_radius_km, 25), 1), 100)
  order by q.verified desc, q.dist nulls last, q.name
  limit least(greatest(coalesce(p_limit, 20), 1), 50) offset least(greatest(coalesce(p_offset, 0), 0), 1000)
$$;

-- ---------------- public share cards (the only anon-callable functions) ----------------
create or replace function public.public_team_card(p_team_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('name', t.name, 'slug', t.slug, 'sport_id', t.sport_id, 'skill', t.skill, 'home_area', t.home_area,
           'played', s.played, 'won', s.won, 'rating_avg', s.rating_avg, 'r_count', s.r_count)
    from public.teams t join public.team_stats s on s.team_id = t.id
   where t.id = p_team_id and t.status = 'active' and t.is_public
$$;

create or replace function public.public_team_card_by_slug(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('name', t.name, 'slug', t.slug, 'sport_id', t.sport_id, 'skill', t.skill, 'home_area', t.home_area,
           'played', s.played, 'won', s.won, 'rating_avg', s.rating_avg, 'r_count', s.r_count)
    from public.teams t join public.team_stats s on s.team_id = t.id
   where t.slug = left(coalesce(p_slug, ''), 60) and t.status = 'active' and t.is_public
$$;

create or replace function public.public_player_card(p_user_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('display_name', p.display_name, 'matches_played', s.matches_played,
           'wins', s.wins, 'rating_avg', s.rating_avg, 'r_count', s.r_count)
    from public.profiles p join public.player_stats s on s.user_id = p.id
   where p.id = p_user_id and p.status = 'active' and p.is_public and p.discoverable
$$;

-- ===== 20260101000010_hardening.sql =====
-- =====================================================================
-- NSL - 0008 Hardening: function privileges, storage, realtime
-- =====================================================================
revoke create on schema public from public;

-- every function in public: nobody by default, then an explicit allow-list
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname
             from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.prokind = 'f' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
    if f.proname not in ('run_maintenance', 'public_team_card', 'public_team_card_by_slug', 'public_player_card') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
    if f.proname in ('public_team_card', 'public_team_card_by_slug', 'public_player_card') then
      execute format('grant execute on function %s to anon, authenticated', f.sig);
    end if;
  end loop;
end $$;

-- suspended / deleted accounts: one RESTRICTIVE policy per table, ANDed with every other policy
do $$
declare t record;
begin
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity loop
    execute format('drop policy if exists active_accounts_only on public.%I', t.relname);
    execute format('create policy active_accounts_only on public.%I as restrictive for all to authenticated using ((select private.is_active_user()))', t.relname);
  end loop;
end $$;

-- helpers used inside storage policies
grant execute on function private.try_uuid(text) to authenticated, service_role;
grant execute on function private.like_escape(text) to authenticated, service_role;  -- used by SECURITY INVOKER search functions
grant execute on function private.km(numeric, numeric, numeric, numeric) to authenticated, service_role;
grant execute on function private.user_distance_km(uuid, numeric, numeric) to authenticated, service_role;

-- ---------------- storage ----------------
do $$
begin
  if to_regclass('storage.objects') is null then return; end if;

  drop policy if exists active_accounts_only on storage.objects;
  create policy active_accounts_only on storage.objects as restrictive for all to authenticated using ((select private.is_active_user()));

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
    ('avatars',    'avatars',    false, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
    ('team-logos', 'team-logos', false, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
    ('post-images', 'post-images', false, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
  on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;

  -- avatars: <user_id>/<file>
  create policy avatars_read on storage.objects for select to authenticated
    using (bucket_id = 'avatars' and private.can_see_profile(private.try_uuid((storage.foldername(name))[1])));
  create policy avatars_insert on storage.objects for insert to authenticated
    with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text
                and name ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}\.(jpg|jpeg|png|webp)$');
  create policy avatars_update on storage.objects for update to authenticated
    using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
    with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
  create policy avatars_delete on storage.objects for delete to authenticated
    using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

  -- team logos: <team_id>/<file>, captain only
  create policy logos_read on storage.objects for select to authenticated
    using (bucket_id = 'team-logos' and private.can_view_team(private.try_uuid((storage.foldername(name))[1])));
  create policy logos_insert on storage.objects for insert to authenticated
    with check (bucket_id = 'team-logos' and private.is_team_captain(private.try_uuid((storage.foldername(name))[1]), auth.uid())
                and name ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}\.(jpg|jpeg|png|webp)$');
  create policy logos_update on storage.objects for update to authenticated
    using (bucket_id = 'team-logos' and private.is_team_captain(private.try_uuid((storage.foldername(name))[1]), auth.uid()))
    with check (bucket_id = 'team-logos' and private.is_team_captain(private.try_uuid((storage.foldername(name))[1]), auth.uid()));
  create policy logos_delete on storage.objects for delete to authenticated
    using (bucket_id = 'team-logos' and private.is_team_captain(private.try_uuid((storage.foldername(name))[1]), auth.uid()));
  -- team post photos: <team_id>/<file>, any team admin writes, anyone who can see the team reads
  create policy posts_img_read on storage.objects for select to authenticated
    using (bucket_id = 'post-images' and private.can_view_team(private.try_uuid((storage.foldername(name))[1])));
  create policy posts_img_insert on storage.objects for insert to authenticated
    with check (bucket_id = 'post-images' and private.is_team_admin(private.try_uuid((storage.foldername(name))[1]), auth.uid())
                and name ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}\.(jpg|jpeg|png|webp)$');
  create policy posts_img_delete on storage.objects for delete to authenticated
    using (bucket_id = 'post-images' and private.is_team_admin(private.try_uuid((storage.foldername(name))[1]), auth.uid()));
end $$;

-- ---------------- realtime (RLS still filters every event) ----------------
do $$
declare t text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then return; end if;
  foreach t in array array['messages', 'notifications', 'matches', 'match_results', 'challenge_requests', 'match_live', 'team_member_invites'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

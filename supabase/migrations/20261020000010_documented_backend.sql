-- Additive upgrade to match docs/NSL_COMPLETE_SCHEMA.sql and docs/API_REFERENCE.md.
-- Preserves existing rows and the earlier migration history.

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

create table public.league_teams (
  league_id uuid not null references public.leagues(id) on delete cascade,
  team_id   uuid not null references public.teams(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (league_id, team_id)
);

alter table public.challenges
  add column if not exists format           text check (private.is_clean_opt(format, 40)),
  add column if not exists league_id        uuid references public.leagues(id) on delete set null;

alter table public.matches
  add column if not exists lat              numeric(8,5),
  add column if not exists lng              numeric(8,5),
  add column if not exists format           text,
  add column if not exists league_id        uuid references public.leagues(id) on delete set null,
  add column if not exists reminder_sent_at timestamptz;

alter table public.player_sports
  add column if not exists position text check (private.is_clean_opt(position, 30));

alter table public.profiles
  add column if not exists setup_completed boolean not null default false,
  add column if not exists terms_accepted_at timestamptz,
  add column if not exists terms_version  text check (terms_version is null or char_length(terms_version) between 1 and 20);

alter table public.reports
  add column if not exists admin_note  text check (private.is_clean_opt(admin_note, 500)),
  add column if not exists resolved_by uuid references public.profiles(id) on delete set null,
  add column if not exists resolved_at timestamptz;

alter table public.spot_posts
  add column if not exists lat        numeric(8,5),
  add column if not exists lng        numeric(8,5),
  add column if not exists players_per_side smallint,
  add column if not exists min_skill  text not null default 'any' check (min_skill in ('any', 'beginner', 'intermediate', 'pro'));

alter table public.team_posts
  add column if not exists image_path text;

alter table public.team_ratings
  add column if not exists sportsmanship smallint check (sportsmanship between 1 and 5),
  add column if not exists punctuality   smallint check (punctuality between 1 and 5),
  add column if not exists skill         smallint check (skill between 1 and 5),
  add column if not exists arrival    text check (arrival in ('on_time', 'late', 'no_show')),
  add column if not exists level_match text check (level_match in ('weaker', 'about_right', 'stronger'));
update public.team_ratings set sportsmanship = coalesce(sportsmanship, stars), punctuality = coalesce(punctuality, stars), skill = coalesce(skill, stars);
alter table public.team_ratings alter column sportsmanship set not null, alter column punctuality set not null, alter column skill set not null;

alter table public.team_stats
  add column if not exists no_shows    int not null default 0 check (no_shows >= 0),
  add column if not exists sportsmanship_sum int not null default 0,
  add column if not exists punctuality_sum   int not null default 0,
  add column if not exists skill_sum         int not null default 0;

alter table public.team_stats drop column if exists reliability_pct;
alter table public.team_stats add column reliability_pct numeric(5,1) generated always as (case when played + late_cancels + no_shows = 0 then null else round(100.0 * played / (played + late_cancels + no_shows), 1) end) stored;
alter table public.team_stats
  add column if not exists sportsmanship_avg numeric(3,2) generated always as (case when r_count = 0 then null else round(sportsmanship_sum::numeric / r_count, 2) end) stored,
  add column if not exists punctuality_avg   numeric(3,2) generated always as (case when r_count = 0 then null else round(punctuality_sum::numeric / r_count, 2) end) stored,
  add column if not exists skill_avg         numeric(3,2) generated always as (case when r_count = 0 then null else round(skill_sum::numeric / r_count, 2) end) stored;

alter table public.teams
  add column if not exists skill      text not null default 'intermediate' check (skill in ('beginner', 'intermediate', 'pro')),
  add column if not exists home_ground text check (private.is_clean_opt(home_ground, 80)),
  add column if not exists slug       text unique check (slug is null or slug ~ '^[a-z0-9-]{3,60}$');

alter table public.spot_posts drop constraint if exists spot_posts_spots_check;
alter table public.spot_posts add constraint spot_posts_spots_check check (spots between 0 and 11);
alter table public.team_posts drop constraint if exists post_image_team_folder;
alter table public.team_posts add constraint post_image_team_folder check (image_path is null or (image_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}\.(jpg|jpeg|png|webp)$' and split_part(image_path, '/', 1) = team_id::text));

create unique index if not exists leagues_name_sport on public.leagues (lower(name), sport_id);

create index if not exists league_teams_team on public.league_teams (team_id);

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

drop function if exists public.create_challenge(uuid, uuid, text, numeric, numeric, timestamptz, smallint, text, text);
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

drop function if exists public.create_spot_post(uuid, text[], smallint, text);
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

drop function if exists public.create_team(text, smallint, text, text, smallint, boolean, numeric, numeric);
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

drop function if exists public.create_team_post(uuid, text, text);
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

drop function if exists public.rate_team(uuid, uuid, smallint, text);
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

drop function if exists public.search_challenges(smallint, numeric, numeric, numeric, timestamptz, timestamptz, text, int, int);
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

drop function if exists public.search_players(text, smallint, int, int);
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

drop function if exists public.search_teams(text, smallint, int, int);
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

drop function if exists public.update_team(uuid, text, text, text, smallint, boolean, text, numeric, numeric);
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
  drop policy if exists avatars_read on storage.objects;
  create policy avatars_read on storage.objects for select to authenticated
    using (bucket_id = 'avatars' and private.can_see_profile(private.try_uuid((storage.foldername(name))[1])));
  drop policy if exists avatars_insert on storage.objects;
  create policy avatars_insert on storage.objects for insert to authenticated
    with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text
                and name ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}\.(jpg|jpeg|png|webp)$');
  drop policy if exists avatars_update on storage.objects;
  create policy avatars_update on storage.objects for update to authenticated
    using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
    with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
  drop policy if exists avatars_delete on storage.objects;
  create policy avatars_delete on storage.objects for delete to authenticated
    using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

  -- team logos: <team_id>/<file>, captain only
  drop policy if exists logos_read on storage.objects;
  create policy logos_read on storage.objects for select to authenticated
    using (bucket_id = 'team-logos' and private.can_view_team(private.try_uuid((storage.foldername(name))[1])));
  drop policy if exists logos_insert on storage.objects;
  create policy logos_insert on storage.objects for insert to authenticated
    with check (bucket_id = 'team-logos' and private.is_team_captain(private.try_uuid((storage.foldername(name))[1]), auth.uid())
                and name ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}\.(jpg|jpeg|png|webp)$');
  drop policy if exists logos_update on storage.objects;
  create policy logos_update on storage.objects for update to authenticated
    using (bucket_id = 'team-logos' and private.is_team_captain(private.try_uuid((storage.foldername(name))[1]), auth.uid()))
    with check (bucket_id = 'team-logos' and private.is_team_captain(private.try_uuid((storage.foldername(name))[1]), auth.uid()));
  drop policy if exists logos_delete on storage.objects;
  create policy logos_delete on storage.objects for delete to authenticated
    using (bucket_id = 'team-logos' and private.is_team_captain(private.try_uuid((storage.foldername(name))[1]), auth.uid()));
  -- team post photos: <team_id>/<file>, any team admin writes, anyone who can see the team reads
  drop policy if exists posts_img_read on storage.objects;
  create policy posts_img_read on storage.objects for select to authenticated
    using (bucket_id = 'post-images' and private.can_view_team(private.try_uuid((storage.foldername(name))[1])));
  drop policy if exists posts_img_insert on storage.objects;
  create policy posts_img_insert on storage.objects for insert to authenticated
    with check (bucket_id = 'post-images' and private.is_team_admin(private.try_uuid((storage.foldername(name))[1]), auth.uid())
                and name ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}\.(jpg|jpeg|png|webp)$');
  drop policy if exists posts_img_delete on storage.objects;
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

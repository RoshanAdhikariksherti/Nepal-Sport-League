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
  p_home_lat numeric default null, p_home_lng numeric default null)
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
  v_sport public.sports%rowtype;
  v_id    uuid;
  v_conv  uuid;
begin
  perform private.rate_limit('create_team', 3, interval '1 day');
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
    insert into public.teams (name, sport_id, home_area, home_lat, home_lng, about, team_size, is_public, created_by)
    values (v_name, p_sport_id, v_area, round(p_home_lat, 2), round(p_home_lng, 2), v_about, p_team_size, coalesce(p_is_public, true), v_uid)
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
  p_logo_path text default null, p_home_lat numeric default null, p_home_lng numeric default null)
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
  t       public.teams%rowtype;
  v_sport public.sports%rowtype;
begin
  perform private.rate_limit('update_team', 30, interval '1 day');
  select * into t from public.teams where id = p_team_id and status = 'active' for update;
  if not found then perform private.fail('not_found', 404); end if;
  if not private.is_team_captain(p_team_id, v_uid) then perform private.fail('forbidden', 403); end if;
  select * into v_sport from public.sports where id = t.sport_id;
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
           home_lng = coalesce(round(p_home_lng, 2), home_lng)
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

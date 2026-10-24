-- App wiring for the mobile client. Additive only: no table is dropped, no
-- existing row is rewritten, and every function keeps the same RLS posture.

-- ---------------------------------------------------------------------------
-- 1. Profile bio.
-- `save_profile` could read `profiles.bio` but never wrote it, so a player
-- could not introduce themselves. The old signature is dropped first so
-- PostgREST never sees two overloads of the same name.
-- ---------------------------------------------------------------------------
drop function if exists public.save_profile(text, text, jsonb, text, numeric, numeric, boolean);

create or replace function public.save_profile(
  p_display_name text,
  p_avatar_path text default null,
  p_sports jsonb default null,
  p_area text default null,
  p_lat numeric default null,
  p_lng numeric default null,
  p_clear_avatar boolean default false,
  p_bio text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := private.require_user();
  v_name text := private.v_text(p_display_name, 2, 40);
  v_area text := private.v_opt_text(p_area, 60);
  v_bio  text := private.v_opt_text(p_bio, 280);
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
         bio = case when p_bio is null then bio else v_bio end,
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
revoke all on function public.save_profile(text, text, jsonb, text, numeric, numeric, boolean, text) from public, anon;
grant execute on function public.save_profile(text, text, jsonb, text, numeric, numeric, boolean, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. The teams the signed-in user belongs to. `join_league` and the team
--    management screens need the captain role, which the client cannot read
--    from `team_members` on its own.
-- ---------------------------------------------------------------------------
create or replace function public.list_my_teams()
returns table (
  team_id uuid,
  name text,
  sport_id smallint,
  logo_path text,
  skill text,
  home_area text,
  home_ground text,
  team_size smallint,
  members integer,
  role text,
  is_captain boolean,
  my_request_status text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
begin
  return query
    select t.id, t.name, t.sport_id, t.logo_path, t.skill, t.home_area, t.home_ground, t.team_size,
           (select count(*)::int from public.team_members m where m.team_id = t.id),
           tm.role, tm.role = 'captain',
           (select r.status from public.team_join_requests r
             where r.team_id = t.id and r.user_id = v_uid and r.status = 'pending')
      from public.team_members tm
      join public.teams t on t.id = tm.team_id and t.status = 'active'
     where tm.user_id = v_uid
     order by case tm.role when 'captain' then 0 when 'vice_captain' then 1 else 2 end, t.name;
end;
$$;
revoke all on function public.list_my_teams() from public, anon;
grant execute on function public.list_my_teams() to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Leagues the signed-in user's teams are registered for.
-- ---------------------------------------------------------------------------
create or replace function public.list_my_leagues()
returns table (
  league_id uuid,
  league_name text,
  sport_id smallint,
  team_id uuid,
  team_name text,
  status text,
  starts_on date,
  ends_on date,
  is_captain boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
begin
  return query
    select l.id, l.name, l.sport_id, t.id, t.name, l.status, l.starts_on, l.ends_on, tm.role = 'captain'
      from public.league_teams lt
      join public.leagues l on l.id = lt.league_id and l.status <> 'cancelled'
      join public.teams t on t.id = lt.team_id and t.status = 'active'
      join public.team_members tm on tm.team_id = t.id and tm.user_id = v_uid
     order by l.starts_on desc;
end;
$$;
revoke all on function public.list_my_leagues() from public, anon;
grant execute on function public.list_my_leagues() to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Notification and language preferences. The client could only UPDATE an
--    existing `user_settings` row, so a first-time change was silently lost.
-- ---------------------------------------------------------------------------
create or replace function public.set_user_settings(
  p_language text default null,
  p_notify_push boolean default null,
  p_notify_reminders boolean default null,
  p_notify_team_requests boolean default null,
  p_notify_chat boolean default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
  v_lang text := private.v_opt_text(p_language, 2);
begin
  if v_lang is not null and v_lang not in ('en', 'ne') then perform private.fail('validation', 400); end if;
  insert into public.user_settings (user_id, language, notify_push, notify_reminders, notify_team_requests, notify_chat)
  values (v_uid, coalesce(v_lang, 'en'), coalesce(p_notify_push, true), coalesce(p_notify_reminders, true),
          coalesce(p_notify_team_requests, true), coalesce(p_notify_chat, true))
  on conflict (user_id) do update
    set language = coalesce(p_language, public.user_settings.language),
        notify_push = coalesce(p_notify_push, public.user_settings.notify_push),
        notify_reminders = coalesce(p_notify_reminders, public.user_settings.notify_reminders),
        notify_team_requests = coalesce(p_notify_team_requests, public.user_settings.notify_team_requests),
        notify_chat = coalesce(p_notify_chat, public.user_settings.notify_chat),
        updated_at = now();
end;
$$;
revoke all on function public.set_user_settings(text, boolean, boolean, boolean, boolean) from public, anon;
grant execute on function public.set_user_settings(text, boolean, boolean, boolean, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Push device tokens are registered through `register_device_token`; the
--    client must also be able to drop its own tokens on sign-out.
-- ---------------------------------------------------------------------------
create or replace function public.delete_my_device_tokens()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
begin
  delete from public.device_tokens where user_id = v_uid;
end;
$$;
revoke all on function public.delete_my_device_tokens() from public, anon;
grant execute on function public.delete_my_device_tokens() to authenticated;

-- ---------------------------------------------------------------------------
-- 6. The open-spot posts of the teams the signed-in user belongs to, so a
--    captain can close a post that is no longer needed.
-- ---------------------------------------------------------------------------
create or replace function public.list_my_spot_posts()
returns table (
  spot_post_id uuid,
  team_id uuid,
  team_name text,
  sport_id smallint,
  spots smallint,
  positions text[],
  min_skill text,
  starts_at timestamptz,
  ground_name text,
  note text,
  status text,
  pending_requests integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
begin
  return query
    select sp.id, sp.team_id, t.name, sp.sport_id, sp.spots, sp.positions, sp.min_skill, sp.starts_at,
           sp.ground_name, sp.note, sp.status,
           (select count(*)::int from public.spot_requests sr where sr.spot_post_id = sp.id and sr.status = 'pending')
      from public.spot_posts sp
      join public.teams t on t.id = sp.team_id
      join public.team_members tm on tm.team_id = sp.team_id and tm.user_id = v_uid
     where private.is_team_admin(sp.team_id, v_uid)
     order by sp.starts_at desc;
end;
$$;
revoke all on function public.list_my_spot_posts() from public, anon;
grant execute on function public.list_my_spot_posts() to authenticated;

notify pgrst, 'reload schema';

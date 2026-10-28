-- =====================================================================
-- NSL - Team admin role
-- The team creator becomes an 'admin' (not 'captain'). Admins hold every
-- captain power and can promote other members to admin, so multiple
-- people can run the team. 'captain' remains a legacy role with the
-- same powers (existing teams keep it).
-- =====================================================================

alter table public.team_members drop constraint if exists team_members_role_check;
alter table public.team_members
  add constraint team_members_role_check check (role in ('admin', 'captain', 'vice_captain', 'player'));

-- ---- helpers: admins get every captain/vice power -------------------

create or replace function private.is_team_admin(p_team uuid, p_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.team_members
                  where team_id = p_team and user_id = p_user and role in ('admin', 'captain', 'vice_captain'))
$$;

create or replace function private.is_team_captain(p_team uuid, p_user uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.team_members
                  where team_id = p_team and user_id = p_user and role in ('admin', 'captain'))
$$;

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
   where m.id = p_match and tm.user_id = p_user and tm.role in ('admin', 'captain', 'vice_captain');
  if v_teams is null then return null; end if;
  if cardinality(v_teams) > 1 then perform private.fail('conflict', 409); end if;
  return v_teams[1];
end;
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
                  where m.id = p_match and tm.user_id = p_user and tm.role in ('admin', 'captain', 'vice_captain'))
$$;

create or replace function private.notify_team_admins(p_team uuid, p_kind text, p_title text, p_body text, p_data jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare r record;
begin
  for r in select user_id from public.team_members where team_id = p_team and role in ('admin', 'captain', 'vice_captain') loop
    perform private.notify(r.user_id, p_kind, p_title, p_body, p_data);
  end loop;
end;
$$;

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
                             where team_id in (m.team_a, m.team_b) and role in ('admin', 'captain', 'vice_captain'));
  insert into public.conversation_members (conversation_id, user_id)
  select v_conv, user_id from public.team_members
   where team_id in (m.team_a, m.team_b) and role in ('admin', 'captain', 'vice_captain')
  on conflict do nothing;
end;
$$;

-- A leaving admin/captain hands the team to the vice-captain or the
-- longest-standing member; other remaining admins keep running it.
create or replace function private.anonymize_user(p_user uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare r record; v_succ uuid;
begin
  for r in select team_id, role from public.team_members where user_id = p_user loop
    delete from public.team_members where team_id = r.team_id and user_id = p_user;
    if r.role in ('admin', 'captain') then
      select user_id into v_succ from public.team_members
       where team_id = r.team_id and role not in ('admin', 'captain')
       order by (role = 'vice_captain') desc, joined_at asc
       limit 1;
      if v_succ is null then
        if not exists (select 1 from public.team_members
                        where team_id = r.team_id and role in ('admin', 'captain')) then
          update public.teams set status = 'deleted', deleted_at = now() where id = r.team_id;
        end if;
      else
        update public.team_members set role = 'admin' where team_id = r.team_id and user_id = v_succ;
      end if;
    end if;
  end loop;
  update public.team_join_requests set status = 'cancelled', decided_at = now() where user_id = p_user and status = 'pending';
  update public.spot_requests set status = 'withdrawn' where user_id = p_user and status = 'pending';
  delete from public.match_players mp using public.matches m
   where mp.user_id = p_user and mp.match_id = m.id and m.status = 'scheduled' and m.starts_at > now();
  delete from public.device_tokens where user_id = p_user;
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

-- ---- create_team: creator joins as admin -----------------------------

-- Drop the pre-existing 8-arg overload (20261020000010) so it does not conflict
drop function if exists public.create_team(text, smallint, text, text, smallint, boolean, numeric, numeric);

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
       where tm.user_id = v_uid and tm.role in ('admin', 'captain') and t.status = 'active') >= 5 then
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
  insert into public.team_members (team_id, user_id, role) values (v_id, v_uid, 'admin');  -- trigger adds chat member
  perform private.audit('team_create', 'team', v_id::text);
  return v_id;
end;
$$;

-- ---- role management: promote / demote members -----------------------

create or replace function public.set_member_role(p_team_id uuid, p_user_id uuid, p_role text)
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
  if p_role not in ('admin', 'vice_captain', 'player') then perform private.fail('validation', 400); end if;
  if p_user_id is null or p_user_id = v_uid then perform private.fail('validation', 400); end if;
  if not private.is_team_member(p_team_id, p_user_id) then perform private.fail('not_found', 404); end if;
  if p_role = 'vice_captain' then
    update public.team_members set role = 'player' where team_id = p_team_id and role = 'vice_captain';
  end if;
  update public.team_members set role = p_role where team_id = p_team_id and user_id = p_user_id;
  perform private.notify(p_user_id, 'role_changed', 'Your team role changed',
                         'You are now ' || replace(p_role, '_', ' ') || ' of ' || t.name || '.',
                         jsonb_build_object('team_id', p_team_id, 'role', p_role));
  perform private.audit('member_role', 'team', p_team_id::text, jsonb_build_object('user', p_user_id, 'role', p_role));
end;
$$;
grant execute on function public.set_member_role(uuid, uuid, text) to authenticated;

-- ---- display helpers: admin first in squads and team lists -----------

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
   order by case tm.role when 'admin' then 0 when 'captain' then 0 when 'vice_captain' then 1 else 2 end, tm.joined_at;
end;
$$;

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
           tm.role, tm.role in ('admin', 'captain'),
           (select r.status from public.team_join_requests r
             where r.team_id = t.id and r.user_id = v_uid and r.status = 'pending')
      from public.team_members tm
      join public.teams t on t.id = tm.team_id and t.status = 'active'
     where tm.user_id = v_uid
     order by case tm.role when 'admin' then 0 when 'captain' then 0 when 'vice_captain' then 1 else 2 end, t.name;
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
                    where tm.team_id = t.id and tm.role in ('admin', 'captain')
                    order by case tm.role when 'admin' then 0 else 1 end, tm.joined_at limit 1),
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
    'is_platform_admin', private.is_platform_admin(),
    'my_join_request', (select r.status from public.team_join_requests r where r.team_id = t.id and r.user_id = v_uid and r.status = 'pending')
  ) into v;
  return v;
end;
$$;

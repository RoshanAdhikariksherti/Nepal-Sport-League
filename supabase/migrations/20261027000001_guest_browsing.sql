-- =====================================================================
-- NSL - Guest browsing: allow anon to use the public search RPCs
-- ---------------------------------------------------------------------
-- The home feed and directory screens are guest-facing (they render a
-- "Guest" header and fire the search RPCs without a session), but
-- 0008-hardening revokes anon EXECUTE on every public function and
-- 0004-rls gives anon no table access at all. The guest calls therefore
-- fail with 42501 (which the browser surfaces as a CORS error because
-- Supabase's 401 responses lack the allow-origin header).
--
-- Fix: convert the search functions to SECURITY DEFINER so they read
-- tables with the owner's privileges, keep their existing public-data
-- filters, add explicit anon-only restrictions that mirror the
-- authenticated RLS policies, and grant anon EXECUTE on just these
-- functions. Anon still has no direct table access.
--
-- NOTE: keep the anon allow-list in 0008-hardening in sync if you add
-- more guest-facing functions later.
-- =====================================================================

-- ---------------- search_challenges (anon: active teams, same as RLS) ----------------
-- remove the pre-p_league overload (0007) so PostgREST resolves this RPC unambiguously
drop function if exists public.search_challenges(smallint, numeric, numeric, numeric, timestamptz, timestamptz, text, integer, integer);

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
security definer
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
       and (private.is_team_member(c.team_id)
            or (t.status = 'active' and (auth.role() = 'anon' or not private.is_blocked_between(auth.uid(), c.created_by))))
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

-- ---------------- search_grounds (anon: verified grounds only, same as RLS) ----------------
create or replace function public.search_grounds(
  p_q text default null, p_lat numeric default null, p_lng numeric default null, p_radius_km numeric default 25,
  p_limit int default 20, p_offset int default 0)
returns table (id uuid, name text, area_label text, lat numeric, lng numeric, verified boolean, distance_km numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select * from (
    select g.id, g.name, g.area_label, g.lat::numeric, g.lng::numeric, g.verified,
           case when p_lat is null or p_lng is null then null else private.km(p_lat, p_lng, g.lat, g.lng) end as dist
      from public.grounds g
     where (g.verified or auth.role() = 'service_role'
            or (auth.role() = 'authenticated' and g.created_by = auth.uid()))
       and (p_q is null or g.name ilike '%' || private.like_escape(left(p_q, 40)) || '%' escape '\'
            or g.area_label ilike '%' || private.like_escape(left(p_q, 40)) || '%' escape '\')
  ) q
  where q.dist is null or q.dist <= least(greatest(coalesce(p_radius_km, 25), 1), 100)
  order by q.verified desc, q.dist nulls last, q.name
  limit least(greatest(coalesce(p_limit, 20), 1), 50) offset least(greatest(coalesce(p_offset, 0), 0), 1000)
$$;

-- ---------------- search_teams (already public-only; just needs definer) ----------------
create or replace function public.search_teams(
  p_q text default null, p_sport smallint default null, p_skill text default null,
  p_lat numeric default null, p_lng numeric default null, p_radius_km numeric default null,
  p_sort text default 'top', p_limit int default 20, p_offset int default 0)
returns table (id uuid, name text, slug text, sport_id smallint, skill text, home_area text, logo_path text, team_size smallint,
               members int, rating_avg numeric, r_count int, reliability_pct numeric, distance_km numeric, is_full boolean,
               my_membership text, total_count bigint)
language sql
stable
security definer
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

-- ---------------- search_players (already discoverable+public only; just needs definer) ----------------
create or replace function public.search_players(
  p_q text default null, p_sport smallint default null, p_skill text default null,
  p_lat numeric default null, p_lng numeric default null, p_radius_km numeric default null,
  p_sort text default 'top', p_limit int default 20, p_offset int default 0)
returns table (id uuid, display_name text, avatar_path text, "position" text, skill text, matches_played int, rating_avg numeric,
               r_count int, reliability_pct numeric, distance_km numeric, area_label text, is_me boolean, total_count bigint)
language sql
stable
security definer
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

-- ---------------- search_spots (anon: active public teams only, same as RLS) ----------------
create or replace function public.search_spots(
  p_sport smallint default null, p_lat numeric default null, p_lng numeric default null, p_radius_km numeric default 25,
  p_from timestamptz default null, p_to timestamptz default null, p_limit int default 20, p_offset int default 0)
returns table (spot_post_id uuid, team_id uuid, team_name text, team_skill text, sport_id smallint, players_per_side smallint,
               spots smallint, positions text[], min_skill text, note text, starts_at timestamptz, ground_name text,
               distance_km numeric, my_request_status text, total_count bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with q as (
    select sp.id, sp.team_id, t.name as tname, t.skill as tskill, sp.sport_id, sp.players_per_side, sp.spots, sp.positions, sp.min_skill,
           sp.note, sp.starts_at, sp.ground_name,
           case when p_lat is null or p_lng is null or sp.lat is null then null else private.km(p_lat, p_lng, sp.lat, sp.lng) end as dist,
           (select sr.status from public.spot_requests sr where sr.spot_post_id = sp.id and sr.user_id = auth.uid()) as req
      from public.spot_posts sp join public.teams t on t.id = sp.team_id
     where sp.status = 'open' and sp.starts_at > now()
       and t.status = 'active'
       and (t.is_public or (auth.role() <> 'anon' and private.is_team_member(sp.team_id)))
       and (p_sport is null or sp.sport_id = p_sport)
       and (p_from is null or sp.starts_at >= p_from) and (p_to is null or sp.starts_at <= p_to))
  select q.id, q.team_id, q.tname, q.tskill, q.sport_id, q.players_per_side, q.spots, q.positions, q.min_skill, q.note, q.starts_at,
         q.ground_name, q.dist, q.req, count(*) over ()
    from q
   where q.dist is null or q.dist <= least(greatest(coalesce(p_radius_km, 25), 1), 100)
   order by q.starts_at, q.id
   limit least(greatest(coalesce(p_limit, 20), 1), 50) offset least(greatest(coalesce(p_offset, 0), 0), 1000)
$$;

-- ---------------- list_leagues (allow anon: skip require_user, no membership column) ----------------
create or replace function public.list_leagues(p_sport smallint default null, p_status text default null)
returns table (id uuid, name text, sport_id smallint, description text, starts_on date, ends_on date,
               registration_closes_at timestamptz, status text, teams_count int, my_team_joined boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    return query
      select l.id, l.name, l.sport_id, l.description, l.starts_on, l.ends_on, l.registration_closes_at, l.status,
             (select count(*)::int from public.league_teams lt where lt.league_id = l.id), false
        from public.leagues l
       where l.status <> 'cancelled' and (p_sport is null or l.sport_id = p_sport) and (p_status is null or l.status = p_status)
       order by l.starts_on desc limit 50;
    return;
  end if;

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

-- ---------------- list_sports (new: public sports catalogue for the home feed) ----------------
create or replace function public.list_sports()
returns table (id smallint, slug text, name text, min_team_size smallint, max_team_size smallint, default_team_size smallint)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, s.slug, s.name, s.min_team_size, s.max_team_size, s.default_team_size
    from public.sports s
   order by s.name
$$;

-- ---------------- anon allow-list (matches the functions above) ----------------
grant execute on function public.search_challenges(smallint, numeric, numeric, numeric, timestamptz, timestamptz, text, integer, integer, uuid) to anon;
grant execute on function public.search_grounds(text, numeric, numeric, numeric, integer, integer) to anon;
grant execute on function public.search_teams(text, smallint, text, numeric, numeric, numeric, text, integer, integer) to anon;
grant execute on function public.search_players(text, smallint, text, numeric, numeric, numeric, text, integer, integer) to anon;
grant execute on function public.search_spots(smallint, numeric, numeric, numeric, timestamptz, timestamptz, integer, integer) to anon;
grant execute on function public.list_leagues(smallint, text) to anon;
grant execute on function public.list_sports() to anon, authenticated, service_role;

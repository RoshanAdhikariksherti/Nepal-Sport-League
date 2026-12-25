-- Draft: Team cover image (backlog #48 — Team Cover Image).
-- Adds teams.cover_path + update_team p_cover_path + get_team_profile cover_path.
-- Idempotent; NOT applied. Apply manually (Dashboard SQL or db push after approval),
-- then insert version 20261224000001 into supabase_migrations.schema_migrations.

-- 1. Column + owner-folder CHECK (mirrors logo_path constraint).
alter table public.teams
  add column if not exists cover_path text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'cover_path_own_folder'
  ) then
    alter table public.teams
      add constraint cover_path_own_folder check (
        cover_path is null
        or (cover_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}\.(jpg|jpeg|png|webp)$'
            and split_part(cover_path, '/', 1) = id::text)
      );
  end if;
end;
$$;

-- 2. update_team with p_cover_path (effective 20261027000004 signature + cover).
create or replace function public.update_team(
  p_team_id uuid, p_name text, p_home_area text, p_about text,
  p_team_size smallint, p_is_public boolean,
  p_logo_path text default null, p_home_lat numeric default null, p_home_lng numeric default null,
  p_skill text default null, p_home_ground text default null,
  p_cover_path text default null)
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
  if not private.is_team_captain(p_team_id, v_uid) and not private.is_platform_admin() then
    perform private.fail('forbidden', 403);
  end if;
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
  if p_cover_path is not null and not (
       p_cover_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}\.(jpg|jpeg|png|webp)$'
       and split_part(p_cover_path, '/', 1) = p_team_id::text) then
    perform private.fail('validation', 400);
  end if;
  if (p_home_lat is not null and p_home_lat not between -90 and 90)
     or (p_home_lng is not null and p_home_lng not between -180 and 180)
     or ((p_home_lat is null) <> (p_home_lng is null)) then
    perform private.fail('validation', 400);
  end if;
  if p_logo_path is not null and p_logo_path is distinct from t.logo_path then
    if t.logo_updated_at is not null and t.logo_updated_at > now() - interval '90 days' then
      perform private.fail('picture_locked', 409);
    end if;
  end if;
  begin
    update public.teams
       set name = v_name, home_area = v_area, about = v_about, team_size = p_team_size,
           is_public = coalesce(p_is_public, is_public),
           logo_path = coalesce(p_logo_path, logo_path),
           logo_updated_at = case
             when p_logo_path is not null and p_logo_path is distinct from logo_path then now()
             else logo_updated_at
           end,
           home_lat = coalesce(round(p_home_lat, 2), home_lat),
           home_lng = coalesce(round(p_home_lng, 2), home_lng),
           skill = coalesce(p_skill, skill),
           home_ground = case when p_home_ground is null then home_ground else v_ground end,
           cover_path = coalesce(p_cover_path, cover_path)
     where id = p_team_id;
  exception when unique_violation then
    perform private.fail('name_taken', 409);
  end;
  perform private.audit('team_update', 'team', p_team_id::text);
end;
$$;

-- 3. get_team_profile now returns cover_path (effective 20261212000001 signature + cover).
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
    'home_ground', t.home_ground, 'logo_path', t.logo_path, 'logo_updated_at', t.logo_updated_at, 'about', t.about,
    'cover_path', t.cover_path,
    'team_size', t.team_size, 'is_public', t.is_public,
    'entity_type', t.entity_type, 'is_official', t.is_official, 'founded_year', t.founded_year, 'website', t.website,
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

-- 4. After applying, register the version (run manually):
-- insert into supabase_migrations.schema_migrations (version)
--   values ('20261224000001') on conflict do nothing;

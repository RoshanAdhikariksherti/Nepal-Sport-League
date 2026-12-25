-- Draft: Personal profile cover photo (backlog: Profile Completion > Cover Photo).
-- Adds profiles.cover_path + 90-day lock trigger + save_profile p_cover_path /
-- p_clear_cover. Idempotent; NOT applied. Apply manually (Dashboard SQL or db
-- push after approval), then insert version 20261224000002 into
-- supabase_migrations.schema_migrations.

-- 1. Columns + owner-folder CHECK (mirrors avatar_path constraints).
alter table public.profiles
  add column if not exists cover_path text;

alter table public.profiles
  add column if not exists cover_updated_at timestamptz;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'cover_path_own_folder'
  ) then
    alter table public.profiles
      add constraint cover_path_own_folder check (
        cover_path is null
        or (cover_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}\.(jpg|jpeg|png|webp)$'
            and split_part(cover_path, '/', 1) = id::text)
      );
  end if;
end;
$$;

-- 2. 90-day cover lock trigger (mirrors lock_avatar_change; covers every write
--    path so the lock cannot be bypassed by updating profiles directly).
create or replace function private.lock_cover_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- anonymize_user clears data while deleting the account; never block it.
  if new.cover_path is distinct from old.cover_path
     and not (old.status <> 'deleted' and new.status = 'deleted') then
    if old.cover_updated_at is not null and old.cover_updated_at > now() - interval '90 days' then
      raise exception 'picture_locked' using errcode = 'PT409';
    end if;
    new.cover_updated_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists lock_cover_change on public.profiles;
create trigger lock_cover_change before update of cover_path on public.profiles
  for each row execute function private.lock_cover_change();

-- 3. save_profile with cover params (effective 20261021000013 definition +
--    p_cover_path / p_clear_cover, defaults keep old callers compatible).
create or replace function public.save_profile(
  p_display_name text,
  p_avatar_path text default null,
  p_sports jsonb default null,
  p_area text default null,
  p_lat numeric default null,
  p_lng numeric default null,
  p_clear_avatar boolean default false,
  p_bio text default null,
  p_cover_path text default null,
  p_clear_cover boolean default false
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
  if p_cover_path is not null and not (p_cover_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}\.(jpg|jpeg|png|webp)$'
       and split_part(p_cover_path, '/', 1) = v_uid::text) then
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
         cover_path = case when coalesce(p_clear_cover, false) then null else coalesce(p_cover_path, cover_path) end,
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
revoke all on function public.save_profile(text, text, jsonb, text, numeric, numeric, boolean, text, text, boolean) from public, anon;
grant execute on function public.save_profile(text, text, jsonb, text, numeric, numeric, boolean, text, text, boolean) to authenticated;

-- 4. Allow reading the new columns through existing authenticated SELECT grant
--    (column-level grant list already covers `select` on profiles; nothing to
--    do — profiles select policy is row-based, new column inherits it).

-- 5. After applying, register the version (run manually):
-- insert into supabase_migrations.schema_migrations (version)
--   values ('20261224000002') on conflict do nothing;

-- ---------------------------------------------------------------------------
-- VERIFY (paste in Dashboard SQL after applying; all inside a transaction so
-- nothing persists — run the whole block once, expect rows, then it rolls back):
--
-- begin;
--   select column_name from information_schema.columns
--    where table_schema = 'public' and table_name = 'profiles'
--      and column_name in ('cover_path', 'cover_updated_at');         -- expect 2 rows
--   select tgname from pg_trigger
--    where tgrelid = 'public.profiles'::regclass and tgname = 'lock_cover_change';  -- expect 1 row
--   select pg_get_function_identity_arguments('public.save_profile(text,text,jsonb,text,numeric,numeric,boolean,text,text,boolean)'::regprocedure)
--     as args;                                                          -- expect 10-arg signature
--   insert into public.profiles (id, display_name) values
--     ('00000000-0000-0000-0000-000000000001', 'LockTest')
--   on conflict (id) do nothing;
--   update public.profiles set cover_path = null
--    where id = '00000000-0000-0000-0000-000000000001';                -- allowed: no change to null
--   delete from public.profiles where id = '00000000-0000-0000-0000-000000000001';
-- rollback;
--
-- (BEFORE UPDATE fires before constraints/FKs, so the dummy UUID insert works;
--  the ROLLBACK proves nothing persisted.)
-- ---------------------------------------------------------------------------

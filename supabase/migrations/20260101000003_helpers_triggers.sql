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
begin
  if p_user is null or p_user = auth.uid() then return; end if;
  if exists (select 1 from public.profiles where id = p_user and status = 'active') then
    insert into public.notifications(user_id, kind, title, body, data)
    values (p_user, p_kind, left(p_title, 120), left(coalesce(p_body, ''), 300), coalesce(p_data, '{}'::jsonb));
  end if;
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

create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare v_name text;
begin
  v_name := private.clean_name(coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'));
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
create trigger on_auth_user_deleted after delete on auth.users
  for each row execute function private.handle_deleted_user();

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

-- Outbound team invitations require a phone-confirmed account. Keep this
-- requirement separate from require_user(true), which accepts verified email.
create or replace function private.require_verified_phone()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user();
begin
  if not exists (
    select 1 from public.profiles
     where id = v_uid and status = 'active' and phone_verified
  ) then
    perform private.fail('verify_phone', 403);
  end if;
  return v_uid;
end;
$$;
revoke all on function private.require_verified_phone() from public, anon, authenticated;

create or replace function public.create_team_invite(
  p_team_id uuid,
  p_ttl_hours int default 72,
  p_max_uses int default 10
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_verified_phone();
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

create or replace function public.invite_player(p_team_id uuid, p_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare v_uid uuid := private.require_verified_phone(); t public.teams%rowtype; v_id uuid;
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
  v_uid uuid := private.require_verified_phone();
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
  select p.id into v_target from auth.users u join public.profiles p on p.id = u.id
   where private.norm_phone(u.phone) = v_norm and p.phone_verified and p.status = 'active' limit 1;
  if v_target is not null then
    perform private.notify(v_target, 'team_invite', 'Team invite', 'You were invited to join a team.',
                           jsonb_build_object('team_id', p_team_id, 'invite_id', v_id));
  end if;
  return v_id;
end;
$$;

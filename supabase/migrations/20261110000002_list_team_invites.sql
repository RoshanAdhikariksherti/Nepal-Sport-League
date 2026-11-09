-- =====================================================================
-- NSL - list_team_invites RPC
-- Returns active (non-expired, non-revoked) invites for a team.
-- Only team admins/captains may call this (mirrors the RLS policy on
-- the team_invites table).
-- =====================================================================

create or replace function public.list_team_invites(p_team_id uuid)
returns table (
  id          uuid,
  expires_at  timestamptz,
  max_uses    smallint,
  uses        smallint,
  revoked     boolean,
  created_at  timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform private.require_user();
  if not private.is_team_admin(p_team_id) then
    perform private.fail('forbidden', 403);
  end if;
  return query
    select i.id, i.expires_at, i.max_uses, i.uses, i.revoked, i.created_at
      from public.team_invites i
     where i.team_id = p_team_id
       and not i.revoked
       and i.expires_at > now()
     order by i.created_at desc;
end;
$$;
grant execute on function public.list_team_invites(uuid) to authenticated;

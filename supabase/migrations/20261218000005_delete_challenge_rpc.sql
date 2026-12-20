-- delete_challenge RPC
--
-- The `challenges` table has only a SELECT RLS policy (20260101000004_rls.sql); every
-- write is meant to go through an RPC. The manage-challenges screen previously issued a
-- direct `delete from challenges`, which Postgres always rejected, so the admin "Delete"
-- was a broken no-op. This forward-only migration adds a SECURITY DEFINER RPC that
-- performs the removal with explicit authorization.
--
-- Rules:
--   * caller must be the owning team's admin/captain OR a platform admin;
--   * an 'open' challenge must be cancelled via cancel_challenge, not deleted;
--   * a challenge that already produced a match cannot be deleted
--     (matches.challenge_id is ON DELETE RESTRICT) — we return a clean 409 instead of a
--     raw foreign-key error.
-- Deleting a challenge cascades to its challenge_requests (ON DELETE CASCADE).

create or replace function public.delete_challenge(p_challenge_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.require_user(true);
  c public.challenges%rowtype;
begin
  select * into c from public.challenges where id = p_challenge_id for update;
  if not found then
    perform private.fail('not_found', 404);
  end if;

  if not (private.is_team_admin(c.team_id, v_uid) or private.is_platform_admin()) then
    perform private.fail('forbidden', 403);
  end if;

  if c.status = 'open' then
    perform private.fail('invalid_state', 409);
  end if;

  if exists (select 1 from public.matches m where m.challenge_id = c.id) then
    perform private.fail('invalid_state', 409);
  end if;

  delete from public.challenges where id = c.id;
end;
$$;

revoke all on function public.delete_challenge(uuid) from public;
grant execute on function public.delete_challenge(uuid) to authenticated;

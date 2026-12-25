-- =====================================================================
-- NSL — Platform-admin team removal (feature 234)
-- ---------------------------------------------------------------------
-- Team Management (manageteamscreen) could only delete teams the caller
-- captains, because delete_team is guarded by private.is_team_captain(). A
-- platform admin therefore could not remove a spam/abandoned team they do not
-- own. This adds an admin-only equivalent with the same cascade, keeping the
-- active-match safety guard so scheduled fixtures are never orphaned.
--
-- Forward-only, idempotent, search_path pinned. The client falls back to
-- delete_team when this is missing, so applying it is non-breaking.
-- =====================================================================

CREATE OR REPLACE FUNCTION public.admin_delete_team(p_team_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_admin uuid := private.require_admin();
  t public.teams%rowtype;
  r record;
BEGIN
  IF p_team_id IS NULL THEN PERFORM private.fail('validation', 400); END IF;

  SELECT * INTO t FROM public.teams WHERE id = p_team_id AND status = 'active' FOR UPDATE;
  IF NOT FOUND THEN PERFORM private.fail('not_found', 404); END IF;

  -- Safety: never hard-remove a team that still has live fixtures.
  IF EXISTS (SELECT 1 FROM public.matches
             WHERE (team_a = p_team_id OR team_b = p_team_id)
               AND status IN ('scheduled', 'awaiting_result')) THEN
    PERFORM private.fail('has_active_matches', 409);
  END IF;

  UPDATE public.challenges SET status = 'cancelled' WHERE team_id = p_team_id AND status = 'open';
  UPDATE public.challenge_requests SET status = 'withdrawn', decided_at = now()
    WHERE team_id = p_team_id AND status = 'pending';
  UPDATE public.team_join_requests SET status = 'cancelled', decided_at = now()
    WHERE team_id = p_team_id AND status = 'pending';
  UPDATE public.spot_posts SET status = 'closed' WHERE team_id = p_team_id AND status = 'open';
  UPDATE public.team_invites SET revoked = true WHERE team_id = p_team_id;
  UPDATE public.teams SET status = 'deleted', deleted_at = now() WHERE id = p_team_id;

  FOR r IN SELECT user_id FROM public.team_members WHERE team_id = p_team_id LOOP
    PERFORM private.notify(r.user_id, 'team_deleted', 'Team deleted',
                           t.name || ' was removed by a platform administrator.',
                           jsonb_build_object('team_id', p_team_id));
  END LOOP;

  PERFORM private.audit('admin_team_delete', 'team', p_team_id::text,
                        jsonb_build_object('name', t.name, 'admin', v_admin));
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_team(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_delete_team(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';

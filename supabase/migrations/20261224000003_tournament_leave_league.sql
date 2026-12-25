-- =====================================================================
-- NSL: leave_league() — tournament withdrawal, forward fix of the
-- 20261020000010 version. Consumed by TournamentDetailsScreen
-- "Withdraw your team" button.
--
-- What changes vs the deployed 20261020000010 definition:
--  * Role bar is_team_captain -> private.is_team_admin, matching the join
--    path (20261218000009 join_league / join_league_by_code): a vice-captain
--    could register a team but not withdraw it.
--  * League-level scheduling freeze: once ANY fixture exists for the league
--    (bracket/table built), withdrawal is blocked (409) — the old per-team
--    check let a team with a bye leave and corrupt the bracket.
--  * completed/cancelled leagues are frozen (409).
--  * Audit trail + explicit owner grants (the old function kept default
--    PUBLIC execute).
-- Preserved from the deployed version: per-team active-match and open-
-- challenge guards (409 has_active_matches) so no orphaned fixtures or
-- challenges remain.
-- =====================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.leave_league(p_league_id uuid, p_team_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user(true);
  v_league public.leagues%ROWTYPE;
BEGIN
  IF p_league_id IS NULL OR p_team_id IS NULL THEN PERFORM private.fail('validation', 400); END IF;
  IF NOT private.is_team_admin(p_team_id, v_uid) THEN PERFORM private.fail('forbidden', 403); END IF;

  SELECT * INTO v_league FROM public.leagues WHERE id = p_league_id;
  IF NOT FOUND THEN PERFORM private.fail('not_found', 404); END IF;

  IF NOT EXISTS (SELECT 1 FROM public.league_teams WHERE league_id = p_league_id AND team_id = p_team_id) THEN
    PERFORM private.fail('not_found', 404);
  END IF;

  IF v_league.status IN ('completed', 'cancelled') THEN
    PERFORM private.fail('league_closed', 409);
  END IF;

  IF EXISTS (SELECT 1 FROM public.matches WHERE league_id = p_league_id) THEN
    PERFORM private.fail('fixtures_already_exist', 409);
  END IF;

  -- Deployed 20261020000010 guards, preserved.
  IF EXISTS (SELECT 1 FROM public.matches m WHERE m.league_id = p_league_id AND p_team_id IN (m.team_a, m.team_b)
             AND m.status IN ('scheduled', 'awaiting_result', 'completed', 'disputed'))
     OR EXISTS (SELECT 1 FROM public.challenges c WHERE c.league_id = p_league_id AND c.team_id = p_team_id AND c.status = 'open') THEN
    PERFORM private.fail('has_active_matches', 409);
  END IF;

  DELETE FROM public.league_teams WHERE league_id = p_league_id AND team_id = p_team_id;
  PERFORM private.audit('leave_league', 'league', p_league_id::TEXT,
    jsonb_build_object('team_id', p_team_id));
END;
$$;
REVOKE ALL ON FUNCTION public.leave_league(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.leave_league(uuid, uuid) TO authenticated;

COMMIT;

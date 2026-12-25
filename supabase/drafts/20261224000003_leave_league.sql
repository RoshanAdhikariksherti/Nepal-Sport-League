-- =====================================================================
-- NSL DRAFT (NOT APPLIED — deployment requires explicit user approval):
-- leave_league() — tournament withdrawal, the missing counterpart to
-- join_league (20261119000002) / join_league_by_code (20261218000009).
-- Screen: tournamentdetailsscreen.tsx "Withdraw your team" button.
--
-- Rules:
--  * Caller must be an admin/captain/vice-captain of the withdrawing team
--    (private.is_team_admin) — same role bar as joining.
--  * Row must exist in league_teams (idempotent guard: 404 if absent).
--  * Withdrawal only BEFORE fixtures exist (matches.league_id empty) —
--    once scheduling is done, leaving would corrupt the bracket/table.
--  * Cancelled/completed tournaments are frozen too.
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

  DELETE FROM public.league_teams WHERE league_id = p_league_id AND team_id = p_team_id;
  PERFORM private.audit('leave_league', 'league', p_league_id::TEXT,
    jsonb_build_object('team_id', p_team_id));
END;
$$;
REVOKE ALL ON FUNCTION public.leave_league(uuid, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.leave_league(uuid, uuid) TO authenticated;

COMMIT;

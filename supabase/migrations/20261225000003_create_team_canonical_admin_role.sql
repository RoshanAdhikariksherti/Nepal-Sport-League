-- =====================================================================
-- NSL Batch 1 (P0-03): Canonical create_team RPC (Admin Role & Cap Fix)
--
-- Previously, TWO conflicting overloads of public.create_team coexisted:
--   - 10-arg from 20261020000010 (assigned creator role = 'captain',
--     counted only role = 'captain' in the 5-team cap)
--   - 8-arg from 20261027000003 (assigned creator role = 'admin',
--     counted role IN ('admin', 'captain'), omitted p_skill/p_home_ground)
--
-- This migration drops BOTH overloads and creates ONE canonical 10-arg
-- public.create_team with trailing DEFAULTs so 8-arg and 10-arg callers
-- resolve unambiguously to the same function:
--   - Creator is assigned role = 'admin'
--   - 5-team active cap counts role IN ('admin', 'captain')
--   - Validates p_skill, p_home_ground, coordinates, and sport-specific
--     v_sport.min_team_size..v_sport.max_team_size.
-- =====================================================================

BEGIN;

DROP FUNCTION IF EXISTS public.create_team(text, smallint, text, text, smallint, boolean, numeric, numeric);
DROP FUNCTION IF EXISTS public.create_team(text, smallint, text, text, smallint, boolean, numeric, numeric, text, text);

CREATE OR REPLACE FUNCTION public.create_team(
  p_name text,
  p_sport_id smallint,
  p_home_area text,
  p_about text,
  p_team_size smallint,
  p_is_public boolean DEFAULT true,
  p_home_lat numeric DEFAULT null,
  p_home_lng numeric DEFAULT null,
  p_skill text DEFAULT 'intermediate',
  p_home_ground text DEFAULT null
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid    uuid := private.require_user(true);
  v_name   text := private.v_text(p_name, 3, 40);
  v_area   text := private.v_text(p_home_area, 2, 60);
  v_about  text := private.v_opt_text(p_about, 280);
  v_ground text := private.v_opt_text(p_home_ground, 80);
  v_skill  text := coalesce(nullif(btrim(p_skill), ''), 'intermediate');
  v_sport  public.sports%rowtype;
  v_id     uuid;
  v_conv   uuid;
BEGIN
  PERFORM private.rate_limit('create_team', 3, interval '1 day');

  IF v_skill NOT IN ('beginner', 'intermediate', 'pro') THEN
    PERFORM private.fail('validation', 400);
  END IF;

  SELECT * INTO v_sport FROM public.sports WHERE id = p_sport_id;
  IF NOT FOUND THEN
    PERFORM private.fail('validation', 400);
  END IF;

  IF p_team_size IS NULL
     OR p_team_size < v_sport.min_team_size
     OR p_team_size > v_sport.max_team_size THEN
    PERFORM private.fail('validation', 400);
  END IF;

  IF (p_home_lat IS NOT NULL AND p_home_lat NOT BETWEEN -90 AND 90)
     OR (p_home_lng IS NOT NULL AND p_home_lng NOT BETWEEN -180 AND 180)
     OR ((p_home_lat IS NULL) <> (p_home_lng IS NULL)) THEN
    PERFORM private.fail('validation', 400);
  END IF;

  IF (
    SELECT count(*)
      FROM public.team_members tm
      JOIN public.teams t ON t.id = tm.team_id
     WHERE tm.user_id = v_uid
       AND tm.role IN ('admin', 'captain')
       AND t.status = 'active'
  ) >= 5 THEN
    PERFORM private.fail('limit_reached', 409);
  END IF;

  BEGIN
    INSERT INTO public.teams (
      name, sport_id, home_area, home_lat, home_lng, about,
      team_size, is_public, created_by, skill, home_ground
    )
    VALUES (
      v_name, p_sport_id, v_area, round(p_home_lat, 2), round(p_home_lng, 2), v_about,
      p_team_size, coalesce(p_is_public, true), v_uid, v_skill, v_ground
    )
    RETURNING id INTO v_id;
  EXCEPTION WHEN unique_violation THEN
    PERFORM private.fail('name_taken', 409);
  END;

  INSERT INTO public.conversations (kind, team_id) VALUES ('team', v_id) RETURNING id INTO v_conv;
  INSERT INTO public.team_stats (team_id) VALUES (v_id);
  INSERT INTO public.team_members (team_id, user_id, role) VALUES (v_id, v_uid, 'admin'); -- trigger adds chat member
  PERFORM private.audit('team_create', 'team', v_id::text);
  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_team(text, smallint, text, text, smallint, boolean, numeric, numeric, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_team(text, smallint, text, text, smallint, boolean, numeric, numeric, text, text)
  TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;

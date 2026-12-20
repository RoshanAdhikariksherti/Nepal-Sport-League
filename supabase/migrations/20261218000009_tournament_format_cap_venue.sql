-- ============================================================================
-- NSL: TOURNAMENT FORMAT / TEAM-CAP / VENUE — make them real (enforced)
-- Migration: 20261218000007_tournament_format_cap_venue.sql
--
-- Previously create_tournament's Format / Max-teams / Venue were only embedded in
-- the description text (no structured columns, no enforcement; fixtures used a
-- fake "<league> Arena"). This adds real leagues columns + wires them through
-- create_tournament and join_league / join_league_by_code (max_teams cap).
--
-- generate_league_fixtures is provided by 20261218000008 (knockout-aware) to
-- avoid double-definition; that version reads the columns added here.
--
-- Forward-only. create_tournament changes signature -> DROP old overload first so
-- there is exactly one definition (no call ambiguity). The other two keep their
-- signatures (body-only CREATE OR REPLACE, grants preserved).
-- ============================================================================

-- 1. Columns ----------------------------------------------------------------
ALTER TABLE public.leagues
  ADD COLUMN IF NOT EXISTS format     text CHECK (format IN ('knockout','league','cup')),
  ADD COLUMN IF NOT EXISTS max_teams  smallint CHECK (max_teams BETWEEN 2 AND 64),
  ADD COLUMN IF NOT EXISTS ground_id  uuid REFERENCES public.grounds(id) ON DELETE SET NULL;

-- Backfill existing rows with a sane default format.
UPDATE public.leagues SET format = 'league' WHERE format IS NULL;

-- 2. create_tournament (signature change: drop then recreate) ---------------
DROP FUNCTION IF EXISTS public.create_tournament(text, smallint, text, date, date, timestamptz);

CREATE OR REPLACE FUNCTION public.create_tournament(
  p_name text,
  p_sport_id smallint,
  p_description text,
  p_starts_on date,
  p_ends_on date,
  p_registration_closes_at timestamptz DEFAULT null,
  p_format text DEFAULT 'league',
  p_max_teams smallint DEFAULT null,
  p_ground_id uuid DEFAULT null
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user(true);
  v_name text := private.v_text(p_name, 3, 60);
  v_desc text := private.v_opt_text(p_description, 280);
  v_format text := lower(trim(coalesce(p_format, 'league')));
  v_code text := 'TRN-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  v_id uuid;
BEGIN
  PERFORM private.rate_limit('create_tournament', 5, interval '7 days');
  IF NOT EXISTS (SELECT 1 FROM public.sports WHERE id = p_sport_id)
     OR p_starts_on IS NULL OR p_ends_on IS NULL
     OR p_ends_on < p_starts_on OR p_ends_on > p_starts_on + 366 THEN
    PERFORM private.fail('validation', 400);
  END IF;
  IF v_format NOT IN ('knockout','league','cup') THEN
    PERFORM private.fail('validation', 400);
  END IF;
  IF p_max_teams IS NOT NULL AND p_max_teams NOT BETWEEN 2 AND 64 THEN
    PERFORM private.fail('validation', 400);
  END IF;
  IF p_ground_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.grounds WHERE id = p_ground_id) THEN
    PERFORM private.fail('validation', 400);
  END IF;

  INSERT INTO public.leagues (name, sport_id, description, starts_on, ends_on, registration_closes_at, created_by, invite_code, format, max_teams, ground_id)
  VALUES (v_name, p_sport_id, v_desc, p_starts_on, p_ends_on, p_registration_closes_at, v_uid, v_code, v_format, p_max_teams, p_ground_id)
  RETURNING id INTO v_id;

  PERFORM private.audit('tournament_create', 'league', v_id::text);
  RETURN v_id;
END;
$$;
GRANT EXECUTE ON FUNCTION public.create_tournament(text, smallint, text, date, date, timestamptz, text, smallint, uuid) TO authenticated;

-- 3. generate_league_fixtures — intentionally OMITTED.
--    The external migration 20261218000008_tournament_format_and_max_teams.sql
--    provides the definitive knockout/cup-aware version that builds on the
--    columns added above. On a fresh rebuild, ensure 00008 runs AFTER the
--    ALTER TABLE (columns) block — or merge them into one file.

-- 4. join_league: respect max_teams -----------------------------------------
CREATE OR REPLACE FUNCTION public.join_league(p_league_id uuid, p_team_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user(true);
  l public.leagues%rowtype;
  t public.teams%rowtype;
BEGIN
  PERFORM private.rate_limit('join_league', 20, interval '1 day');
  SELECT * INTO t FROM public.teams WHERE id = p_team_id AND status = 'active';
  IF NOT FOUND OR NOT private.is_team_admin(p_team_id, v_uid) THEN
    PERFORM private.fail('forbidden', 403);
  END IF;
  SELECT * INTO l FROM public.leagues WHERE id = p_league_id AND status IN ('upcoming', 'active') FOR UPDATE;
  IF NOT FOUND OR l.sport_id <> t.sport_id THEN
    PERFORM private.fail('not_found', 404);
  END IF;
  IF l.registration_closes_at IS NOT NULL AND l.registration_closes_at < now() THEN
    PERFORM private.fail('registration_closed', 409);
  END IF;
  IF (SELECT count(*) FROM public.league_teams WHERE league_id = p_league_id) >= COALESCE(l.max_teams, 64) THEN
    PERFORM private.fail('league_full', 409);
  END IF;
  INSERT INTO public.league_teams (league_id, team_id)
  VALUES (p_league_id, p_team_id)
  ON CONFLICT DO NOTHING;
END;
$$;

-- 5. join_league_by_code: respect max_teams ---------------------------------
CREATE OR REPLACE FUNCTION public.join_league_by_code(p_invite_code text, p_team_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user(true);
  v_code text := upper(trim(coalesce(p_invite_code, '')));
  v_league public.leagues%rowtype;
  v_team public.teams%rowtype;
BEGIN
  PERFORM private.rate_limit('join_league_code', 20, interval '1 day');
  IF v_code = '' THEN PERFORM private.fail('validation', 400); END IF;
  SELECT * INTO v_team FROM public.teams WHERE id = p_team_id AND status = 'active';
  IF NOT FOUND OR NOT private.is_team_admin(p_team_id, v_uid) THEN PERFORM private.fail('forbidden', 403); END IF;
  SELECT * INTO v_league FROM public.leagues WHERE upper(invite_code) = v_code AND status IN ('upcoming', 'active') FOR UPDATE;
  IF NOT FOUND THEN PERFORM private.fail('not_found', 404); END IF;
  IF v_league.sport_id <> v_team.sport_id THEN PERFORM private.fail('sport_mismatch', 400); END IF;
  IF v_league.registration_closes_at IS NOT NULL AND v_league.registration_closes_at < now() THEN
    PERFORM private.fail('registration_closed', 409);
  END IF;
  IF (SELECT count(*) FROM public.league_teams WHERE league_id = v_league.id) >= COALESCE(v_league.max_teams, 64) THEN
    PERFORM private.fail('league_full', 409);
  END IF;

  INSERT INTO public.league_teams (league_id, team_id) VALUES (v_league.id, p_team_id) ON CONFLICT DO NOTHING;
  UPDATE public.league_team_invites SET status = 'accepted' WHERE league_id = v_league.id AND team_id = p_team_id AND status = 'pending';
  RETURN v_league.id;
END;
$$;

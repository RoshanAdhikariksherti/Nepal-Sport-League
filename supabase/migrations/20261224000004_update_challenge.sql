-- =====================================================================
-- NSL: update_challenge() — edit/reschedule an OPEN challenge
-- (spec 235 Challenge Management). Consumed by ManageChallengesScreen
-- "Edit" flow (src/app/managechallengesscreen.tsx).
--
-- Before this migration no update path existed anywhere in
-- supabase/migrations, so a wrong time/ground forced cancel + recreate.
--
-- Mirrors create_challenge (20261218000004:51-68) validation so an edit can
-- never produce a row that creation would have rejected:
--   * window: now + 1h .. now + 90d
--   * skill enum, players_per_side 2..22
--   * ground: verified-or-own ground row, else name + in-range coords
--   * league window re-checked when the challenge belongs to a league
--   * private.has_overlap() re-checked for the new time
-- Permission mirrors delete_challenge (20261218000005:32): platform admin OR
-- the creator OR an admin of the challenging team. Only 'open' challenges are
-- editable — once accepted/confirmed a match depends on the schedule.
-- sport_id / target_team_id are intentionally NOT editable (they define who
-- and what the challenge is; changing them means creating a new challenge).
-- =====================================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.update_challenge(
  p_challenge_id uuid,
  p_starts_at timestamptz default null,
  p_ground_id uuid default null,
  p_ground_name text default null,
  p_lat numeric default null,
  p_lng numeric default null,
  p_players_per_side smallint default null,
  p_skill text default null,
  p_notes text default null)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user(true);
  c public.challenges%rowtype;
  g public.grounds%rowtype;
  lg public.leagues%rowtype;
  v_starts_at timestamptz;
  v_ground_id uuid;
  v_ground_name text;
  v_lat numeric;
  v_lng numeric;
  v_pps smallint;
  v_skill text;
  v_notes text;
BEGIN
  IF p_challenge_id IS NULL THEN PERFORM private.fail('validation', 400); END IF;
  PERFORM private.rate_limit('update_challenge', 20, interval '1 day');

  SELECT * INTO c FROM public.challenges WHERE id = p_challenge_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM private.fail('not_found', 404); END IF;

  -- Same permission bar as delete_challenge: platform admin OR creator OR the
  -- challenging team's admin (admin/captain/vice-captain).
  IF NOT (private.is_platform_admin() OR v_uid = c.created_by
          OR private.is_team_admin(c.team_id, v_uid)) THEN
    PERFORM private.fail('forbidden', 403);
  END IF;

  -- Only an open challenge may be edited; accepted/confirmed ones already have
  -- a scheduled match riding on them.
  IF c.status <> 'open' THEN PERFORM private.fail('invalid_state', 409); END IF;

  -- Resolve the edited values, falling back to the stored ones (partial edit).
  v_starts_at   := COALESCE(p_starts_at, c.starts_at);
  v_pps         := COALESCE(p_players_per_side, c.players_per_side);
  v_skill       := COALESCE(p_skill, c.skill);
  v_notes       := CASE WHEN p_notes IS NULL THEN c.notes ELSE private.v_opt_text(p_notes, 200) END;

  IF v_starts_at < now() + interval '1 hour' OR v_starts_at > now() + interval '90 days' THEN
    PERFORM private.fail('validation', 400);
  END IF;
  IF v_skill NOT IN ('beginner', 'intermediate', 'pro') OR v_pps NOT BETWEEN 2 AND 22 THEN
    PERFORM private.fail('validation', 400);
  END IF;

  -- Ground: an explicit id wins; explicit name+coords second; otherwise keep
  -- the stored venue untouched.
  IF p_ground_id IS NOT NULL THEN
    SELECT * INTO g FROM public.grounds WHERE id = p_ground_id AND (verified OR created_by = v_uid);
    IF NOT FOUND THEN PERFORM private.fail('validation', 400); END IF;
    v_ground_id := g.id;
    v_ground_name := g.name;
    v_lat := round(g.lat, 5);
    v_lng := round(g.lng, 5);
  ELSIF p_ground_name IS NOT NULL THEN
    v_ground_id := NULL;
    v_ground_name := private.v_text(p_ground_name, 2, 80);
    IF p_lat IS NULL OR p_lng IS NULL OR p_lat NOT BETWEEN -90 AND 90 OR p_lng NOT BETWEEN -180 AND 180 THEN
      PERFORM private.fail('validation', 400);
    END IF;
    v_lat := round(p_lat, 5);
    v_lng := round(p_lng, 5);
  ELSE
    v_ground_id := c.ground_id;
    v_ground_name := c.ground_name;
    v_lat := c.lat;
    v_lng := c.lng;
  END IF;

  -- A league-bound challenge must stay inside its league window.
  IF c.league_id IS NOT NULL THEN
    SELECT * INTO lg FROM public.leagues WHERE id = c.league_id AND status IN ('upcoming', 'active');
    IF NOT FOUND OR v_starts_at::date < lg.starts_on OR v_starts_at::date > lg.ends_on THEN
      PERFORM private.fail('validation', 400);
    END IF;
  END IF;

  -- The team must still be free at the new time.
  IF private.has_overlap(c.team_id, v_starts_at) THEN PERFORM private.fail('time_conflict', 409); END IF;

  UPDATE public.challenges
     SET starts_at = v_starts_at,
         ground_id = v_ground_id,
         ground_name = v_ground_name,
         lat = v_lat,
         lng = v_lng,
         players_per_side = v_pps,
         skill = v_skill,
         notes = v_notes
   WHERE id = c.id;

  PERFORM private.audit('update_challenge', 'challenge', c.id::TEXT,
    jsonb_build_object('starts_at', v_starts_at, 'ground_name', v_ground_name,
                       'players_per_side', v_pps, 'skill', v_skill));

  RETURN jsonb_build_object(
    'success', true,
    'challenge_id', c.id,
    'starts_at', v_starts_at,
    'ground_id', v_ground_id,
    'ground_name', v_ground_name,
    'lat', v_lat,
    'lng', v_lng,
    'players_per_side', v_pps,
    'skill', v_skill,
    'notes', v_notes
  );
END;
$$;

REVOKE ALL ON FUNCTION public.update_challenge(
  uuid, timestamptz, uuid, text, numeric, numeric, smallint, text, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_challenge(
  uuid, timestamptz, uuid, text, numeric, numeric, smallint, text, text
) TO authenticated;

COMMIT;

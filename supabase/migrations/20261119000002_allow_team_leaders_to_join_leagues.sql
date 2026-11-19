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
  IF (SELECT count(*) FROM public.league_teams WHERE league_id = p_league_id) >= 64 THEN
    PERFORM private.fail('league_full', 409);
  END IF;
  INSERT INTO public.league_teams (league_id, team_id)
  VALUES (p_league_id, p_team_id)
  ON CONFLICT DO NOTHING;
END;
$$;

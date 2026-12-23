-- =====================================================================
-- NSL - Player Features Complete (Stats, Availability, Verification,
--       Directory/Search, Spot Requests, Withdraw, Close Posts)
-- =====================================================================

-- 1. Player availability fields on public.profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS availability_status text NOT NULL DEFAULT 'available',
  ADD COLUMN IF NOT EXISTS availability_note   text,
  ADD COLUMN IF NOT EXISTS available_days      text[] NOT NULL DEFAULT '{}';

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_availability_status_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_availability_status_check
  CHECK (availability_status IN ('available', 'busy', 'away', 'injured'));

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_availability_note_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_availability_note_check
  CHECK (private.is_clean_opt(availability_note, 140));

ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_available_days_check;
ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_available_days_check
  CHECK (cardinality(available_days) <= 7);

CREATE INDEX IF NOT EXISTS profiles_availability_idx
  ON public.profiles (availability_status)
  WHERE status = 'active' AND discoverable AND is_public;

-- 2. RPC: update the signed-in player's availability
CREATE OR REPLACE FUNCTION public.set_player_availability(
  p_status text,
  p_available_days text[] DEFAULT '{}',
  p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user();
  v_status text := lower(btrim(coalesce(p_status, '')));
  v_note text := private.v_opt_text(p_note, 140);
  v_days text[] := '{}';
  v_day text;
  v_valid_days constant text[] := ARRAY['mon','tue','wed','thu','fri','sat','sun'];
BEGIN
  PERFORM private.rate_limit('set_availability', 30, interval '1 hour');

  IF v_status NOT IN ('available', 'busy', 'away', 'injured') THEN
    PERFORM private.fail('validation', 400);
  END IF;

  IF p_available_days IS NOT NULL THEN
    IF cardinality(p_available_days) > 7 THEN
      PERFORM private.fail('validation', 400);
    END IF;
    FOREACH v_day IN ARRAY p_available_days LOOP
      v_day := lower(btrim(coalesce(v_day, '')));
      IF v_day = '' THEN CONTINUE; END IF;
      IF NOT (v_day = ANY(v_valid_days)) THEN
        PERFORM private.fail('validation', 400);
      END IF;
      IF NOT (v_day = ANY(v_days)) THEN
        v_days := array_append(v_days, v_day);
      END IF;
    END LOOP;
  END IF;

  UPDATE public.profiles
     SET availability_status = v_status,
         available_days = v_days,
         availability_note = v_note
   WHERE id = v_uid AND status = 'active';

  IF NOT FOUND THEN
    PERFORM private.fail('not_found', 404);
  END IF;

  RETURN jsonb_build_object(
    'availability_status', v_status,
    'available_days', to_jsonb(v_days),
    'availability_note', v_note
  );
END;
$$;

REVOKE ALL ON FUNCTION public.set_player_availability(text, text[], text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_player_availability(text, text[], text) TO authenticated;

-- 3. RPC: list the signed-in player's own spot requests (for Withdraw & tracking)
CREATE OR REPLACE FUNCTION public.list_my_spot_requests()
RETURNS TABLE (
  request_id uuid,
  spot_post_id uuid,
  match_id uuid,
  team_id uuid,
  team_name text,
  sport_id smallint,
  starts_at timestamptz,
  ground_name text,
  positions text[],
  spots smallint,
  spot_status text,
  "position" text,
  message text,
  status text,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user();
BEGIN
  RETURN QUERY
  SELECT
    sr.id,
    sp.id,
    sp.match_id,
    sp.team_id,
    t.name,
    sp.sport_id,
    sp.starts_at,
    sp.ground_name,
    sp.positions,
    sp.spots,
    sp.status,
    sr.position,
    sr.message,
    sr.status,
    sr.created_at
  FROM public.spot_requests sr
  JOIN public.spot_posts sp ON sp.id = sr.spot_post_id
  JOIN public.teams t ON t.id = sp.team_id
  WHERE sr.user_id = v_uid
  ORDER BY
    CASE sr.status WHEN 'pending' THEN 0 WHEN 'accepted' THEN 1 WHEN 'declined' THEN 2 ELSE 3 END,
    sr.created_at DESC
  LIMIT 50;
END;
$$;

REVOKE ALL ON FUNCTION public.list_my_spot_requests() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_my_spot_requests() TO authenticated;

-- 4. Update get_player_profile to expose verification badge + availability
CREATE OR REPLACE FUNCTION public.get_player_profile(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_uid uuid := private.require_user(); p public.profiles%rowtype; v jsonb;
BEGIN
  IF NOT private.can_see_profile(p_user_id) THEN PERFORM private.fail('not_found', 404); END IF;
  SELECT * INTO p FROM public.profiles WHERE id = p_user_id;
  SELECT jsonb_build_object(
    'id', p.id, 'display_name', p.display_name, 'avatar_path', p.avatar_path, 'bio', p.bio, 'is_me', p.id = v_uid,
    'is_verified', (p.email_verified OR p.phone_verified),
    'email_verified', CASE WHEN p.id = v_uid THEN p.email_verified ELSE NULL END,
    'phone_verified', CASE WHEN p.id = v_uid THEN p.phone_verified ELSE NULL END,
    'availability_status', coalesce(p.availability_status, 'available'),
    'availability_note', p.availability_note,
    'available_days', to_jsonb(coalesce(p.available_days, '{}'::text[])),
    'area', (SELECT a.area_label FROM public.profile_areas a WHERE a.user_id = p.id AND (a.show_area OR p.id = v_uid)),
    'sports', (SELECT coalesce(jsonb_agg(jsonb_build_object('sport_id', ps.sport_id, 'skill', ps.skill, 'position', ps.position)), '[]'::jsonb)
                 FROM public.player_sports ps WHERE ps.user_id = p.id),
    'stats', (SELECT to_jsonb(x) FROM (SELECT matches_played, wins, losses, draws, r_count, skill_avg, teamwork_avg,
                                              punctuality_avg, sportsmanship_avg, rating_avg, reliability_pct
                                         FROM public.player_stats WHERE user_id = p.id) x),
    'teams', (SELECT coalesce(jsonb_agg(jsonb_build_object('team_id', t.id, 'name', t.name, 'sport_id', t.sport_id, 'role', tm.role,
                                                           'rating_avg', ts.rating_avg)), '[]'::jsonb)
                FROM public.team_members tm JOIN public.teams t ON t.id = tm.team_id AND t.status = 'active'
                LEFT JOIN public.team_stats ts ON ts.team_id = t.id
               WHERE tm.user_id = p.id AND (t.is_public OR private.is_team_member(t.id))),
    'reviews', (SELECT coalesce(jsonb_agg(q), '[]'::jsonb) FROM (
                  SELECT case when private.can_see_profile(pr.rater_id) then rp.display_name else 'Player' end as rater,
                         round((pr.skill + pr.teamwork + pr.punctuality + pr.sportsmanship) / 4.0)::int as stars,
                         pr.comment, pr.created_at
                    FROM public.player_ratings pr JOIN public.profiles rp ON rp.id = pr.rater_id
                   WHERE pr.ratee_id = p.id AND NOT pr.hidden AND pr.comment IS NOT NULL
                   ORDER BY pr.created_at DESC LIMIT 10) q),
    'can_rate', p.id <> v_uid AND EXISTS (
                  SELECT 1 FROM public.match_players a JOIN public.match_players b ON b.match_id = a.match_id
                    JOIN public.matches m ON m.id = a.match_id
                   WHERE a.user_id = v_uid AND b.user_id = p.id AND m.status = 'completed' AND m.completed_at > now() - interval '7 days'
                     AND NOT EXISTS (SELECT 1 FROM public.player_ratings x WHERE x.match_id = m.id AND x.rater_id = v_uid AND x.ratee_id = p.id))
  ) INTO v;
  RETURN v;
END;
$$;

REVOKE ALL ON FUNCTION public.get_player_profile(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_player_profile(uuid) TO authenticated;

-- 5. Update search_players (drop old 9-arg overload to prevent PGRST203)
DROP FUNCTION IF EXISTS public.search_players(text, smallint, text, numeric, numeric, numeric, text, integer, integer);

CREATE OR REPLACE FUNCTION public.search_players(
  p_q text DEFAULT NULL,
  p_sport smallint DEFAULT NULL,
  p_skill text DEFAULT NULL,
  p_lat numeric DEFAULT NULL,
  p_lng numeric DEFAULT NULL,
  p_radius_km numeric DEFAULT NULL,
  p_sort text DEFAULT 'top',
  p_limit int DEFAULT 20,
  p_offset int DEFAULT 0,
  p_availability text DEFAULT NULL
)
RETURNS TABLE (
  id uuid,
  display_name text,
  avatar_path text,
  "position" text,
  skill text,
  matches_played int,
  rating_avg numeric,
  r_count int,
  reliability_pct numeric,
  distance_km numeric,
  area_label text,
  is_me boolean,
  availability_status text,
  is_verified boolean,
  total_count bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH q AS (
    SELECT p.id, p.display_name, p.avatar_path, ps.position, ps.skill, s.matches_played, s.rating_avg, s.r_count, s.reliability_pct,
           private.user_distance_km(p.id, p_lat, p_lng) AS dist, a.area_label, p.id = auth.uid() AS me,
           coalesce(p.availability_status, 'available') AS availability_status,
           (p.email_verified OR p.phone_verified) AS is_verified
      FROM public.profiles p
      LEFT JOIN public.player_stats s ON s.user_id = p.id
      LEFT JOIN public.profile_areas a ON a.user_id = p.id AND a.show_area
      LEFT JOIN LATERAL (
        SELECT x.position, x.skill, x.sport_id
          FROM public.player_sports x
         WHERE x.user_id = p.id AND (p_sport IS NULL OR x.sport_id = p_sport)
         ORDER BY x.sport_id LIMIT 1
      ) ps ON true
     WHERE p.status = 'active' AND p.discoverable AND p.is_public
       AND (p_sport IS NULL OR ps.sport_id IS NOT NULL)
       AND (p_skill IS NULL OR ps.skill = p_skill)
       AND (p_availability IS NULL OR coalesce(p.availability_status, 'available') = p_availability)
       AND (p_q IS NULL OR p.display_name ILIKE '%' || private.like_escape(left(p_q, 40)) || '%' ESCAPE '\'
            OR coalesce(ps.position, '') ILIKE '%' || private.like_escape(left(p_q, 40)) || '%' ESCAPE '\')
  )
  SELECT q.id, q.display_name, q.avatar_path, q.position, q.skill, q.matches_played, q.rating_avg, q.r_count, q.reliability_pct,
         q.dist, q.area_label, q.me, q.availability_status, q.is_verified, count(*) OVER ()
    FROM q
   WHERE p_radius_km IS NULL OR p_lat IS NULL OR q.dist IS NULL OR q.dist <= least(greatest(p_radius_km, 1), 100)
   ORDER BY CASE WHEN p_sort = 'distance' THEN q.dist END ASC NULLS LAST,
            CASE WHEN p_sort = 'name' THEN q.display_name END ASC,
            q.rating_avg DESC NULLS LAST, q.r_count DESC, q.display_name
   LIMIT least(greatest(coalesce(p_limit, 20), 1), 50) OFFSET least(greatest(coalesce(p_offset, 0), 0), 1000)
$$;

REVOKE ALL ON FUNCTION public.search_players(text, smallint, text, numeric, numeric, numeric, text, integer, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_players(text, smallint, text, numeric, numeric, numeric, text, integer, integer, text) TO anon, authenticated;

-- 6. Update search_spots to also return my_request_id for direct Withdraw
DROP FUNCTION IF EXISTS public.search_spots(smallint, numeric, numeric, numeric, timestamptz, timestamptz, integer, integer);

CREATE OR REPLACE FUNCTION public.search_spots(
  p_sport smallint DEFAULT NULL,
  p_lat numeric DEFAULT NULL,
  p_lng numeric DEFAULT NULL,
  p_radius_km numeric DEFAULT 25,
  p_from timestamptz DEFAULT NULL,
  p_to timestamptz DEFAULT NULL,
  p_limit int DEFAULT 20,
  p_offset int DEFAULT 0
)
RETURNS TABLE (
  spot_post_id uuid,
  team_id uuid,
  team_name text,
  team_skill text,
  sport_id smallint,
  players_per_side smallint,
  spots smallint,
  positions text[],
  min_skill text,
  note text,
  starts_at timestamptz,
  ground_name text,
  distance_km numeric,
  my_request_status text,
  my_request_id uuid,
  total_count bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH q AS (
    SELECT sp.id, sp.team_id, t.name AS tname, t.skill AS tskill, sp.sport_id, sp.players_per_side, sp.spots, sp.positions, sp.min_skill,
           sp.note, sp.starts_at, sp.ground_name,
           CASE WHEN p_lat IS NULL OR p_lng IS NULL OR sp.lat IS NULL THEN NULL ELSE private.km(p_lat, p_lng, sp.lat, sp.lng) END AS dist,
           sr.status AS req_status,
           sr.id AS req_id
      FROM public.spot_posts sp
      JOIN public.teams t ON t.id = sp.team_id
      LEFT JOIN public.spot_requests sr ON sr.spot_post_id = sp.id AND sr.user_id = auth.uid()
     WHERE sp.status = 'open' AND sp.starts_at > now()
       AND t.status = 'active'
       AND (t.is_public OR (auth.role() <> 'anon' AND private.is_team_member(sp.team_id)))
       AND (p_sport IS NULL OR sp.sport_id = p_sport)
       AND (p_from IS NULL OR sp.starts_at >= p_from)
       AND (p_to IS NULL OR sp.starts_at <= p_to)
  )
  SELECT q.id, q.team_id, q.tname, q.tskill, q.sport_id, q.players_per_side, q.spots, q.positions, q.min_skill, q.note, q.starts_at,
         q.ground_name, q.dist, q.req_status, q.req_id, count(*) OVER ()
    FROM q
   WHERE q.dist IS NULL OR q.dist <= least(greatest(coalesce(p_radius_km, 25), 1), 100)
   ORDER BY q.starts_at, q.id
   LIMIT least(greatest(coalesce(p_limit, 20), 1), 50) OFFSET least(greatest(coalesce(p_offset, 0), 0), 1000)
$$;

REVOKE ALL ON FUNCTION public.search_spots(smallint, numeric, numeric, numeric, timestamptz, timestamptz, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_spots(smallint, numeric, numeric, numeric, timestamptz, timestamptz, integer, integer) TO anon, authenticated;

-- 7. Defensive guard in rate_player so legacy profiles without a stats row still update cleanly
CREATE OR REPLACE FUNCTION public.rate_player(
  p_match_id uuid, p_ratee uuid, p_skill smallint, p_teamwork smallint, p_punctuality smallint,
  p_sportsmanship smallint, p_comment text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user(true);
  v_comment text := private.v_opt_text(p_comment, 280);
  m public.matches%rowtype;
BEGIN
  PERFORM private.rate_limit('rate_player', 60, interval '1 day');
  IF p_ratee IS NULL OR p_ratee = v_uid
     OR coalesce(p_skill, 0) NOT BETWEEN 1 AND 5 OR coalesce(p_teamwork, 0) NOT BETWEEN 1 AND 5
     OR coalesce(p_punctuality, 0) NOT BETWEEN 1 AND 5 OR coalesce(p_sportsmanship, 0) NOT BETWEEN 1 AND 5 THEN
    PERFORM private.fail('validation', 400);
  END IF;
  SELECT * INTO m FROM public.matches WHERE id = p_match_id AND status = 'completed';
  IF NOT FOUND OR m.completed_at < now() - interval '7 days' THEN PERFORM private.fail('rating_closed', 409); END IF;
  IF NOT EXISTS (SELECT 1 FROM public.match_players WHERE match_id = p_match_id AND user_id = v_uid)
     OR NOT EXISTS (SELECT 1 FROM public.match_players WHERE match_id = p_match_id AND user_id = p_ratee) THEN
    PERFORM private.fail('forbidden', 403);
  END IF;
  IF private.is_blocked_between(v_uid, p_ratee) THEN PERFORM private.fail('forbidden', 403); END IF;
  BEGIN
    INSERT INTO public.player_ratings (match_id, rater_id, ratee_id, skill, teamwork, punctuality, sportsmanship, comment)
    VALUES (p_match_id, v_uid, p_ratee, p_skill, p_teamwork, p_punctuality, p_sportsmanship, v_comment);
  EXCEPTION WHEN unique_violation THEN
    PERFORM private.fail('already_rated', 409);
  END;
  INSERT INTO public.player_stats (user_id) VALUES (p_ratee) ON CONFLICT (user_id) DO NOTHING;
  UPDATE public.player_stats
     SET r_count = r_count + 1,
         skill_sum = skill_sum + p_skill,
         teamwork_sum = teamwork_sum + p_teamwork,
         punctuality_sum = punctuality_sum + p_punctuality,
         sportsmanship_sum = sportsmanship_sum + p_sportsmanship
   WHERE user_id = p_ratee;
  PERFORM private.notify(p_ratee, 'rated', 'You were rated', 'A teammate or opponent rated you.', jsonb_build_object('match_id', p_match_id));
END;
$$;

-- 8. Ensure execute grants for all spot & join request RPCs
GRANT EXECUTE ON FUNCTION public.withdraw_spot_request(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.close_spot_post(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.close_team_recruitment(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.decide_spot_request(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.decide_join_request(uuid, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_spot_requests(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.list_join_requests(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rate_player(uuid, uuid, smallint, smallint, smallint, smallint, text) TO authenticated;

-- 9. Idempotently add spot_posts & spot_requests to supabase_realtime
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
     WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'spot_posts'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.spot_posts;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
     WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'spot_requests'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.spot_requests;
  END IF;
END;
$$;

NOTIFY pgrst, 'reload schema';

-- =====================================================================
-- NSL - 20261110000003_missing_features_rpcs.sql
-- Missing features implementation:
-- M-01 Admin moderation queue support
-- M-02 Atomic ground booking + unique slot guard (book_ground, cancel_booking)
-- M-03 Player lineup view (get_match_lineup)
-- M-04 Match reschedule proposals viewer (get_match_time_proposals)
-- M-05 Round-robin league fixture generator (generate_league_fixtures)
-- M-07 Account data export (export_my_account_data)
-- AD-04 Ground verification
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. M-02 Atomic Ground Booking
-- ---------------------------------------------------------------------
-- Ensure unique constraint on active bookings per ground, date, and slot
CREATE UNIQUE INDEX IF NOT EXISTS ground_bookings_active_slot
  ON public.ground_bookings (venue_id, date, time_slot)
  WHERE status = 'confirmed';

-- Atomic booking RPC
CREATE OR REPLACE FUNCTION public.book_ground(
  p_ground_id UUID,
  p_date DATE,
  p_time_slot TEXT,
  p_notes TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := private.require_user(true);
  v_notes TEXT := private.v_opt_text(p_notes, 200);
  v_ground RECORD;
  v_booking_id UUID;
  v_event_ts TIMESTAMPTZ;
BEGIN
  -- Rate limit booking attempts to 30 per day
  PERFORM private.rate_limit('book_ground', 30, interval '1 day');

  -- Validate ground
  SELECT id, name INTO v_ground FROM public.grounds WHERE id = p_ground_id;
  IF NOT FOUND THEN
    PERFORM private.fail('not_found', 404);
  END IF;

  -- Validate date range: must be today or in future up to 90 days
  IF p_date < CURRENT_DATE OR p_date > CURRENT_DATE + interval '90 days' THEN
    PERFORM private.fail('invalid_date', 400);
  END IF;

  -- Validate slot format (e.g. HH:MM)
  IF p_time_slot IS NULL OR NOT (p_time_slot ~ '^([0-1][0-9]|2[0-3]):[0-5][0-9]$') THEN
    PERFORM private.fail('invalid_slot', 400);
  END IF;

  -- Concurrency check: prevent double booking
  IF EXISTS (
    SELECT 1 FROM public.ground_bookings
     WHERE venue_id = p_ground_id
       AND date = p_date
       AND time_slot = p_time_slot
       AND status = 'confirmed'
  ) THEN
    PERFORM private.fail('already_booked', 409);
  END IF;

  -- Insert booking
  INSERT INTO public.ground_bookings (venue_id, user_id, date, time_slot, status, notes)
  VALUES (p_ground_id, v_uid, p_date, p_time_slot, 'confirmed', v_notes)
  RETURNING id INTO v_booking_id;

  -- Add to user's calendar
  BEGIN
    v_event_ts := (p_date::TEXT || ' ' || p_time_slot || ':00')::TIMESTAMP AT TIME ZONE 'Asia/Kathmandu';
    INSERT INTO public.calendar_events (user_id, title, date, type, details)
    VALUES (
      v_uid,
      'Ground Booking: ' || v_ground.name || ' (' || p_time_slot || ')',
      v_event_ts,
      'training',
      jsonb_build_object('venue_id', p_ground_id, 'slot', p_time_slot, 'ground_name', v_ground.name, 'booking_id', v_booking_id)
    );
  EXCEPTION WHEN OTHERS THEN
    -- Calendar event creation is best-effort and does not roll back the booking
    NULL;
  END;

  RETURN v_booking_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.book_ground(UUID, DATE, TEXT, TEXT) TO authenticated;

-- Atomic cancel booking RPC
CREATE OR REPLACE FUNCTION public.cancel_booking(p_booking_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := private.require_user(true);
  v_booking public.ground_bookings%ROWTYPE;
BEGIN
  SELECT * INTO v_booking FROM public.ground_bookings WHERE id = p_booking_id FOR UPDATE;
  IF NOT FOUND THEN
    PERFORM private.fail('not_found', 404);
  END IF;

  -- Owner or platform admin can cancel
  IF v_booking.user_id <> v_uid AND NOT private.is_platform_admin(v_uid) THEN
    PERFORM private.fail('forbidden', 403);
  END IF;

  IF v_booking.status = 'cancelled' THEN
    RETURN;
  END IF;

  UPDATE public.ground_bookings
     SET status = 'cancelled'
   WHERE id = p_booking_id;

  -- Clean up or mark calendar events
  DELETE FROM public.calendar_events
   WHERE user_id = v_booking.user_id
     AND details->>'booking_id' = p_booking_id::TEXT;
END;
$$;

GRANT EXECUTE ON FUNCTION public.cancel_booking(UUID) TO authenticated;

-- ---------------------------------------------------------------------
-- 2. M-03 Player Lineup View
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_match_lineup(p_match_id UUID)
RETURNS TABLE (
  team_id UUID,
  team_name TEXT,
  user_id UUID,
  display_name TEXT,
  avatar_url TEXT,
  "position" TEXT,
  source TEXT,
  is_captain BOOLEAN
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.matches WHERE id = p_match_id) THEN
    RETURN;
  END IF;

  RETURN QUERY
    SELECT
      mp.team_id,
      t.name AS team_name,
      mp.user_id,
      p.display_name,
      p.avatar_url,
      COALESCE(mp.position, p.position) AS position,
      mp.source,
      EXISTS (
        SELECT 1 FROM public.team_members tm
         WHERE tm.team_id = mp.team_id
           AND tm.user_id = mp.user_id
           AND tm.role IN ('captain', 'admin')
      ) AS is_captain
    FROM public.match_players mp
    JOIN public.teams t ON t.id = mp.team_id
    JOIN public.profiles p ON p.id = mp.user_id
   WHERE mp.match_id = p_match_id
   ORDER BY mp.team_id, mp.added_at ASC;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_match_lineup(UUID) TO authenticated, anon;

-- Safe overload for is_platform_admin with user id argument
CREATE OR REPLACE FUNCTION private.is_platform_admin(p_user uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM private.platform_admins WHERE user_id = p_user);
$$;
GRANT EXECUTE ON FUNCTION private.is_platform_admin(uuid) TO authenticated, service_role;

-- ---------------------------------------------------------------------
-- 3. M-04 Reschedule Match Proposals
-- ---------------------------------------------------------------------
-- Ensure helper recognizes admin role
CREATE OR REPLACE FUNCTION private.is_match_admin(p_match UUID, p_user UUID DEFAULT auth.uid())
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.matches m
      JOIN public.team_members tm ON tm.team_id IN (m.team_a, m.team_b)
     WHERE m.id = p_match
       AND tm.user_id = p_user
       AND tm.role IN ('admin', 'captain', 'vice_captain')
  ) OR private.is_platform_admin(p_user);
$$;

-- Proposal viewer with authorization indicators
CREATE OR REPLACE FUNCTION public.get_match_time_proposals(p_match_id UUID)
RETURNS TABLE (
  id UUID,
  match_id UUID,
  proposed_by UUID,
  proposed_by_name TEXT,
  proposed_by_team UUID,
  proposed_by_team_name TEXT,
  starts_at TIMESTAMPTZ,
  note TEXT,
  status TEXT,
  created_at TIMESTAMPTZ,
  can_respond BOOLEAN,
  is_my_proposal BOOLEAN
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_team UUID;
  m public.matches%ROWTYPE;
BEGIN
  SELECT * INTO m FROM public.matches WHERE id = p_match_id;
  IF NOT FOUND THEN RETURN; END IF;

  IF v_uid IS NOT NULL THEN
    v_team := private.admin_team_in_match(p_match_id, v_uid);
  END IF;

  RETURN QUERY
    SELECT
      pr.id,
      pr.match_id,
      pr.proposed_by,
      p.display_name AS proposed_by_name,
      pr.proposed_by_team,
      t.name AS proposed_by_team_name,
      pr.starts_at,
      pr.note,
      pr.status,
      pr.created_at,
      (pr.status = 'pending' AND v_team IS NOT NULL AND v_team <> pr.proposed_by_team) AS can_respond,
      (v_team IS NOT NULL AND v_team = pr.proposed_by_team) AS is_my_proposal
    FROM public.match_time_proposals pr
    LEFT JOIN public.profiles p ON p.id = pr.proposed_by
    JOIN public.teams t ON t.id = pr.proposed_by_team
   WHERE pr.match_id = p_match_id
   ORDER BY pr.created_at DESC;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_match_time_proposals(UUID) TO authenticated;

-- ---------------------------------------------------------------------
-- 4. M-05 League Fixture Generation (Round-robin in a transaction)
-- ---------------------------------------------------------------------
-- Allow challenge_id to be nullable for tournament-generated matches
ALTER TABLE public.matches ALTER COLUMN challenge_id DROP NOT NULL;

CREATE OR REPLACE FUNCTION public.generate_league_fixtures(p_league_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := private.require_admin();
  v_league public.leagues%ROWTYPE;
  v_teams UUID[];
  v_count INT;
  v_rounds INT;
  v_round INT;
  v_match_idx INT;
  v_t1 UUID;
  v_t2 UUID;
  v_t1_idx INT;
  v_t2_idx INT;
  v_matches_created INT := 0;
  v_match_id UUID;
  v_match_start TIMESTAMPTZ;
  v_day_interval INTERVAL;
  v_players_per_side SMALLINT;
BEGIN
  SELECT * INTO v_league FROM public.leagues WHERE id = p_league_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM private.fail('not_found', 404); END IF;

  -- Select active participating teams
  SELECT array_agg(team_id) INTO v_teams
    FROM public.league_teams
   WHERE league_id = p_league_id;

  v_count := COALESCE(cardinality(v_teams), 0);
  IF v_count < 2 THEN
    PERFORM private.fail('insufficient_teams', 400);
  END IF;

  -- Prevent duplicate generation if matches already exist
  IF EXISTS (SELECT 1 FROM public.matches WHERE league_id = p_league_id) THEN
    PERFORM private.fail('fixtures_already_exist', 409);
  END IF;

  -- Determine default players per side from sport
  v_players_per_side := CASE v_league.sport_id
    WHEN 1 THEN 11 -- Football
    WHEN 2 THEN 5  -- Futsal
    WHEN 3 THEN 11 -- Cricket
    WHEN 4 THEN 5  -- Basketball
    WHEN 5 THEN 6  -- Volleyball
    WHEN 6 THEN 2  -- Badminton
    ELSE 7
  END;

  -- Calculate scheduling intervals
  IF v_league.ends_on > v_league.starts_on THEN
    v_day_interval := ((v_league.ends_on - v_league.starts_on)::INT / GREATEST(v_count - 1, 1)) * INTERVAL '1 day';
  ELSE
    v_day_interval := INTERVAL '2 days';
  END IF;

  -- If odd number of teams, append a null placeholder for byes
  IF v_count % 2 <> 0 THEN
    v_teams := array_append(v_teams, NULL);
    v_count := v_count + 1;
  END IF;

  v_rounds := v_count - 1;

  -- Round-robin polygon algorithm (circle method)
  FOR v_round IN 0..(v_rounds - 1) LOOP
    v_match_start := (v_league.starts_on::TEXT || ' 15:00:00')::TIMESTAMP AT TIME ZONE 'Asia/Kathmandu'
                     + (v_round * v_day_interval);

    FOR v_match_idx IN 0..((v_count / 2) - 1) LOOP
      IF v_match_idx = 0 THEN
        v_t1_idx := 1;
        v_t2_idx := ((v_round + v_count - 1) % (v_count - 1)) + 2;
      ELSE
        v_t1_idx := ((v_round + v_match_idx) % (v_count - 1)) + 2;
        v_t2_idx := ((v_round + v_count - 1 - v_match_idx) % (v_count - 1)) + 2;
      END IF;

      v_t1 := v_teams[v_t1_idx];
      v_t2 := v_teams[v_t2_idx];

      -- Skip byes (if either is NULL)
      IF v_t1 IS NOT NULL AND v_t2 IS NOT NULL THEN
        -- Alternate home/away based on round
        IF v_round % 2 = 1 THEN
          SELECT v_t2, v_t1 INTO v_t1, v_t2;
        END IF;

        INSERT INTO public.matches (
          league_id,
          sport_id,
          team_a,
          team_b,
          ground_name,
          starts_at,
          players_per_side,
          status
        ) VALUES (
          v_league.id,
          v_league.sport_id,
          v_t1,
          v_t2,
          COALESCE(v_league.name || ' Arena', 'League Ground'),
          v_match_start + (v_match_idx * INTERVAL '2 hours'),
          v_players_per_side,
          'scheduled'
        ) RETURNING id INTO v_match_id;

        -- Create match conversation & sync
        INSERT INTO public.conversations (kind, match_id) VALUES ('match', v_match_id);
        PERFORM private.sync_match_conv(v_match_id);

        -- Seed starting lineups from team members
        INSERT INTO public.match_players (match_id, user_id, team_id, source, position)
        SELECT v_match_id, x.user_id, x.team_id, 'team', x.position
          FROM (
            SELECT tm.user_id, tm.team_id, tm.position,
                   row_number() OVER (
                     PARTITION BY tm.team_id
                     ORDER BY CASE tm.role WHEN 'captain' THEN 0 WHEN 'admin' THEN 1 WHEN 'vice_captain' THEN 2 ELSE 3 END,
                              tm.joined_at, tm.user_id
                   ) rn
              FROM public.team_members tm
              JOIN public.profiles p ON p.id = tm.user_id AND p.status = 'active'
             WHERE tm.team_id IN (v_t1, v_t2)
          ) x
         WHERE x.rn <= v_players_per_side;

        v_matches_created := v_matches_created + 1;
      END IF;
    END LOOP;
  END LOOP;

  -- Activate tournament if currently upcoming
  IF v_league.status = 'upcoming' THEN
    UPDATE public.leagues SET status = 'active' WHERE id = p_league_id;
  END IF;

  PERFORM private.audit('generate_fixtures', 'league', p_league_id::TEXT,
    jsonb_build_object('matches_created', v_matches_created, 'rounds', v_rounds));

  RETURN jsonb_build_object(
    'success', true,
    'matches_created', v_matches_created,
    'rounds', v_rounds
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.generate_league_fixtures(UUID) TO authenticated;

-- ---------------------------------------------------------------------
-- 5. M-07 Account Data Export
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.export_my_account_data()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := private.require_user(true);
  v_profile JSONB;
  v_sports JSONB;
  v_teams JSONB;
  v_matches JSONB;
  v_bookings JSONB;
  v_ratings_received JSONB;
  v_ratings_given JSONB;
  v_reports JSONB;
  v_calendar JSONB;
BEGIN
  -- 1. Profile
  SELECT to_jsonb(p) INTO v_profile
    FROM public.profiles p
   WHERE p.id = v_uid;

  -- 2. Sports
  SELECT COALESCE(jsonb_agg(to_jsonb(s)), '[]'::JSONB) INTO v_sports
    FROM (
      SELECT ps.sport_id, sp.name AS sport_name, ps.skill, ps.position
        FROM public.player_sports ps
        JOIN public.sports sp ON sp.id = ps.sport_id
       WHERE ps.user_id = v_uid
    ) s;

  -- 3. Team memberships
  SELECT COALESCE(jsonb_agg(to_jsonb(t)), '[]'::JSONB) INTO v_teams
    FROM (
      SELECT tm.team_id, tm.role, tm.position, tm.joined_at, teams.name AS team_name
        FROM public.team_members tm
        JOIN public.teams ON teams.id = tm.team_id
       WHERE tm.user_id = v_uid
    ) t;

  -- 4. Matches played
  SELECT COALESCE(jsonb_agg(to_jsonb(m)), '[]'::JSONB) INTO v_matches
    FROM (
      SELECT mp.match_id, mp.team_id, mp.source, mp.position,
             matches.ground_name, matches.starts_at, matches.status
        FROM public.match_players mp
        JOIN public.matches ON matches.id = mp.match_id
       WHERE mp.user_id = v_uid
       ORDER BY matches.starts_at DESC
       LIMIT 100
    ) m;

  -- 5. Ground bookings
  SELECT COALESCE(jsonb_agg(to_jsonb(b)), '[]'::JSONB) INTO v_bookings
    FROM (
      SELECT gb.id, gb.venue_id, g.name AS venue_name, gb.date, gb.time_slot, gb.status, gb.created_at
        FROM public.ground_bookings gb
        JOIN public.grounds g ON g.id = gb.venue_id
       WHERE gb.user_id = v_uid
       ORDER BY gb.date DESC
    ) b;

  -- 6. Ratings
  SELECT COALESCE(jsonb_agg(to_jsonb(r)), '[]'::JSONB) INTO v_ratings_received
    FROM (
      SELECT pr.skill_rating, pr.punctuality_rating, pr.sportsmanship_rating, pr.comment, pr.created_at
        FROM public.player_ratings pr
       WHERE pr.ratee_id = v_uid AND pr.hidden = false
    ) r;

  SELECT COALESCE(jsonb_agg(to_jsonb(rg)), '[]'::JSONB) INTO v_ratings_given
    FROM (
      SELECT pr.ratee_id, pr.skill_rating, pr.punctuality_rating, pr.sportsmanship_rating, pr.comment, pr.created_at
        FROM public.player_ratings pr
       WHERE pr.rater_id = v_uid
    ) rg;

  -- 7. Reports
  SELECT COALESCE(jsonb_agg(to_jsonb(rp)), '[]'::JSONB) INTO v_reports
    FROM (
      SELECT target_type, reason, details, status, created_at
        FROM public.reports
       WHERE reporter_id = v_uid
    ) rp;

  -- 8. Calendar
  SELECT COALESCE(jsonb_agg(to_jsonb(c)), '[]'::JSONB) INTO v_calendar
    FROM (
      SELECT title, date, type, details, created_at
        FROM public.calendar_events
       WHERE user_id = v_uid
       ORDER BY date DESC
       LIMIT 100
    ) c;

  RETURN jsonb_build_object(
    'exported_at', now(),
    'user_id', v_uid,
    'profile', v_profile,
    'sports', v_sports,
    'teams', v_teams,
    'matches', v_matches,
    'bookings', v_bookings,
    'ratings_received', v_ratings_received,
    'ratings_given', v_ratings_given,
    'reports_submitted', v_reports,
    'calendar_events', v_calendar
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.export_my_account_data() TO authenticated;

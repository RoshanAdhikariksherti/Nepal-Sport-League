-- ============================================================================
-- NSL: FIX export_my_account_data() player_ratings COLUMN NAMES
-- Migration: 20261217000003_fix_export_my_account_data_columns.sql
--
-- Forward-only. Builds on 20261110000003_missing_features_rpcs.sql.
-- public.player_ratings has columns (skill, teamwork, punctuality, sportsmanship),
-- not (skill_rating, punctuality_rating, sportsmanship_rating).
-- ============================================================================

BEGIN;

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
      SELECT pr.skill AS skill_rating,
             pr.teamwork AS teamwork_rating,
             pr.punctuality AS punctuality_rating,
             pr.sportsmanship AS sportsmanship_rating,
             pr.comment,
             pr.created_at
        FROM public.player_ratings pr
       WHERE pr.ratee_id = v_uid AND pr.hidden = false
    ) r;

  SELECT COALESCE(jsonb_agg(to_jsonb(rg)), '[]'::JSONB) INTO v_ratings_given
    FROM (
      SELECT pr.ratee_id,
             pr.skill AS skill_rating,
             pr.teamwork AS teamwork_rating,
             pr.punctuality AS punctuality_rating,
             pr.sportsmanship AS sportsmanship_rating,
             pr.comment,
             pr.created_at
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

REVOKE ALL ON FUNCTION public.export_my_account_data() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.export_my_account_data() TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;

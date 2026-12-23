-- ============================================================================
-- NSL: Fix evaluate_my_badges() 22P02 malformed array literal error.
-- Migration: 20261223000002_fix_evaluate_my_badges_array_append.sql
--
-- Bug:
--   In 20261218000007_dynamic_core_badges.sql, appending newly awarded badge
--   keys used `v_new := v_new || 'captain'`. With `SET search_path = ''`,
--   PostgreSQL resolves `||` as `text[] || text[]` and tries to parse the
--   literal string `'captain'` as an array literal, raising:
--     22P02: malformed array literal: "captain"
--
-- Fix:
--   Use explicit `array_append(v_new, '<key>'::TEXT)` for all 12 badges.
--   (pg_catalog.array_append works regardless of search_path = ''.)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.evaluate_my_badges()
RETURNS JSONB
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := private.require_user();

  v_credited INTEGER := 0;
  v_team_invitees INTEGER := 0;
  v_has_verified_team BOOLEAN := false;

  -- Core-badge inputs (real data).
  v_matches INTEGER := 0;
  v_wins INTEGER := 0;
  v_rating NUMERIC := 0;
  v_rcount INTEGER := 0;
  v_rel NUMERIC := 0;
  v_is_leader BOOLEAN := false;
  v_teams INTEGER := 0;

  v_new TEXT[] := '{}';
  v_unlocked TEXT[] := '{}';
  v_now_featured BOOLEAN := false;
BEGIN
  -- ---- Referral inputs (unchanged) ----------------------------------------
  SELECT count(*)::INTEGER INTO v_credited
  FROM public.referral_attributions
  WHERE inviter_id = v_uid AND status = 'credited';

  SELECT COALESCE(MAX(cnt), 0)::INTEGER INTO v_team_invitees
  FROM (
    SELECT count(*) AS cnt
    FROM public.referral_attributions ra
    JOIN public.team_members tm
      ON tm.user_id = ra.invitee_id
    WHERE ra.inviter_id = v_uid
      AND ra.status = 'credited'
    GROUP BY tm.team_id
  ) t;

  SELECT EXISTS (
    SELECT 1
    FROM public.team_members me
    JOIN public.team_members others
      ON others.team_id = me.team_id
    WHERE me.user_id = v_uid
      AND me.role = 'captain'
    GROUP BY me.team_id
    HAVING count(DISTINCT others.user_id) >= 5
       AND EXISTS (
         SELECT 1
         FROM public.matches m
         WHERE m.team_a = me.team_id
            OR m.team_b = me.team_id
       )
  ) INTO v_has_verified_team;

  -- ---- Core inputs --------------------------------------------------------
  SELECT
    COALESCE(ps.matches_played, 0),
    COALESCE(ps.wins, 0),
    COALESCE(ps.rating_avg, 0),
    COALESCE(ps.r_count, 0),
    COALESCE(ps.reliability_pct, 0)
  INTO v_matches, v_wins, v_rating, v_rcount, v_rel
  FROM public.profiles p
  LEFT JOIN public.player_stats ps ON ps.user_id = p.id
  WHERE p.id = v_uid;

  SELECT count(*)::INTEGER INTO v_teams
  FROM public.team_members
  WHERE user_id = v_uid;

  SELECT EXISTS (
    SELECT 1
    FROM public.team_members
    WHERE user_id = v_uid
      AND role IN ('captain', 'admin', 'vice_captain')
  ) INTO v_is_leader;

  -- ---- Award referral badges (unchanged) ----------------------------------
  IF v_credited >= 3 THEN
    IF private.award_badge(v_uid, 'referrals_3') THEN
      v_new := pg_catalog.array_append(v_new, 'referrals_3'::TEXT);
    END IF;
  END IF;

  IF v_credited >= 5 THEN
    IF private.award_badge(v_uid, 'referrals_5') THEN
      v_new := pg_catalog.array_append(v_new, 'referrals_5'::TEXT);
    END IF;
  END IF;

  IF v_team_invitees >= 3 THEN
    IF private.award_badge(v_uid, 'team_referral') THEN
      v_new := pg_catalog.array_append(v_new, 'team_referral'::TEXT);
    END IF;
  END IF;

  IF v_has_verified_team THEN
    IF private.award_badge(v_uid, 'verified_team') THEN
      v_new := pg_catalog.array_append(v_new, 'verified_team'::TEXT);
    END IF;
  END IF;

  -- ---- Award core badges (server-driven) ----------------------------------
  IF v_matches >= 1 THEN
    IF private.award_badge(v_uid, 'debut') THEN
      v_new := pg_catalog.array_append(v_new, 'debut'::TEXT);
    END IF;
  END IF;

  IF v_wins >= 1 THEN
    IF private.award_badge(v_uid, 'winner') THEN
      v_new := pg_catalog.array_append(v_new, 'winner'::TEXT);
    END IF;
  END IF;

  IF v_wins >= 5 THEN
    IF private.award_badge(v_uid, 'streak') THEN
      v_new := pg_catalog.array_append(v_new, 'streak'::TEXT);
    END IF;
  END IF;

  IF v_rating >= 4 AND v_rcount > 0 THEN
    IF private.award_badge(v_uid, 'favorite') THEN
      v_new := pg_catalog.array_append(v_new, 'favorite'::TEXT);
    END IF;
  END IF;

  IF v_rel >= 90 THEN
    IF private.award_badge(v_uid, 'reliable') THEN
      v_new := pg_catalog.array_append(v_new, 'reliable'::TEXT);
    END IF;
  END IF;

  IF v_is_leader THEN
    IF private.award_badge(v_uid, 'captain') THEN
      v_new := pg_catalog.array_append(v_new, 'captain'::TEXT);
    END IF;
  END IF;

  IF v_teams >= 1 THEN
    IF private.award_badge(v_uid, 'squad') THEN
      v_new := pg_catalog.array_append(v_new, 'squad'::TEXT);
    END IF;
  END IF;

  IF v_rating >= 4.5 AND v_rcount >= 5 THEN
    IF private.award_badge(v_uid, 'mvp') THEN
      v_new := pg_catalog.array_append(v_new, 'mvp'::TEXT);
    END IF;
  END IF;

  v_now_featured := v_credited >= 5;

  INSERT INTO public.featured_profile_eligibility (user_id, eligible, enabled, updated_at)
  VALUES (v_uid, v_now_featured, v_now_featured, now())
  ON CONFLICT (user_id) DO UPDATE SET
    eligible = EXCLUDED.eligible,
    updated_at = now();

  SELECT COALESCE(array_agg(ub.badge_key), '{}') INTO v_unlocked
  FROM public.user_badges ub
  WHERE ub.user_id = v_uid;

  RETURN jsonb_build_object(
    'new_badges', to_jsonb(v_new),
    'unlocked_badges', to_jsonb(v_unlocked),
    'credited_referrals', v_credited,
    'featured_profile_eligible', v_now_featured
  );
END;
$$;

REVOKE ALL ON FUNCTION public.evaluate_my_badges()
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.evaluate_my_badges()
TO authenticated;

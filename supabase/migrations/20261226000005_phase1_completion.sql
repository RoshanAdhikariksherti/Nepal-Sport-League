-- ============================================================================
-- NSL Phase 1 Remediation Completion (Forward-Only Migration)
-- Migration: 20261226000005_phase1_completion.sql
--
-- Covers:
--   1. welcome-email atomic idempotency & rate-limit RPCs (service_role only)
--   2. sign-cloudinary-upload rate-limit RPC (30/hour authenticated)
--   3. private.try_credit_referral() calls private.evaluate_badges_for_user()
--      directly (works without auth.uid(); preserves 50 points = NPR 50)
--   4. Privacy & block checks in follow_team, get_team_follow_stats,
--      vote_favorite, get_favorite_vote_summary, list_favorite_rankings,
--      and search_players
--   5. 11-sport support in create_challenge, update_challenge, and
--      private.advance_knockout_round() (dynamic sport min/max/default sizes)
--   6. Knockout bracket race-condition & bye hardening (bracket_round,
--      bracket_slot, unique partial index, FOR UPDATE on public.leagues)
--   7. grounds closing_time <= 23:59:00 check (prevents midnight wrap-around)
--   8. Extended private.anonymize_user() cleanup & teams.created_by transfer
--   9. Dedicated SECURITY DEFINER guest browsing RPCs for Community content:
--      list_public_team_posts, list_public_team_post_comments,
--      list_public_team_recruitments
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Welcome email atomic claim & release (service_role only, max 3/hour)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS private.welcome_email_attempts (
  user_id uuid NOT NULL,
  attempted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_welcome_email_attempts_user_time
  ON private.welcome_email_attempts (user_id, attempted_at DESC);
REVOKE ALL ON TABLE private.welcome_email_attempts FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.claim_welcome_email(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_sent_at timestamptz;
  v_updated uuid;
  v_recent_attempts integer;
BEGIN
  IF p_user_id IS NULL THEN
    PERFORM private.fail('validation', 400);
  END IF;

  SELECT welcome_email_sent_at INTO v_sent_at
    FROM public.profiles
   WHERE id = p_user_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 'already_sent');
  END IF;

  IF v_sent_at IS NOT NULL THEN
    RETURN jsonb_build_object('status', 'already_sent');
  END IF;

  -- Per-user retry cap (3 attempts/hour) prevents spam loops during provider outages.
  DELETE FROM private.welcome_email_attempts
   WHERE user_id = p_user_id
     AND attempted_at < now() - interval '24 hours';

  SELECT count(*)::integer INTO v_recent_attempts
    FROM private.welcome_email_attempts
   WHERE user_id = p_user_id
     AND attempted_at >= now() - interval '1 hour';

  IF v_recent_attempts >= 3 THEN
    RETURN jsonb_build_object('status', 'rate_limited');
  END IF;

  INSERT INTO private.welcome_email_attempts (user_id) VALUES (p_user_id);

  UPDATE public.profiles
     SET welcome_email_sent_at = now()
   WHERE id = p_user_id
     AND welcome_email_sent_at IS NULL
  RETURNING id INTO v_updated;

  IF v_updated IS NULL THEN
    RETURN jsonb_build_object('status', 'already_sent');
  END IF;

  RETURN jsonb_build_object('status', 'claimed');
END;
$$;
REVOKE ALL ON FUNCTION public.claim_welcome_email(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_welcome_email(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.release_welcome_email_claim(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_user_id IS NULL THEN RETURN; END IF;
  UPDATE public.profiles
     SET welcome_email_sent_at = NULL
   WHERE id = p_user_id;
END;
$$;
REVOKE ALL ON FUNCTION public.release_welcome_email_claim(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.release_welcome_email_claim(uuid) TO service_role;

-- ----------------------------------------------------------------------------
-- 2. Cloudinary upload signing rate limit (30 / hour per user)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_cloudinary_upload_quota()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.require_user();
  PERFORM private.rate_limit('cloudinary_sign', 30, interval '1 hour');
END;
$$;
REVOKE ALL ON FUNCTION public.claim_cloudinary_upload_quota() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_cloudinary_upload_quota() TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. private.try_credit_referral() using private.evaluate_badges_for_user()
--    Preserves referral reward configuration: 50 points = NPR 50.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.try_credit_referral(p_invitee uuid)
RETURNS text
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  c_inviter_reward CONSTANT NUMERIC := 50.00;
  c_invitee_reward CONSTANT NUMERIC := 50.00;
  c_inviter_cap CONSTANT INTEGER := 50;

  v_att public.referral_attributions%ROWTYPE;
  v_phone_raw text;
  v_phone_confirmed timestamptz;
  v_phone text;
  v_inv_phone text;
  v_void text;
  v_inviter_credited integer;
  v_inviter_inserted integer := 0;
  v_invitee_inserted integer := 0;
BEGIN
  SELECT * INTO v_att
  FROM public.referral_attributions
  WHERE invitee_id = p_invitee
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  IF v_att.status <> 'pending' THEN
    RETURN v_att.status;
  END IF;

  -- Gate 1: verified account (phone OTP).
  SELECT u.phone, u.phone_confirmed_at
  INTO v_phone_raw, v_phone_confirmed
  FROM auth.users u
  WHERE u.id = p_invitee;

  IF v_phone_confirmed IS NULL OR v_phone_raw IS NULL THEN
    RETURN 'pending';
  END IF;

  v_phone := private.norm_phone(v_phone_raw);
  IF v_phone IS NULL THEN
    RETURN 'pending';
  END IF;

  -- Void: targeted invitation was for a different phone (final).
  IF v_att.invitation_id IS NOT NULL THEN
    SELECT private.norm_phone(ic.recipient_phone)
    INTO v_inv_phone
    FROM public.invitation_codes ic
    WHERE ic.id = v_att.invitation_id;

    IF v_inv_phone IS NOT NULL AND v_inv_phone <> v_phone THEN
      UPDATE public.invitation_codes
      SET used = false, used_at = NULL, used_by = NULL
      WHERE id = v_att.invitation_id AND used_by = p_invitee;

      UPDATE public.referral_attributions
      SET status = 'void', void_reason = 'recipient_phone_mismatch'
      WHERE invitee_id = p_invitee;

      RETURN 'void';
    END IF;
  END IF;

  -- Gate 2: completed onboarding.
  IF NOT EXISTS (
    SELECT 1 FROM public.user_onboarding_status uos WHERE uos.user_id = p_invitee
  ) THEN
    RETURN 'pending';
  END IF;

  -- Gate 3: both accounts active (and inviter still exists).
  IF v_att.inviter_id IS NULL
     OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = p_invitee AND p.status = 'active')
     OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = v_att.inviter_id AND p.status = 'active') THEN
    RETURN 'pending';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('referral_phone:' || v_phone, 0)
  );
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('referral_credit:' || v_att.inviter_id::text, 0)
  );

  IF EXISTS (
    SELECT 1
    FROM public.referral_rewards rr
    LEFT JOIN auth.users au ON au.id = rr.referred_user_id
    WHERE rr.beneficiary_role = 'inviter'
      AND rr.referred_user_id IS DISTINCT FROM p_invitee
      AND (
        private.norm_phone(au.phone) = v_phone
        OR rr.metadata ->> 'referred_phone_norm' = v_phone
      )
  ) THEN
    v_void := 'duplicate_phone';
  END IF;

  IF v_void IS NULL THEN
    SELECT count(*)::integer INTO v_inviter_credited
    FROM public.referral_rewards rr
    WHERE rr.beneficiary_role = 'inviter'
      AND rr.beneficiary_id = v_att.inviter_id
      AND rr.status = 'credited';

    IF v_inviter_credited >= c_inviter_cap THEN
      v_void := 'inviter_cap_reached';
    END IF;
  END IF;

  IF v_void IS NOT NULL THEN
    UPDATE public.referral_attributions
    SET status = 'void', void_reason = v_void
    WHERE invitee_id = p_invitee;
    RETURN 'void';
  END IF;

  INSERT INTO public.referral_rewards (
    inviter_id, referred_user_id, beneficiary_id, beneficiary_role,
    invitation_id, referral_code, amount_npr, amount_points, status, metadata
  )
  VALUES (
    v_att.inviter_id, p_invitee, v_att.inviter_id, 'inviter',
    v_att.invitation_id, v_att.referral_code, c_inviter_reward, c_inviter_reward, 'credited',
    jsonb_build_object('rule', 'referral_v3_points', 'referred_phone_norm', v_phone, 'credited_at', now())
  )
  ON CONFLICT (referred_user_id, beneficiary_role) DO NOTHING;

  GET DIAGNOSTICS v_inviter_inserted = ROW_COUNT;

  IF v_inviter_inserted > 0 THEN
    INSERT INTO public.user_reward_balances (
      user_id, balance_npr, total_earned_npr, total_referrals,
      balance_points, total_earned_points, updated_at
    )
    VALUES (
      v_att.inviter_id, c_inviter_reward, c_inviter_reward, 1,
      c_inviter_reward, c_inviter_reward, now()
    )
    ON CONFLICT (user_id) DO UPDATE SET
      balance_npr = public.user_reward_balances.balance_npr + EXCLUDED.balance_npr,
      total_earned_npr = public.user_reward_balances.total_earned_npr + EXCLUDED.total_earned_npr,
      total_referrals = public.user_reward_balances.total_referrals + EXCLUDED.total_referrals,
      balance_points = public.user_reward_balances.balance_points + EXCLUDED.balance_points,
      total_earned_points = public.user_reward_balances.total_earned_points + EXCLUDED.total_earned_points,
      updated_at = now();

    INSERT INTO public.notifications (user_id, kind, title, body, data)
    VALUES (
      v_att.inviter_id, 'referral_reward', '50 points earned!',
      'Your invited friend finished setup and verified their phone. 50 points (Rs 50) were added to your balance.',
      jsonb_build_object('amount_points', c_inviter_reward, 'amount_npr', c_inviter_reward, 'referral_code', v_att.referral_code)
    );
  END IF;

  INSERT INTO public.referral_rewards (
    inviter_id, referred_user_id, beneficiary_id, beneficiary_role,
    invitation_id, referral_code, amount_npr, amount_points, status, metadata
  )
  VALUES (
    v_att.inviter_id, p_invitee, p_invitee, 'invitee',
    v_att.invitation_id, v_att.referral_code, c_invitee_reward, c_invitee_reward, 'credited',
    jsonb_build_object('rule', 'referral_v3_points', 'referred_phone_norm', v_phone, 'credited_at', now())
  )
  ON CONFLICT (referred_user_id, beneficiary_role) DO NOTHING;

  GET DIAGNOSTICS v_invitee_inserted = ROW_COUNT;

  IF v_invitee_inserted > 0 THEN
    INSERT INTO public.user_reward_balances (
      user_id, balance_npr, total_earned_npr, total_referrals,
      balance_points, total_earned_points, updated_at
    )
    VALUES (
      p_invitee, c_invitee_reward, c_invitee_reward, 0,
      c_invitee_reward, c_invitee_reward, now()
    )
    ON CONFLICT (user_id) DO UPDATE SET
      balance_npr = public.user_reward_balances.balance_npr + EXCLUDED.balance_npr,
      total_earned_npr = public.user_reward_balances.total_earned_npr + EXCLUDED.total_earned_npr,
      balance_points = public.user_reward_balances.balance_points + EXCLUDED.balance_points,
      total_earned_points = public.user_reward_balances.total_earned_points + EXCLUDED.total_earned_points,
      updated_at = now();

    INSERT INTO public.notifications (user_id, kind, title, body, data)
    VALUES (
      p_invitee, 'referral_welcome_reward', 'Welcome bonus: 50 points!',
      'You joined with a referral code and verified your phone. 50 points (Rs 50) were added to your balance.',
      jsonb_build_object('amount_points', c_invitee_reward, 'amount_npr', c_invitee_reward, 'referral_code', v_att.referral_code)
    );
  END IF;

  UPDATE public.referral_attributions
  SET status = 'credited', credited_at = now(), void_reason = NULL
  WHERE invitee_id = p_invitee;

  -- Milestone badges evaluated directly for both invitee and inviter (works without auth.uid())
  BEGIN
    PERFORM private.evaluate_badges_for_user(p_invitee);
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  BEGIN
    IF v_att.inviter_id <> p_invitee THEN
      PERFORM private.evaluate_badges_for_user(v_att.inviter_id);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  RETURN 'credited';
END;
$$;
REVOKE ALL ON FUNCTION private.try_credit_referral(uuid) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. Privacy & block checks in follow/favorites/search_players
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.follow_team(p_team_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user(true);
  v_team_name text;
  v_follower_name text;
BEGIN
  IF p_team_id IS NULL THEN PERFORM private.fail('validation', 400); END IF;
  PERFORM private.rate_limit('follow_team', 60, interval '1 day');

  SELECT name INTO v_team_name
    FROM public.teams
   WHERE id = p_team_id
     AND deleted_at IS NULL
     AND status = 'active'
     AND (is_public OR private.can_view_team(p_team_id));
  IF NOT FOUND THEN PERFORM private.fail('not_found', 404); END IF;

  INSERT INTO public.team_follows (follower_id, team_id)
  VALUES (v_uid, p_team_id)
  ON CONFLICT DO NOTHING;

  IF FOUND THEN
    SELECT display_name INTO v_follower_name FROM public.profiles WHERE id = v_uid;
    PERFORM private.notify_team_admins(
      p_team_id, 'team_new_follower', 'New team follower',
      COALESCE(v_follower_name, 'A player') || ' started following ' || COALESCE(v_team_name, 'your team') || '.',
      jsonb_build_object('team_id', p_team_id, 'follower_id', v_uid)
    );
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.follow_team(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.follow_team(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_team_follow_stats(p_team_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_followers int;
  v_is_following boolean := false;
BEGIN
  IF p_team_id IS NULL THEN PERFORM private.fail('validation', 400); END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.teams
     WHERE id = p_team_id
       AND deleted_at IS NULL
       AND status = 'active'
       AND (is_public OR (v_uid IS NOT NULL AND private.can_view_team(p_team_id)))
  ) THEN
    PERFORM private.fail('not_found', 404);
  END IF;

  SELECT count(*)::int INTO v_followers FROM public.team_follows WHERE team_id = p_team_id;
  IF v_uid IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.team_follows WHERE follower_id = v_uid AND team_id = p_team_id
    ) INTO v_is_following;
  END IF;
  RETURN jsonb_build_object('followers_count', v_followers, 'is_following', v_is_following);
END;
$$;
REVOKE ALL ON FUNCTION public.get_team_follow_stats(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_team_follow_stats(uuid) TO authenticated, anon;

CREATE OR REPLACE FUNCTION public.vote_favorite(
  p_target_type text, p_target_id uuid, p_score integer, p_note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user(true);
BEGIN
  IF p_target_type IS NULL OR p_target_type NOT IN ('player', 'team') OR p_target_id IS NULL OR p_score IS NULL OR p_score < 1 OR p_score > 5 THEN
    PERFORM private.fail('validation', 400);
  END IF;
  PERFORM private.rate_limit('vote_favorite', 80, interval '1 day');

  IF p_target_type = 'player' THEN
    IF p_target_id = v_uid THEN PERFORM private.fail('validation', 400); END IF;
    IF private.is_blocked_between(v_uid, p_target_id) THEN PERFORM private.fail('not_found', 404); END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.profiles
       WHERE id = p_target_id AND status = 'active' AND is_public AND discoverable
    ) THEN
      PERFORM private.fail('not_found', 404);
    END IF;
  ELSE
    IF NOT EXISTS (
      SELECT 1 FROM public.teams
       WHERE id = p_target_id AND deleted_at IS NULL AND status = 'active'
         AND (is_public OR private.can_view_team(p_target_id))
    ) THEN
      PERFORM private.fail('not_found', 404);
    END IF;
  END IF;

  INSERT INTO public.favorite_votes (voter_id, target_type, target_id, score, note)
  VALUES (v_uid, p_target_type, p_target_id, p_score::smallint, NULLIF(btrim(p_note), ''))
  ON CONFLICT (voter_id, target_type, target_id)
  DO UPDATE SET score = EXCLUDED.score, note = EXCLUDED.note, updated_at = now();

  RETURN public.get_favorite_vote_summary(p_target_type, p_target_id);
END;
$$;
REVOKE ALL ON FUNCTION public.vote_favorite(text, uuid, integer, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.vote_favorite(text, uuid, integer, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_favorite_vote_summary(p_target_type text, p_target_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_avg numeric;
  v_count int;
  v_my_score int;
BEGIN
  IF p_target_type IS NULL OR p_target_type NOT IN ('player', 'team') OR p_target_id IS NULL THEN
    PERFORM private.fail('validation', 400);
  END IF;

  IF p_target_type = 'player' THEN
    IF v_uid IS NOT NULL AND private.is_blocked_between(v_uid, p_target_id) THEN
      PERFORM private.fail('not_found', 404);
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.profiles
       WHERE id = p_target_id AND status = 'active'
         AND ((is_public AND discoverable) OR (v_uid IS NOT NULL AND p_target_id = v_uid))
    ) THEN
      PERFORM private.fail('not_found', 404);
    END IF;
  ELSE
    IF NOT EXISTS (
      SELECT 1 FROM public.teams
       WHERE id = p_target_id AND deleted_at IS NULL AND status = 'active'
         AND (is_public OR (v_uid IS NOT NULL AND private.can_view_team(p_target_id)))
    ) THEN
      PERFORM private.fail('not_found', 404);
    END IF;
  END IF;

  SELECT round(avg(score)::numeric, 2), count(*)::int
    INTO v_avg, v_count
    FROM public.favorite_votes
   WHERE target_type = p_target_type AND target_id = p_target_id;

  IF v_uid IS NOT NULL THEN
    SELECT score::int INTO v_my_score
      FROM public.favorite_votes
     WHERE voter_id = v_uid AND target_type = p_target_type AND target_id = p_target_id;
  END IF;

  RETURN jsonb_build_object('avg_score', v_avg, 'vote_count', COALESCE(v_count, 0), 'my_score', v_my_score);
END;
$$;
REVOKE ALL ON FUNCTION public.get_favorite_vote_summary(text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_favorite_vote_summary(text, uuid) TO authenticated, anon;

CREATE OR REPLACE FUNCTION public.list_favorite_rankings(
  p_target_type text, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0
)
RETURNS TABLE (
  rank bigint, target_id uuid, display_name text, image_path text, avg_score numeric, vote_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_limit int := LEAST(GREATEST(COALESCE(p_limit, 50), 1), 100);
  v_offset int := GREATEST(COALESCE(p_offset, 0), 0);
BEGIN
  IF p_target_type IS NULL OR p_target_type NOT IN ('player', 'team') THEN
    PERFORM private.fail('validation', 400);
  END IF;

  IF p_target_type = 'player' THEN
    RETURN QUERY
    SELECT
      row_number() OVER (ORDER BY avg(v.score) DESC, count(v.score) DESC, p.display_name ASC) AS rank,
      p.id AS target_id,
      COALESCE(p.display_name, 'Player') AS display_name,
      p.avatar_path AS image_path,
      round(avg(v.score)::numeric, 2) AS avg_score,
      count(v.score) AS vote_count
    FROM public.favorite_votes v
    JOIN public.profiles p
      ON p.id = v.target_id
     AND p.status = 'active'
     AND p.is_public = true
     AND p.discoverable = true
    WHERE v.target_type = 'player'
      AND (v_uid IS NULL OR NOT private.is_blocked_between(v_uid, p.id))
    GROUP BY p.id, p.display_name, p.avatar_path
    ORDER BY avg(v.score) DESC, count(v.score) DESC, p.display_name ASC
    LIMIT v_limit OFFSET v_offset;
  ELSE
    RETURN QUERY
    SELECT
      row_number() OVER (ORDER BY avg(v.score) DESC, count(v.score) DESC, t.name ASC) AS rank,
      t.id AS target_id,
      t.name AS display_name,
      t.logo_path AS image_path,
      round(avg(v.score)::numeric, 2) AS avg_score,
      count(v.score) AS vote_count
    FROM public.favorite_votes v
    JOIN public.teams t
      ON t.id = v.target_id
     AND t.deleted_at IS NULL
     AND t.status = 'active'
     AND t.is_public = true
    WHERE v.target_type = 'team'
    GROUP BY t.id, t.name, t.logo_path
    ORDER BY avg(v.score) DESC, count(v.score) DESC, t.name ASC
    LIMIT v_limit OFFSET v_offset;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.list_favorite_rankings(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_favorite_rankings(text, integer, integer) TO authenticated, anon;

CREATE OR REPLACE FUNCTION public.search_players(
  p_q text DEFAULT NULL, p_sport smallint DEFAULT NULL, p_skill text DEFAULT NULL,
  p_lat numeric DEFAULT NULL, p_lng numeric DEFAULT NULL, p_radius_km numeric DEFAULT NULL,
  p_sort text DEFAULT 'top', p_limit int DEFAULT 20, p_offset int DEFAULT 0,
  p_availability text DEFAULT NULL
)
RETURNS TABLE (
  id uuid, display_name text, avatar_path text, "position" text, skill text,
  matches_played int, rating_avg numeric, r_count int, reliability_pct numeric,
  distance_km numeric, area_label text, is_me boolean, availability_status text,
  is_verified boolean, total_count bigint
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
       AND (auth.uid() IS NULL OR NOT private.is_blocked_between(auth.uid(), p.id))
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

-- ----------------------------------------------------------------------------
-- 5. 11-sport support in create_challenge & update_challenge
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_challenge(
  p_team_id uuid, p_ground_id uuid, p_ground_name text, p_lat numeric, p_lng numeric,
  p_starts_at timestamptz, p_players_per_side smallint, p_skill text, p_notes text,
  p_format text DEFAULT NULL, p_league_id uuid DEFAULT NULL, p_target_team_id uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid  uuid := private.require_user(true);
  v_notes text := private.v_opt_text(p_notes, 200);
  v_format text := private.v_opt_text(p_format, 40);
  t public.teams%rowtype;
  sp public.sports%rowtype;
  g public.grounds%rowtype;
  lg public.leagues%rowtype;
  v_name text; v_lat numeric; v_lng numeric; v_id uuid;
BEGIN
  PERFORM private.rate_limit('create_challenge', 20, interval '1 day');
  SELECT * INTO t FROM public.teams WHERE id = p_team_id AND status = 'active';
  IF NOT FOUND OR NOT private.is_team_admin(p_team_id, v_uid) THEN PERFORM private.fail('forbidden', 403); END IF;
  SELECT * INTO sp FROM public.sports WHERE id = t.sport_id;
  IF p_starts_at IS NULL OR p_starts_at < now() + interval '1 hour' OR p_starts_at > now() + interval '90 days' THEN
    PERFORM private.fail('validation', 400);
  END IF;
  IF p_skill IS NULL OR p_skill NOT IN ('beginner', 'intermediate', 'pro')
     OR p_players_per_side IS NULL
     OR p_players_per_side NOT BETWEEN COALESCE(sp.min_team_size, 1) AND COALESCE(sp.max_team_size, 30) THEN
    PERFORM private.fail('validation', 400);
  END IF;
  IF p_ground_id IS NOT NULL THEN
    SELECT * INTO g FROM public.grounds WHERE id = p_ground_id AND (verified OR created_by = v_uid);
    IF NOT FOUND THEN PERFORM private.fail('validation', 400); END IF;
    v_name := g.name; v_lat := g.lat; v_lng := g.lng;
  ELSE
    v_name := private.v_text(p_ground_name, 2, 80);
    IF p_lat IS NULL OR p_lng IS NULL OR p_lat NOT BETWEEN -90 AND 90 OR p_lng NOT BETWEEN -180 AND 180 THEN
      PERFORM private.fail('validation', 400);
    END IF;
    v_lat := p_lat; v_lng := p_lng;
  END IF;
  IF p_league_id IS NOT NULL THEN
    SELECT * INTO lg FROM public.leagues WHERE id = p_league_id AND status IN ('upcoming', 'active');
    IF NOT FOUND OR lg.sport_id <> t.sport_id
       OR NOT EXISTS (SELECT 1 FROM public.league_teams WHERE league_id = p_league_id AND team_id = p_team_id)
       OR p_starts_at::date < lg.starts_on OR p_starts_at::date > lg.ends_on THEN
      PERFORM private.fail('validation', 400);
    END IF;
  END IF;
  IF p_target_team_id IS NOT NULL THEN
    IF p_target_team_id = p_team_id
       OR NOT EXISTS (SELECT 1 FROM public.teams WHERE id = p_target_team_id AND status = 'active' AND sport_id = t.sport_id) THEN
      PERFORM private.fail('validation', 400);
    END IF;
  END IF;
  IF (SELECT count(*) FROM public.challenges WHERE team_id = p_team_id AND status = 'open') >= 5 THEN
    PERFORM private.fail('limit_reached', 409);
  END IF;
  IF private.has_overlap(p_team_id, p_starts_at) THEN PERFORM private.fail('time_conflict', 409); END IF;
  INSERT INTO public.challenges (team_id, created_by, sport_id, ground_id, ground_name, lat, lng, starts_at,
                                 players_per_side, skill, notes, format, league_id, target_team_id)
  VALUES (p_team_id, v_uid, t.sport_id, p_ground_id, v_name, round(v_lat, 5), round(v_lng, 5), p_starts_at,
          p_players_per_side, p_skill, v_notes, v_format, p_league_id, p_target_team_id)
  RETURNING id INTO v_id;
  IF p_target_team_id IS NOT NULL THEN
    PERFORM private.notify_team_admins(p_target_team_id, 'challenge_received', 'You were challenged',
                                       t.name || ' challenged your team to a match.',
                                       jsonb_build_object('challenge_id', v_id, 'target_team_id', p_target_team_id));
  END IF;
  RETURN v_id;
END;
$$;
GRANT EXECUTE ON FUNCTION public.create_challenge(
  uuid, uuid, text, numeric, numeric, timestamptz, smallint, text, text, text, uuid, uuid
) TO authenticated;

CREATE OR REPLACE FUNCTION public.update_challenge(
  p_challenge_id uuid, p_starts_at timestamptz DEFAULT NULL, p_ground_id uuid DEFAULT NULL,
  p_ground_name text DEFAULT NULL, p_lat numeric DEFAULT NULL, p_lng numeric DEFAULT NULL,
  p_players_per_side smallint DEFAULT NULL, p_skill text DEFAULT NULL, p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user(true);
  c public.challenges%rowtype;
  sp public.sports%rowtype;
  g public.grounds%rowtype;
  lg public.leagues%rowtype;
  v_starts_at timestamptz; v_pps smallint; v_skill text; v_notes text;
  v_ground_id uuid; v_ground_name text; v_lat numeric; v_lng numeric;
BEGIN
  IF p_challenge_id IS NULL THEN PERFORM private.fail('validation', 400); END IF;
  SELECT * INTO c FROM public.challenges WHERE id = p_challenge_id FOR UPDATE;
  IF NOT FOUND THEN PERFORM private.fail('not_found', 404); END IF;
  IF NOT (private.is_platform_admin() OR v_uid = c.created_by OR private.is_team_admin(c.team_id, v_uid)) THEN
    PERFORM private.fail('forbidden', 403);
  END IF;
  IF c.status <> 'open' THEN PERFORM private.fail('invalid_state', 409); END IF;

  SELECT * INTO sp FROM public.sports WHERE id = c.sport_id;
  v_starts_at := COALESCE(p_starts_at, c.starts_at);
  v_pps := COALESCE(p_players_per_side, c.players_per_side);
  v_skill := COALESCE(p_skill, c.skill);
  v_notes := CASE WHEN p_notes IS NULL THEN c.notes ELSE private.v_opt_text(p_notes, 200) END;

  IF v_starts_at < now() + interval '1 hour' OR v_starts_at > now() + interval '90 days' THEN
    PERFORM private.fail('validation', 400);
  END IF;
  IF v_skill NOT IN ('beginner', 'intermediate', 'pro')
     OR v_pps NOT BETWEEN COALESCE(sp.min_team_size, 1) AND COALESCE(sp.max_team_size, 30) THEN
    PERFORM private.fail('validation', 400);
  END IF;

  IF p_ground_id IS NOT NULL THEN
    SELECT * INTO g FROM public.grounds WHERE id = p_ground_id AND (verified OR created_by = v_uid);
    IF NOT FOUND THEN PERFORM private.fail('validation', 400); END IF;
    v_ground_id := g.id; v_ground_name := g.name; v_lat := round(g.lat, 5); v_lng := round(g.lng, 5);
  ELSIF p_ground_name IS NOT NULL THEN
    v_ground_id := NULL;
    v_ground_name := private.v_text(p_ground_name, 2, 80);
    IF p_lat IS NULL OR p_lng IS NULL OR p_lat NOT BETWEEN -90 AND 90 OR p_lng NOT BETWEEN -180 AND 180 THEN
      PERFORM private.fail('validation', 400);
    END IF;
    v_lat := round(p_lat, 5); v_lng := round(p_lng, 5);
  ELSE
    v_ground_id := c.ground_id; v_ground_name := c.ground_name; v_lat := c.lat; v_lng := c.lng;
  END IF;

  IF c.league_id IS NOT NULL THEN
    SELECT * INTO lg FROM public.leagues WHERE id = c.league_id AND status IN ('upcoming', 'active');
    IF NOT FOUND OR v_starts_at::date < lg.starts_on OR v_starts_at::date > lg.ends_on THEN
      PERFORM private.fail('validation', 400);
    END IF;
  END IF;

  IF private.has_overlap(c.team_id, v_starts_at) THEN PERFORM private.fail('time_conflict', 409); END IF;

  UPDATE public.challenges
     SET starts_at = v_starts_at, ground_id = v_ground_id, ground_name = v_ground_name,
         lat = v_lat, lng = v_lng, players_per_side = v_pps, skill = v_skill, notes = v_notes
   WHERE id = c.id;

  PERFORM private.audit('update_challenge', 'challenge', c.id::text,
    jsonb_build_object('starts_at', v_starts_at, 'ground_name', v_ground_name, 'players_per_side', v_pps, 'skill', v_skill));

  RETURN jsonb_build_object(
    'success', true, 'challenge_id', c.id, 'starts_at', v_starts_at,
    'ground_id', v_ground_id, 'ground_name', v_ground_name,
    'lat', v_lat, 'lng', v_lng, 'players_per_side', v_pps, 'skill', v_skill, 'notes', v_notes
  );
END;
$$;
REVOKE ALL ON FUNCTION public.update_challenge(
  uuid, timestamptz, uuid, text, numeric, numeric, smallint, text, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_challenge(
  uuid, timestamptz, uuid, text, numeric, numeric, smallint, text, text
) TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. Knockout bracket race-condition & 11-sport dynamic team size fix
-- ----------------------------------------------------------------------------
ALTER TABLE public.matches
  ADD COLUMN IF NOT EXISTS bracket_round smallint,
  ADD COLUMN IF NOT EXISTS bracket_slot smallint;

CREATE UNIQUE INDEX IF NOT EXISTS idx_matches_league_bracket_slot
  ON public.matches (league_id, bracket_round, bracket_slot)
  WHERE league_id IS NOT NULL AND bracket_round IS NOT NULL AND bracket_slot IS NOT NULL;

CREATE OR REPLACE FUNCTION private.advance_knockout_round(p_match_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_match      public.matches%rowtype;
  v_league     public.leagues%rowtype;
  v_result     public.match_results%rowtype;
  v_winner_id  uuid;
  v_adjacent   public.matches%rowtype;
  v_adj_result public.match_results%rowtype;
  v_adj_winner uuid;
  v_next_start timestamptz;
  v_bracket_pos int;
  v_next_round smallint;
  v_next_slot smallint;
  v_team_size smallint;
  v_ground_name text;
  v_glat numeric;
  v_glng numeric;
  v_new_id uuid;
BEGIN
  SELECT * INTO v_match FROM public.matches WHERE id = p_match_id;
  IF NOT FOUND OR v_match.league_id IS NULL THEN RETURN; END IF;

  -- Lock the league row to serialize concurrent match result confirmations.
  SELECT * INTO v_league FROM public.leagues WHERE id = v_match.league_id FOR UPDATE;
  IF NOT FOUND OR v_league.format NOT IN ('knockout', 'cup') THEN RETURN; END IF;

  SELECT * INTO v_result FROM public.match_results WHERE match_id = p_match_id AND status = 'confirmed';
  IF NOT FOUND THEN RETURN; END IF;

  IF v_result.winner = 'team_a' THEN v_winner_id := v_match.team_a;
  ELSIF v_result.winner = 'team_b' THEN v_winner_id := v_match.team_b;
  ELSE RETURN;
  END IF;

  IF v_match.bracket_round IS NOT NULL AND v_match.bracket_slot IS NOT NULL THEN
    v_bracket_pos := v_match.bracket_slot;
    v_next_round := v_match.bracket_round + 1;
    v_next_slot := (v_bracket_pos / 2)::smallint;

    IF v_bracket_pos % 2 = 0 THEN
      SELECT * INTO v_adjacent FROM public.matches
       WHERE league_id = v_match.league_id AND bracket_round = v_match.bracket_round AND bracket_slot = v_bracket_pos + 1;
    ELSE
      SELECT * INTO v_adjacent FROM public.matches
       WHERE league_id = v_match.league_id AND bracket_round = v_match.bracket_round AND bracket_slot = v_bracket_pos - 1;
    END IF;
  ELSE
    SELECT count(*) INTO v_bracket_pos FROM public.matches
     WHERE league_id = v_match.league_id AND (starts_at, id) < (v_match.starts_at, v_match.id);
    v_next_round := 2;
    v_next_slot := (v_bracket_pos / 2)::smallint;

    IF v_bracket_pos % 2 = 0 THEN
      SELECT * INTO v_adjacent FROM public.matches
       WHERE league_id = v_match.league_id ORDER BY starts_at, id OFFSET v_bracket_pos + 1 LIMIT 1;
    ELSE
      SELECT * INTO v_adjacent FROM public.matches
       WHERE league_id = v_match.league_id ORDER BY starts_at, id OFFSET v_bracket_pos - 1 LIMIT 1;
    END IF;
  END IF;

  IF NOT FOUND THEN RETURN; END IF;

  -- Idempotency guard: skip if next-round slot or team pairing already exists.
  IF EXISTS (
    SELECT 1 FROM public.matches
     WHERE league_id = v_match.league_id
       AND (
         (bracket_round = v_next_round AND bracket_slot = v_next_slot)
         OR (
           (team_a = v_winner_id OR team_b = v_winner_id)
           AND starts_at > greatest(v_match.starts_at, v_adjacent.starts_at)
         )
       )
  ) THEN
    RETURN;
  END IF;

  SELECT * INTO v_adj_result FROM public.match_results WHERE match_id = v_adjacent.id AND status = 'confirmed';
  IF NOT FOUND THEN RETURN; END IF;

  IF v_adj_result.winner = 'team_a' THEN v_adj_winner := v_adjacent.team_a;
  ELSIF v_adj_result.winner = 'team_b' THEN v_adj_winner := v_adjacent.team_b;
  ELSE RETURN;
  END IF;

  SELECT default_team_size INTO v_team_size FROM public.sports WHERE id = v_league.sport_id;
  v_team_size := COALESCE(v_team_size, 7);

  IF v_league.ground_id IS NOT NULL THEN
    SELECT g.name, g.lat, g.lng INTO v_ground_name, v_glat, v_glng
      FROM public.grounds g WHERE g.id = v_league.ground_id;
  END IF;
  v_ground_name := COALESCE(v_ground_name, v_league.name || ' Ground', 'League Ground');

  v_next_start := greatest(v_match.starts_at, v_adjacent.starts_at) + interval '2 days';
  v_next_start := (v_next_start::date::text || ' 15:00:00')::timestamp AT TIME ZONE 'Asia/Kathmandu';

  v_new_id := private.create_league_fixture_match(
    v_league.id, v_league.sport_id, v_winner_id, v_adj_winner,
    v_ground_name, v_glat, v_glng, v_league.format,
    v_next_start, v_team_size
  );

  IF v_new_id IS NOT NULL THEN
    UPDATE public.matches
       SET bracket_round = v_next_round,
           bracket_slot = v_next_slot
     WHERE id = v_new_id;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION private.advance_knockout_round(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION private.advance_knockout_round(uuid) TO service_role;

-- ----------------------------------------------------------------------------
-- 7. Midnight wrap-around protection on grounds closing_time
-- ----------------------------------------------------------------------------
ALTER TABLE public.grounds DROP CONSTRAINT IF EXISTS grounds_closing_time_no_wrap_check;
ALTER TABLE public.grounds
  ADD CONSTRAINT grounds_closing_time_no_wrap_check
  CHECK (closing_time <= '23:59:00'::time) NOT VALID;

-- ----------------------------------------------------------------------------
-- 8. Extended private.anonymize_user() cleanup & teams.created_by transfer
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.anonymize_user(p_user uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  r record;
  v_succ uuid;
BEGIN
  FOR r IN SELECT team_id, role FROM public.team_members WHERE user_id = p_user LOOP
    DELETE FROM public.team_members WHERE team_id = r.team_id AND user_id = p_user;
    IF r.role IN ('admin', 'captain') THEN
      SELECT user_id INTO v_succ FROM public.team_members
       WHERE team_id = r.team_id AND role NOT IN ('admin', 'captain')
       ORDER BY (role = 'vice_captain') DESC, joined_at ASC
       LIMIT 1;
      IF v_succ IS NULL THEN
        IF NOT EXISTS (SELECT 1 FROM public.team_members
                        WHERE team_id = r.team_id AND role IN ('admin', 'captain')) THEN
          UPDATE public.teams SET status = 'deleted', deleted_at = now() WHERE id = r.team_id;
        END IF;
      ELSE
        UPDATE public.team_members SET role = 'admin' WHERE team_id = r.team_id AND user_id = v_succ;
        UPDATE public.teams SET created_by = v_succ WHERE id = r.team_id AND created_by = p_user;
      END IF;
    END IF;
  END LOOP;

  UPDATE public.team_join_requests SET status = 'cancelled', decided_at = now() WHERE user_id = p_user AND status = 'pending';
  UPDATE public.spot_requests SET status = 'withdrawn' WHERE user_id = p_user AND status = 'pending';
  UPDATE public.player_hire_requests SET status = 'cancelled' WHERE (player_id = p_user OR requester_id = p_user) AND status = 'pending';
  UPDATE public.ground_ownership_claims SET status = 'cancelled' WHERE claimant_id = p_user AND status = 'pending';

  DELETE FROM public.match_players mp USING public.matches m
   WHERE mp.user_id = p_user AND mp.match_id = m.id AND m.status = 'scheduled' AND m.starts_at > now();
  DELETE FROM public.device_tokens WHERE user_id = p_user;
  DELETE FROM public.notifications WHERE user_id = p_user;
  DELETE FROM public.player_sports WHERE user_id = p_user;
  DELETE FROM public.profile_areas WHERE user_id = p_user;
  DELETE FROM private.user_home WHERE user_id = p_user;
  DELETE FROM public.user_settings WHERE user_id = p_user;
  DELETE FROM public.message_typing WHERE user_id = p_user;
  DELETE FROM public.conversation_members WHERE user_id = p_user;
  DELETE FROM public.blocks WHERE blocker_id = p_user OR blocked_id = p_user;
  DELETE FROM public.user_follows WHERE follower_id = p_user OR following_id = p_user;
  DELETE FROM public.team_follows WHERE follower_id = p_user;
  DELETE FROM public.calendar_events WHERE user_id = p_user;
  DELETE FROM public.favorite_votes WHERE voter_id = p_user OR (target_type = 'player' AND target_id = p_user);
  DELETE FROM public.user_verified_phones WHERE user_id = p_user;
  UPDATE public.messages SET deleted_at = coalesce(deleted_at, now()) WHERE sender_id = p_user;

  UPDATE public.profiles
     SET display_name = 'Deleted player',
         avatar_path = null,
         cover_path = null,
         cover_updated_at = null,
         bio = null,
         is_public = false,
         discoverable = false,
         status = 'deleted',
         email_verified = false,
         phone_verified = false
   WHERE id = p_user;
END;
$$;
REVOKE ALL ON FUNCTION private.anonymize_user(uuid) FROM PUBLIC, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 9. Dedicated SECURITY DEFINER guest browsing RPCs for Community content
--    (Zero direct anon table grants required; strict public-only & non-deleted filtering.)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.list_public_team_posts(
  p_limit int DEFAULT 20, p_offset int DEFAULT 0
)
RETURNS TABLE (
  id uuid, team_id uuid, team_name text, team_logo_path text, team_sport_id smallint,
  kind text, body text, image_path text, created_at timestamptz, like_count bigint, comment_count bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    tp.id, tp.team_id, t.name AS team_name, t.logo_path AS team_logo_path, t.sport_id AS team_sport_id,
    tp.kind, tp.body, tp.image_path, tp.created_at,
    (SELECT count(*) FROM public.team_post_likes l WHERE l.post_id = tp.id) AS like_count,
    (SELECT count(*) FROM public.team_post_comments c WHERE c.post_id = tp.id AND c.deleted_at IS NULL) AS comment_count
  FROM public.team_posts tp
  JOIN public.teams t ON t.id = tp.team_id
  WHERE tp.deleted_at IS NULL
    AND t.is_public = true AND t.status = 'active' AND t.deleted_at IS NULL
  ORDER BY tp.created_at DESC
  LIMIT least(greatest(coalesce(p_limit, 20), 1), 50)
  OFFSET least(greatest(coalesce(p_offset, 0), 0), 1000);
$$;
REVOKE ALL ON FUNCTION public.list_public_team_posts(int, int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_public_team_posts(int, int) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.list_public_team_post_comments(
  p_post_id uuid, p_limit int DEFAULT 50, p_offset int DEFAULT 0
)
RETURNS TABLE (
  id uuid, post_id uuid, author_display_name text, author_avatar_path text, body text, created_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    c.id, c.post_id,
    coalesce(p.display_name, 'Player') AS author_display_name,
    p.avatar_path AS author_avatar_path,
    c.body, c.created_at
  FROM public.team_post_comments c
  JOIN public.team_posts tp ON tp.id = c.post_id
  JOIN public.teams t ON t.id = tp.team_id
  LEFT JOIN public.profiles p
    ON p.id = c.author_id
   AND p.status = 'active'
   AND p.is_public = true
  WHERE c.post_id = p_post_id
    AND c.deleted_at IS NULL
    AND tp.deleted_at IS NULL
    AND t.is_public = true AND t.status = 'active' AND t.deleted_at IS NULL
    AND (auth.uid() IS NULL OR NOT private.is_blocked_between(auth.uid(), c.author_id))
  ORDER BY c.created_at ASC
  LIMIT least(greatest(coalesce(p_limit, 50), 1), 100)
  OFFSET least(greatest(coalesce(p_offset, 0), 0), 1000);
$$;
REVOKE ALL ON FUNCTION public.list_public_team_post_comments(uuid, int, int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_public_team_post_comments(uuid, int, int) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.list_public_team_recruitments(
  p_sport_id smallint DEFAULT NULL, p_limit int DEFAULT 20, p_offset int DEFAULT 0
)
RETURNS TABLE (
  id uuid, team_id uuid, team_name text, team_logo_path text, team_sport_id smallint,
  title text, positions text[], min_skill text, area text, description text, created_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    r.id, r.team_id, t.name AS team_name, t.logo_path AS team_logo_path, t.sport_id AS team_sport_id,
    r.title, r.positions, r.min_skill, coalesce(r.area, t.home_area) AS area, r.description, r.created_at
  FROM public.team_recruitments r
  JOIN public.teams t ON t.id = r.team_id
  WHERE r.status = 'open'
    AND t.is_public = true AND t.status = 'active' AND t.deleted_at IS NULL
    AND (p_sport_id IS NULL OR t.sport_id = p_sport_id)
  ORDER BY r.created_at DESC
  LIMIT least(greatest(coalesce(p_limit, 20), 1), 50)
  OFFSET least(greatest(coalesce(p_offset, 0), 0), 1000);
$$;
REVOKE ALL ON FUNCTION public.list_public_team_recruitments(smallint, int, int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_public_team_recruitments(smallint, int, int) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;

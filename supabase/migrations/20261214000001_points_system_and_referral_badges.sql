-- ============================================================================
-- NSL: POINTS SYSTEM (1 POINT = NPR 1) + REFERRAL BADGE MILESTONES
-- Migration: 20261214000001_points_system_and_referral_badges.sql
--
-- WHAT CHANGES
--   1. Points are the primary reward currency. 1 point = NPR 1.
--      user_reward_balances gains point columns mirroring the NPR amounts.
--   2. Reward values change from NPR 5 to 50 POINTS (NPR 50):
--        - Inviter:  50 points per successful referral (invitee signs up with
--          the inviter's code, verifies phone, completes onboarding).
--        - Invitee:  50 points bonus once their phone verification completes
--          (the same moment the inviter is credited, when all gates pass).
--   3. Badge milestones (referral_badges):
--        - 'referrals_3'   : invited 3 friends  -> profile badge
--        - 'referrals_5'   : invited 5 friends  -> featured profile eligibility
--        - 'team_referral' : invited a whole team -> team achievement badge
--        - 'verified_team' : captain of a verified/registered team -> special
--          recognition badge
--      Badges are computed by a server RPC (get_my_badges) from real data;
--      unlocked milestones are stored in user_badges for persistence and
--      featured-profile eligibility checks.
--   4. get_referral_dashboard() is upgraded to return POINT amounts while
--      keeping the legacy *_npr keys in sync (points = NPR 1:1).
--
-- Forward-only. Builds on 20261213000001_referral_onboarding_gate_and_invitee_rewards.sql.
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. POINTS ON BALANCES (1 point = NPR 1, so points mirror the NPR columns)
-- ============================================================================

ALTER TABLE public.user_reward_balances
  ADD COLUMN IF NOT EXISTS balance_points NUMERIC(10,2) NOT NULL DEFAULT 0
    CHECK (balance_points >= 0),
  ADD COLUMN IF NOT EXISTS total_earned_points NUMERIC(10,2) NOT NULL DEFAULT 0
    CHECK (total_earned_points >= 0);

-- Backfill: existing NPR balances map 1:1 to points.
UPDATE public.user_reward_balances
SET
  balance_points = balance_npr,
  total_earned_points = total_earned_npr
WHERE balance_points = 0 AND total_earned_points = 0
  AND (balance_npr > 0 OR total_earned_npr > 0);

-- ============================================================================
-- 2. REWARD LEDGER: POINTS AMOUNT (mirrors amount_npr)
-- ============================================================================

ALTER TABLE public.referral_rewards
  ADD COLUMN IF NOT EXISTS amount_points NUMERIC(10,2) NOT NULL DEFAULT 0
    CHECK (amount_points >= 0);

UPDATE public.referral_rewards
SET amount_points = amount_npr
WHERE amount_points = 0 AND amount_npr > 0;

-- ============================================================================
-- 3. BADGE DEFINITIONS + UNLOCKED BADGES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.referral_badge_definitions (
  key         TEXT PRIMARY KEY,
  title       TEXT NOT NULL,
  description TEXT NOT NULL,
  icon        TEXT NOT NULL,
  threshold   INTEGER NOT NULL DEFAULT 0,
  sort_order  INTEGER NOT NULL DEFAULT 0
);

INSERT INTO public.referral_badge_definitions (key, title, description, icon, threshold, sort_order)
VALUES
  ('referrals_3',   'Connector',        'Invite 3 friends who join NSL',            'people-outline',     3,  1),
  ('referrals_5',   'Community Star',   'Invite 5 friends - featured profile',      'star-outline',       5,  2),
  ('team_referral', 'Team Builder',     'Invite a full team to NSL',                'shield-outline',     0,  3),
  ('verified_team', 'Verified Captain', 'Lead a verified registered team',          'ribbon-outline',     0,  4)
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.user_badges (
  user_id    UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  badge_key  TEXT NOT NULL REFERENCES public.referral_badge_definitions(key) ON DELETE CASCADE,

  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  PRIMARY KEY (user_id, badge_key)
);

CREATE INDEX IF NOT EXISTS idx_user_badges_badge
ON public.user_badges(badge_key);

ALTER TABLE public.user_badges ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.user_badges
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.user_badges
TO authenticated;

DROP POLICY IF EXISTS user_badges_read ON public.user_badges;

CREATE POLICY user_badges_read
ON public.user_badges
FOR SELECT TO authenticated
USING (user_id = auth.uid() OR private.is_platform_admin());

-- Featured-profile eligibility: 5+ successful referrals.
CREATE TABLE IF NOT EXISTS public.featured_profile_eligibility (
  user_id     UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  eligible    BOOLEAN NOT NULL DEFAULT false,
  enabled     BOOLEAN NOT NULL DEFAULT false,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.featured_profile_eligibility ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.featured_profile_eligibility
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.featured_profile_eligibility
TO authenticated;

DROP POLICY IF EXISTS featured_profile_read ON public.featured_profile_eligibility;

CREATE POLICY featured_profile_read
ON public.featured_profile_eligibility
FOR SELECT TO authenticated
USING (user_id = auth.uid() OR private.is_platform_admin());

REVOKE ALL ON public.referral_badge_definitions
FROM PUBLIC, anon;

GRANT SELECT ON public.referral_badge_definitions
TO anon, authenticated;

-- ============================================================================
-- 4. BADGE AWARD HELPER (idempotent)
-- ============================================================================

CREATE OR REPLACE FUNCTION private.award_badge(p_user UUID, p_badge TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_inserted BOOLEAN := false;
BEGIN
  INSERT INTO public.user_badges (user_id, badge_key)
  VALUES (p_user, p_badge)
  ON CONFLICT (user_id, badge_key) DO NOTHING;

  IF FOUND THEN
    v_inserted := true;
  END IF;

  RETURN v_inserted;
END;
$$;

REVOKE ALL ON FUNCTION private.award_badge(UUID, TEXT)
FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 5. RE-EVALUATE MY BADGES (RPC, callable any time)
--    - referrals_3 / referrals_5 from credited referral count
--    - team_referral: an invitee attributes >= 3 team players (a team joined)
--    - verified_team: user is captain of a team with >= 5 members and a
--      completed match (registered/verified team proxy)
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

  v_new TEXT[] := '{}';
  v_unlocked TEXT[] := '{}';
  v_now_featured BOOLEAN := false;

  r RECORD;
BEGIN
  SELECT count(*)::INTEGER INTO v_credited
  FROM public.referral_attributions
  WHERE inviter_id = v_uid AND status = 'credited';

  -- "Invited a team": at least 3 credited referrals share a team membership.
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

  -- Verified team: captain of a team with 5+ members that has played a match.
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

  IF v_credited >= 3 THEN
    IF private.award_badge(v_uid, 'referrals_3') THEN
      v_new := v_new || 'referrals_3';
    END IF;
  END IF;

  IF v_credited >= 5 THEN
    IF private.award_badge(v_uid, 'referrals_5') THEN
      v_new := v_new || 'referrals_5';
    END IF;
  END IF;

  IF v_team_invitees >= 3 THEN
    IF private.award_badge(v_uid, 'team_referral') THEN
      v_new := v_new || 'team_referral';
    END IF;
  END IF;

  IF v_has_verified_team THEN
    IF private.award_badge(v_uid, 'verified_team') THEN
      v_new := v_new || 'verified_team';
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

-- ============================================================================
-- 6. FEATURED PROFILE TOGGLE (only for eligible users)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.set_featured_profile(p_enabled BOOLEAN)
RETURNS JSONB
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := private.require_user();
  v_eligible BOOLEAN;
BEGIN
  PERFORM private.rate_limit('featured_profile_toggle', 10, interval '1 hour');

  PERFORM public.evaluate_my_badges();

  SELECT eligible INTO v_eligible
  FROM public.featured_profile_eligibility
  WHERE user_id = v_uid;

  IF COALESCE(v_eligible, false) = false THEN
    PERFORM private.fail('not_eligible', 403);
  END IF;

  INSERT INTO public.featured_profile_eligibility (user_id, eligible, enabled, updated_at)
  VALUES (v_uid, true, COALESCE(p_enabled, true), now())
  ON CONFLICT (user_id) DO UPDATE SET
    enabled = COALESCE(p_enabled, true),
    updated_at = now();

  RETURN jsonb_build_object('featured', COALESCE(p_enabled, true));
END;
$$;

REVOKE ALL ON FUNCTION public.set_featured_profile(BOOLEAN)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.set_featured_profile(BOOLEAN)
TO authenticated;

-- ============================================================================
-- 7. GET MY BADGES (with definitions)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_my_badges()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := private.require_user();
  v_featured_eligible BOOLEAN := false;
  v_featured_enabled BOOLEAN := false;
BEGIN
  SELECT COALESCE(fpe.eligible, false), COALESCE(fpe.enabled, false)
  INTO v_featured_eligible, v_featured_enabled
  FROM public.featured_profile_eligibility fpe
  WHERE fpe.user_id = v_uid;

  RETURN jsonb_build_object(
    'badges', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'key', d.key,
        'title', d.title,
        'description', d.description,
        'icon', d.icon,
        'threshold', d.threshold,
        'unlocked', (ub.user_id IS NOT NULL),
        'unlocked_at', ub.unlocked_at
      ) ORDER BY d.sort_order)
      FROM public.referral_badge_definitions d
      LEFT JOIN public.user_badges ub
        ON ub.badge_key = d.key AND ub.user_id = v_uid
    ), '[]'::jsonb),
    'featured_profile_eligible', v_featured_eligible,
    'featured_profile_enabled', v_featured_enabled
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_badges()
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.get_my_badges()
TO anon, authenticated;

-- ============================================================================
-- 8. REWARD CONSTANTS: 50 POINTS (NPR 50) BOTH SIDES
-- ============================================================================

CREATE OR REPLACE FUNCTION private.try_credit_referral(p_invitee UUID)
RETURNS TEXT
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
  v_phone_raw TEXT;
  v_phone_confirmed TIMESTAMPTZ;
  v_phone TEXT;
  v_inv_phone TEXT;
  v_void TEXT;
  v_inviter_credited INTEGER;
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
      WHERE id = v_att.invitation_id
        AND used_by = p_invitee;

      UPDATE public.referral_attributions
      SET status = 'void', void_reason = 'recipient_phone_mismatch'
      WHERE invitee_id = p_invitee;

      RETURN 'void';
    END IF;
  END IF;

  -- Gate 2: completed onboarding.
  IF NOT EXISTS (
    SELECT 1
    FROM public.user_onboarding_status uos
    WHERE uos.user_id = p_invitee
  ) THEN
    RETURN 'pending';
  END IF;

  -- Gate 3: both accounts active.
  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = p_invitee
      AND p.status = 'active'
  ) OR NOT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = v_att.inviter_id
      AND p.status = 'active'
  ) THEN
    RETURN 'pending';
  END IF;

  -- Serialize credits per inviter (cap and duplicate guard).
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('referral_credit:' || v_att.inviter_id::TEXT, 0)
  );

  -- Void: this phone already produced a referral.
  IF EXISTS (
    SELECT 1
    FROM public.referral_rewards rr
    JOIN auth.users au
      ON au.id = rr.referred_user_id
    WHERE rr.beneficiary_role = 'inviter'
      AND rr.referred_user_id <> p_invitee
      AND private.norm_phone(au.phone) = v_phone
  ) THEN
    v_void := 'duplicate_phone';
  END IF;

  -- Void: inviter reached the lifetime cap.
  IF v_void IS NULL THEN
    SELECT count(*)::INTEGER
    INTO v_inviter_credited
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

  -- Credit both sides: 50 points each.
  INSERT INTO public.referral_rewards (
    inviter_id,
    referred_user_id,
    beneficiary_id,
    beneficiary_role,
    invitation_id,
    referral_code,
    amount_npr,
    amount_points,
    status,
    metadata
  )
  VALUES (
    v_att.inviter_id,
    p_invitee,
    v_att.inviter_id,
    'inviter',
    v_att.invitation_id,
    v_att.referral_code,
    c_inviter_reward,
    c_inviter_reward,
    'credited',
    jsonb_build_object(
      'rule', 'referral_v3_points',
      'referred_phone_norm', v_phone,
      'credited_at', now()
    )
  )
  ON CONFLICT (referred_user_id, beneficiary_role) DO NOTHING;

  INSERT INTO public.referral_rewards (
    inviter_id,
    referred_user_id,
    beneficiary_id,
    beneficiary_role,
    invitation_id,
    referral_code,
    amount_npr,
    amount_points,
    status,
    metadata
  )
  VALUES (
    v_att.inviter_id,
    p_invitee,
    p_invitee,
    'invitee',
    v_att.invitation_id,
    v_att.referral_code,
    c_invitee_reward,
    c_invitee_reward,
    'credited',
    jsonb_build_object(
      'rule', 'referral_v3_points',
      'referred_phone_norm', v_phone,
      'credited_at', now()
    )
  )
  ON CONFLICT (referred_user_id, beneficiary_role) DO NOTHING;

  -- Balance update: points + NPR mirrored 1:1.
  INSERT INTO public.user_reward_balances (
    user_id,
    balance_npr,
    total_earned_npr,
    total_referrals,
    balance_points,
    total_earned_points,
    updated_at
  )
  VALUES (
    v_att.inviter_id,
    c_inviter_reward,
    c_inviter_reward,
    1,
    c_inviter_reward,
    c_inviter_reward,
    now()
  )
  ON CONFLICT (user_id)
  DO UPDATE SET
    balance_npr = public.user_reward_balances.balance_npr + EXCLUDED.balance_npr,
    total_earned_npr = public.user_reward_balances.total_earned_npr + EXCLUDED.total_earned_npr,
    total_referrals = public.user_reward_balances.total_referrals + EXCLUDED.total_referrals,
    balance_points = public.user_reward_balances.balance_points + EXCLUDED.balance_points,
    total_earned_points = public.user_reward_balances.total_earned_points + EXCLUDED.total_earned_points,
    updated_at = now();

  INSERT INTO public.user_reward_balances (
    user_id,
    balance_npr,
    total_earned_npr,
    total_referrals,
    balance_points,
    total_earned_points,
    updated_at
  )
  VALUES (
    p_invitee,
    c_invitee_reward,
    c_invitee_reward,
    0,
    c_invitee_reward,
    c_invitee_reward,
    now()
  )
  ON CONFLICT (user_id)
  DO UPDATE SET
    balance_npr = public.user_reward_balances.balance_npr + EXCLUDED.balance_npr,
    total_earned_npr = public.user_reward_balances.total_earned_npr + EXCLUDED.total_earned_npr,
    balance_points = public.user_reward_balances.balance_points + EXCLUDED.balance_points,
    total_earned_points = public.user_reward_balances.total_earned_points + EXCLUDED.total_earned_points,
    updated_at = now();

  -- Notifications: inviter and invitee.
  INSERT INTO public.notifications (user_id, kind, title, body, data)
  VALUES (
    v_att.inviter_id,
    'referral_reward',
    '50 points earned!',
    'Your invited friend finished setup and verified their phone. 50 points (Rs 50) were added to your balance.',
    jsonb_build_object('amount_points', 50, 'amount_npr', 50, 'referral_code', v_att.referral_code)
  );

  INSERT INTO public.notifications (user_id, kind, title, body, data)
  VALUES (
    p_invitee,
    'referral_welcome_reward',
    'Welcome bonus: 50 points!',
    'You joined with a referral code and verified your phone. 50 points (Rs 50) were added to your balance.',
    jsonb_build_object('amount_points', 50, 'amount_npr', 50, 'referral_code', v_att.referral_code)
  );

  -- First-time badge evaluation for inviter + invitee (milestone check).
  BEGIN
    PERFORM public.evaluate_my_badges();
  EXCEPTION WHEN OTHERS THEN
    NULL; -- badge eval must never break the reward credit
  END;

  -- evaluate_my_badges works for the caller; award inviter badges server-side here.
  BEGIN
    IF v_att.inviter_id <> p_invitee THEN
      -- Credit-count based badges for the inviter.
      IF (SELECT count(*) FROM public.referral_attributions
          WHERE inviter_id = v_att.inviter_id AND status = 'credited') >= 3 THEN
        PERFORM private.award_badge(v_att.inviter_id, 'referrals_3');
      END IF;

      IF (SELECT count(*) FROM public.referral_attributions
          WHERE inviter_id = v_att.inviter_id AND status = 'credited') >= 5 THEN
        PERFORM private.award_badge(v_att.inviter_id, 'referrals_5');
      END IF;
    END IF;
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  UPDATE public.referral_attributions
  SET status = 'credited', credited_at = now(), void_reason = NULL
  WHERE invitee_id = p_invitee;

  RETURN 'credited';
END;
$$;

REVOKE ALL ON FUNCTION private.try_credit_referral(UUID)
FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 9. DASHBOARD: POINTS + BADGES
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_referral_dashboard()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := private.require_user();
  v_profile public.profiles%ROWTYPE;
  v_user auth.users%ROWTYPE;
  v_balance public.user_reward_balances%ROWTYPE;

  v_total INTEGER;
  v_successful INTEGER;
  v_pending_referrals INTEGER;
  v_pending_invitations INTEGER;

  v_invitations JSONB;
  v_rewards JSONB;
  v_my_referral JSONB;
  v_badges JSONB;

  v_active_code TEXT;
  v_sender_name TEXT;
  v_default_message TEXT;
BEGIN
  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = v_uid;

  SELECT * INTO v_user
  FROM auth.users
  WHERE id = v_uid;

  SELECT * INTO v_balance
  FROM public.user_reward_balances
  WHERE user_id = v_uid;

  v_sender_name := COALESCE(
    v_profile.display_name,
    v_user.raw_user_meta_data ->> 'display_name',
    'Player'
  );

  v_active_code := private.ensure_user_referral_code(v_uid);

  SELECT count(*)::INTEGER INTO v_total
  FROM public.referral_attributions
  WHERE inviter_id = v_uid;

  SELECT count(*)::INTEGER INTO v_successful
  FROM public.referral_attributions
  WHERE inviter_id = v_uid
    AND status = 'credited';

  SELECT count(*)::INTEGER INTO v_pending_referrals
  FROM public.referral_attributions
  WHERE inviter_id = v_uid
    AND status = 'pending';

  SELECT count(*)::INTEGER INTO v_pending_invitations
  FROM public.invitation_codes
  WHERE created_by = v_uid
    AND used = false
    AND expires_at > now();

  SELECT jsonb_build_object(
    'status', ra.status,
    'void_reason', ra.void_reason,
    'inviter_name', COALESCE(p.display_name, 'A Friend')
  )
  INTO v_my_referral
  FROM public.referral_attributions ra
  LEFT JOIN public.profiles p
    ON p.id = ra.inviter_id
  WHERE ra.invitee_id = v_uid;

  v_default_message :=
    'Namaste! ' || v_sender_name ||
    ' has invited you to Nepal Sport League. ' ||
    'Use referral code ' || v_active_code ||
    ' during signup. Join tournaments, find matches, and play sports across Nepal!';

  SELECT COALESCE(jsonb_agg(inv_row), '[]'::jsonb)
  INTO v_invitations
  FROM (
    SELECT
      ic.id,
      COALESCE(ic.referral_code, ic.code) AS referral_code,
      ic.recipient_name,

      CASE
        WHEN length(ic.recipient_phone) > 6
        THEN left(ic.recipient_phone, 4)
             || '****'
             || right(ic.recipient_phone, 3)
        ELSE ic.recipient_phone
      END AS recipient_phone_masked,

      CASE
        WHEN rr.id IS NOT NULL THEN 'rewarded'
        WHEN ic.used THEN 'redeemed'
        WHEN ic.expires_at <= now() THEN 'expired'
        ELSE 'pending'
      END AS status,

      rr.amount_points AS reward_amount,
      ic.created_at,
      ic.expires_at

    FROM public.invitation_codes ic
    LEFT JOIN public.referral_rewards rr
      ON rr.invitation_id = ic.id
     AND rr.beneficiary_role = 'inviter'

    WHERE ic.created_by = v_uid
    ORDER BY ic.created_at DESC
    LIMIT 20
  ) inv_row;

  SELECT COALESCE(jsonb_agg(rew_row), '[]'::jsonb)
  INTO v_rewards
  FROM (
    SELECT
      rr.id,
      rr.beneficiary_role,
      rr.amount_points,
      rr.referral_code,
      rr.status,
      rr.created_at,
      COALESCE(other.display_name, 'New Player') AS referred_user_name

    FROM public.referral_rewards rr
    LEFT JOIN public.profiles other
      ON other.id = CASE
        WHEN rr.beneficiary_role = 'inviter' THEN rr.referred_user_id
        ELSE rr.inviter_id
      END

    WHERE rr.beneficiary_id = v_uid
    ORDER BY rr.created_at DESC
    LIMIT 20
  ) rew_row;

  -- Badge summary for this user.
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'key', d.key,
    'title', d.title,
    'unlocked', (ub.user_id IS NOT NULL)
  ) ORDER BY d.sort_order), '[]'::jsonb)
  INTO v_badges
  FROM public.referral_badge_definitions d
  LEFT JOIN public.user_badges ub
    ON ub.badge_key = d.key AND ub.user_id = v_uid;

  RETURN jsonb_build_object(
    'total_friends_invited', v_total,
    'successful_referrals', v_successful,
    'pending_referrals', v_pending_referrals,
    'pending_invitations', v_pending_invitations,

    'total_rewards_earned_points',
      COALESCE(v_balance.total_earned_points, 0.00),

    'current_balance_points',
      COALESCE(v_balance.balance_points, 0.00),

    -- legacy NPR keys kept in sync (1 point = NPR 1)
    'total_rewards_earned_npr',
      COALESCE(v_balance.total_earned_points, COALESCE(v_balance.total_earned_npr, 0.00)),

    'current_balance_npr',
      COALESCE(v_balance.balance_points, COALESCE(v_balance.balance_npr, 0.00)),

    'point_value_npr', 1.00,
    'reward_rules', jsonb_build_object(
      'inviter_reward_points', 50,
      'invitee_reward_points', 50,
      'max_inviter_rewards', 50,
      'point_value_npr', 1
    ),

    'inviter_name', v_sender_name,
    'inviter_phone', v_user.phone,
    'active_referral_code', v_active_code,
    'default_message', v_default_message,
    'invitations', v_invitations,
    'reward_transactions', v_rewards,

    'badges', v_badges,

    'onboarding_completed', EXISTS (
      SELECT 1 FROM public.user_onboarding_status uos WHERE uos.user_id = v_uid
    ),
    'my_referral', v_my_referral
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_referral_dashboard()
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.get_referral_dashboard()
TO authenticated;

-- ============================================================================
-- 10. SCHEMA CACHE RELOAD
-- ============================================================================

NOTIFY pgrst, 'reload schema';

COMMIT;

-- ============================================================================
-- END OF MIGRATION
-- ============================================================================

-- ============================================================================
-- NSL: REFERRAL DASHBOARD — TEAM BADGE PROGRESS
-- Migration: 20261218000002_referral_dashboard_team_badge_progress.sql
--
-- Forward-only (CREATE OR REPLACE). Builds on 20261214000001.
--
-- The send-invitation screen renders the "Team Builder" (team_referral) and
-- "Verified Captain" (verified_team) badges, but the dashboard RPC only exposed
-- a server-computed `unlocked` boolean, never the progress count — so the UI
-- fell back to 0 and the two badges never advanced. This redefines
-- get_referral_dashboard() to also return the same metrics the badge evaluator
-- (evaluate_my_badges) already uses:
--   * team_referral_progress  = MAX credited referrals sharing a single team (goal 3)
--   * verified_team_progress  = 1 if the user captains a team with >= 5 members
--                               that has played a match, else 0 (goal 1)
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

  v_team_referral_progress INTEGER := 0;
  v_verified_team_progress INTEGER := 0;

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

  -- Team Builder progress: the largest number of credited referrals that share
  -- a single team membership. Mirrors evaluate_my_badges() exactly.
  SELECT COALESCE(MAX(cnt), 0)::INTEGER INTO v_team_referral_progress
  FROM (
    SELECT count(*) AS cnt
    FROM public.referral_attributions ra
    JOIN public.team_members tm
      ON tm.user_id = ra.invitee_id
    WHERE ra.inviter_id = v_uid
      AND ra.status = 'credited'
    GROUP BY tm.team_id
  ) t;

  -- Verified Captain progress: 1 when the user captains a team with >= 5
  -- members that has appeared in at least one match. Mirrors evaluate_my_badges().
  SELECT CASE WHEN EXISTS (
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
  ) THEN 1 ELSE 0 END::INTEGER INTO v_verified_team_progress;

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
    'team_referral_progress', v_team_referral_progress,
    'verified_team_progress', v_verified_team_progress,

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

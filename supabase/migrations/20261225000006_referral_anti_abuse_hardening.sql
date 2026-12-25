-- =====================================================================
-- NSL Batch 1 (P1-10): Referral Anti-Abuse & Strict Ledger Idempotency
--
-- Preserves all existing referral formats, verified-phone processing,
-- immutable reward ledger, and current reward configuration (NO device
-- fingerprinting, NO retroactive re-rewarding):
--   - Stable per-user codes: NSL-XXXX-XXXX
--   - Per-invitation numeric codes: 6-digit numeric
--   - Immutable public.referral_rewards ledger (trg_guard_referral_rewards_immutable)
--
-- Anti-abuse & integrity improvements:
--   1. create_referral_invitation requires an active inviter profile.
--   2. private.try_credit_referral:
--        a. Acquires ordered dual advisory locks (phone first, then inviter)
--           to prevent cross-inviter concurrent duplicate-phone races.
--        b. Detects duplicate phone across BOTH live auth.users.phone AND
--           immutable referral_rewards.metadata->>'referred_phone_norm'
--           (blocks delete-and-re-register phone farming with zero device
--           fingerprinting).
--        c. Checks GET DIAGNOSTICS ROW_COUNT on each referral_rewards insert
--           so user_reward_balances and notifications are ONLY updated when
--           a ledger row was actually inserted (strict idempotency).
--   3. complete_onboarding adds server-side rate limiting (20/hour) while
--      remaining idempotent.
--   4. get_referral_dashboard recognizes both 'admin' and 'captain' roles
--      in verified_team_progress (aligned with P0-03 canonical create_team).
-- =====================================================================

BEGIN;

-- 1. Harden create_referral_invitation: require active inviter profile
CREATE OR REPLACE FUNCTION public.create_referral_invitation(
  p_recipient_phone TEXT,
  p_recipient_name TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := private.require_user();
  v_user auth.users%ROWTYPE;
  v_profile public.profiles%ROWTYPE;
  v_recipient TEXT;
  v_sender TEXT;
  v_referral_code TEXT;
  v_numeric_code TEXT;
  v_invitation_id UUID;
  v_sender_name TEXT;
  v_existing public.invitation_codes%ROWTYPE;
BEGIN
  PERFORM private.rate_limit(
    'referral_invite',
    25,
    interval '1 day'
  );

  SELECT * INTO v_user
  FROM auth.users
  WHERE id = v_uid;

  SELECT * INTO v_profile
  FROM public.profiles
  WHERE id = v_uid;

  IF NOT FOUND OR v_profile.status <> 'active' THEN
    PERFORM private.fail('forbidden', 403);
  END IF;

  v_recipient := private.norm_phone(p_recipient_phone);

  IF v_recipient IS NULL THEN
    PERFORM private.fail('invalid_phone', 400);
  END IF;

  v_sender := private.norm_phone(v_user.phone);

  IF v_sender IS NOT NULL AND v_sender = v_recipient THEN
    PERFORM private.fail('self_invitation_forbidden', 400);
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.user_verified_phones
    WHERE user_id = v_uid
      AND phone_e164 = '+' || v_recipient
  ) THEN
    PERFORM private.fail('self_invitation_forbidden', 400);
  END IF;

  v_sender_name := COALESCE(
    v_profile.display_name,
    v_user.raw_user_meta_data ->> 'display_name',
    v_user.raw_user_meta_data ->> 'full_name',
    'A Friend'
  );

  -- Serialize invitation creation for this user and recipient.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      v_uid::TEXT || ':' || v_recipient,
      0
    )
  );

  SELECT * INTO v_existing
  FROM public.invitation_codes
  WHERE created_by = v_uid
    AND private.norm_phone(recipient_phone) = v_recipient
    AND used = false
    AND expires_at > now()
    AND referral_code IS NOT NULL
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_existing.id IS NOT NULL THEN
    RETURN jsonb_build_object(
      'id', v_existing.id,
      'referral_code', v_existing.referral_code,
      'code', v_existing.code,
      'recipient_phone', '+' || v_recipient,
      'recipient_name', v_existing.recipient_name,
      'expires_at', v_existing.expires_at,
      'inviter_name', v_sender_name,
      'is_existing', true
    );
  END IF;

  v_referral_code := private.generate_referral_code();
  v_numeric_code := private.generate_numeric_code();

  INSERT INTO public.invitation_codes (
    code,
    referral_code,
    sender_phone,
    recipient_phone,
    recipient_name,
    expires_at,
    used,
    created_by
  )
  VALUES (
    v_numeric_code,
    v_referral_code,
    COALESCE(v_user.phone, v_uid::TEXT),
    '+' || v_recipient,
    COALESCE(NULLIF(trim(p_recipient_name), ''), 'Friend'),
    now() + interval '7 days',
    false,
    v_uid
  )
  RETURNING id INTO v_invitation_id;

  RETURN jsonb_build_object(
    'id', v_invitation_id,
    'referral_code', v_referral_code,
    'code', v_numeric_code,
    'recipient_phone', '+' || v_recipient,
    'recipient_name',
      COALESCE(NULLIF(trim(p_recipient_name), ''), 'Friend'),
    'expires_at', now() + interval '7 days',
    'inviter_name', v_sender_name,
    'is_existing', false
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_referral_invitation(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_referral_invitation(TEXT, TEXT) TO authenticated;

-- 2. Harden private.try_credit_referral:
--    dual ordered advisory locks, deleted-account phone replay protection,
--    and strict ledger-to-balance ROW_COUNT idempotency.
--    Note: preserves current reward configuration from 20261214000001 untouched.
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
  v_inviter_inserted INTEGER := 0;
  v_invitee_inserted INTEGER := 0;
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

  -- Gate 3: both accounts active (and inviter still exists).
  IF v_att.inviter_id IS NULL
     OR NOT EXISTS (
       SELECT 1
       FROM public.profiles p
       WHERE p.id = p_invitee
         AND p.status = 'active'
     )
     OR NOT EXISTS (
       SELECT 1
       FROM public.profiles p
       WHERE p.id = v_att.inviter_id
         AND p.status = 'active'
     ) THEN
    RETURN 'pending';
  END IF;

  -- Ordered dual advisory locks: phone first, then inviter.
  -- Prevents both cross-inviter duplicate-phone races and inviter cap races.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('referral_phone:' || v_phone, 0)
  );
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('referral_credit:' || v_att.inviter_id::TEXT, 0)
  );

  -- Void: this phone already produced a referral (including deleted prior accounts
  -- preserved in the immutable referral_rewards ledger metadata).
  IF EXISTS (
    SELECT 1
    FROM public.referral_rewards rr
    LEFT JOIN auth.users au
      ON au.id = rr.referred_user_id
    WHERE rr.beneficiary_role = 'inviter'
      AND rr.referred_user_id IS DISTINCT FROM p_invitee
      AND (
        private.norm_phone(au.phone) = v_phone
        OR rr.metadata ->> 'referred_phone_norm' = v_phone
      )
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

  -- Credit inviter strictly idempotently (balance + notification ONLY on actual insert).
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

  GET DIAGNOSTICS v_inviter_inserted = ROW_COUNT;

  IF v_inviter_inserted > 0 THEN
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

    INSERT INTO public.notifications (user_id, kind, title, body, data)
    VALUES (
      v_att.inviter_id,
      'referral_reward',
      '50 points earned!',
      'Your invited friend finished setup and verified their phone. 50 points (Rs 50) were added to your balance.',
      jsonb_build_object('amount_points', c_inviter_reward, 'amount_npr', c_inviter_reward, 'referral_code', v_att.referral_code)
    );
  END IF;

  -- Credit invitee strictly idempotently (balance + notification ONLY on actual insert).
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

  GET DIAGNOSTICS v_invitee_inserted = ROW_COUNT;

  IF v_invitee_inserted > 0 THEN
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

    INSERT INTO public.notifications (user_id, kind, title, body, data)
    VALUES (
      p_invitee,
      'referral_welcome_reward',
      'Welcome bonus: 50 points!',
      'You joined with a referral code and verified your phone. 50 points (Rs 50) were added to your balance.',
      jsonb_build_object('amount_points', c_invitee_reward, 'amount_npr', c_invitee_reward, 'referral_code', v_att.referral_code)
    );
  END IF;

  -- Mark attribution credited before milestone badge counts so count() includes this referral
  UPDATE public.referral_attributions
  SET status = 'credited', credited_at = now(), void_reason = NULL
  WHERE invitee_id = p_invitee;

  -- Milestone badges (non-blocking)
  BEGIN
    PERFORM public.evaluate_my_badges();
  EXCEPTION WHEN OTHERS THEN
    NULL;
  END;

  BEGIN
    IF v_att.inviter_id <> p_invitee THEN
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

  RETURN 'credited';
END;
$$;

REVOKE ALL ON FUNCTION private.try_credit_referral(UUID) FROM PUBLIC, anon, authenticated;

-- 3. Rate-limit public.complete_onboarding while keeping it idempotent
CREATE OR REPLACE FUNCTION public.complete_onboarding()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid UUID := private.require_user();
  v_status TEXT;
BEGIN
  PERFORM private.rate_limit('complete_onboarding', 20, interval '1 hour');

  INSERT INTO public.user_onboarding_status (user_id)
  VALUES (v_uid)
  ON CONFLICT (user_id) DO NOTHING;

  PERFORM private.try_credit_referral(v_uid);

  SELECT ra.status
  INTO v_status
  FROM public.referral_attributions ra
  WHERE ra.invitee_id = v_uid;

  RETURN jsonb_build_object(
    'onboarding_completed', true,
    'referral_status', v_status
  );
END;
$$;

REVOKE ALL ON FUNCTION public.complete_onboarding() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.complete_onboarding() TO authenticated;

-- 4. Update get_referral_dashboard so verified_team_progress counts both admin & captain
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

  SELECT CASE WHEN EXISTS (
    SELECT 1
    FROM public.team_members me
    JOIN public.team_members others
      ON others.team_id = me.team_id
    WHERE me.user_id = v_uid
      AND me.role IN ('admin', 'captain')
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
        THEN left(ic.recipient_phone, 4) || '****' || right(ic.recipient_phone, 3)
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
    'total_rewards_earned_points', COALESCE(v_balance.total_earned_points, 0.00),
    'current_balance_points', COALESCE(v_balance.balance_points, 0.00),
    'total_rewards_earned_npr', COALESCE(v_balance.total_earned_points, COALESCE(v_balance.total_earned_npr, 0.00)),
    'current_balance_npr', COALESCE(v_balance.balance_points, COALESCE(v_balance.balance_npr, 0.00)),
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

REVOKE ALL ON FUNCTION public.get_referral_dashboard() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_referral_dashboard() TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;

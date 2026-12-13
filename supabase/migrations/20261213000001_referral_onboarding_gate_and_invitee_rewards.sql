-- ============================================================================
-- NSL: REFERRAL HARDENING
-- Migration: 20261213000001_referral_onboarding_gate_and_invitee_rewards.sql
--
-- Builds on 20261119000001_referral_rewards_system.sql (forward-only).
--
-- WHAT CHANGES
--   1. Every user gets ONE stable referral code (user_referral_codes).
--      Previously the code rotated with each per-invitation row.
--   2. Signup with a code records an attribution (referral_attributions).
--      The attribution is not yet a success.
--   3. A referral is SUCCESSFUL only when ALL of these hold (see rules):
--        a. invitee's phone is verified (OTP),
--        b. invitee completed onboarding (public.complete_onboarding()),
--        c. inviter and invitee accounts are both active.
--      Phone verification alone no longer credits the inviter.
--   4. The invitee is rewarded too (previously only the inviter).
--
-- REWARD RULES (v2)
--   - Inviter reward:  NPR 5.00 per successful referral.
--   - Invitee reward:  NPR 5.00 welcome credit, same moment as the inviter.
--   - Success gate:    verified phone + completed onboarding + both accounts
--                      active. Checked when the LAST gate is met, so the order
--                      of phone verification and onboarding does not matter.
--   - Void (never paid, never retried):
--       * recipient_phone_mismatch - targeted invitation was used by another
--         phone. The invitation is released back to unused for its recipient.
--       * duplicate_phone          - the phone already produced a referral.
--       * inviter_cap_reached      - inviter already has 50 credited referrals.
--   - Pending referrals stay pending; they are not paid and do not expire.
--   - Legacy referrals (before this migration) keep their existing outcome.
--     They are NOT retroactively re-rewarded. Their invitee gets no welcome
--     credit because it was not in force when they signed up.
--
-- Verified means auth.users.phone_confirmed_at IS NOT NULL. Signup is
-- email-based; phone OTP is the account verification gate for this app.
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. STABLE PER-USER REFERRAL CODE
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.user_referral_codes (
  user_id UUID PRIMARY KEY
    REFERENCES public.profiles(id) ON DELETE CASCADE,

  referral_code VARCHAR(16) NOT NULL,

  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT user_referral_codes_code_unique
    UNIQUE (referral_code)
);

ALTER TABLE public.user_referral_codes ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.user_referral_codes
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.user_referral_codes
TO authenticated;

DROP POLICY IF EXISTS user_referral_codes_read_own
ON public.user_referral_codes;

CREATE POLICY user_referral_codes_read_own
ON public.user_referral_codes
FOR SELECT TO authenticated
USING (
  user_id = auth.uid()
  OR private.is_platform_admin()
);

-- Reject a code that is already taken by a per-invitation row or a user code.
CREATE OR REPLACE FUNCTION private.generate_referral_code()
RETURNS TEXT
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_chars TEXT := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  v_code TEXT;
  v_bytes BYTEA;
  v_idx INTEGER;
  v_attempts INTEGER := 0;
BEGIN
  LOOP
    v_attempts := v_attempts + 1;

    IF v_attempts > 100 THEN
      RAISE EXCEPTION 'Unable to generate unique referral code';
    END IF;

    v_bytes := extensions.gen_random_bytes(8);

    v_code := 'NSL-';

    FOR i IN 0..3 LOOP
      v_idx := (get_byte(v_bytes, i) % 31) + 1;
      v_code := v_code || substr(v_chars, v_idx, 1);
    END LOOP;

    v_code := v_code || '-';

    FOR i IN 4..7 LOOP
      v_idx := (get_byte(v_bytes, i) % 31) + 1;
      v_code := v_code || substr(v_chars, v_idx, 1);
    END LOOP;

    IF NOT EXISTS (
      SELECT 1
      FROM public.invitation_codes
      WHERE referral_code = v_code
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.user_referral_codes
      WHERE referral_code = v_code
    ) THEN
      RETURN v_code;
    END IF;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION private.generate_referral_code()
FROM PUBLIC, anon, authenticated;

-- Returns the user's stable code, creating it once.
CREATE OR REPLACE FUNCTION private.ensure_user_referral_code(p_user UUID)
RETURNS TEXT
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_code TEXT;
BEGIN
  SELECT urc.referral_code INTO v_code
  FROM public.user_referral_codes urc
  WHERE urc.user_id = p_user;

  IF v_code IS NOT NULL THEN
    RETURN v_code;
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('user_referral_code:' || p_user::TEXT, 0)
  );

  SELECT urc.referral_code INTO v_code
  FROM public.user_referral_codes urc
  WHERE urc.user_id = p_user;

  IF v_code IS NOT NULL THEN
    RETURN v_code;
  END IF;

  INSERT INTO public.user_referral_codes (user_id, referral_code)
  VALUES (p_user, private.generate_referral_code())
  ON CONFLICT (user_id) DO NOTHING;

  SELECT urc.referral_code INTO v_code
  FROM public.user_referral_codes urc
  WHERE urc.user_id = p_user;

  RETURN v_code;
END;
$$;

REVOKE ALL ON FUNCTION private.ensure_user_referral_code(UUID)
FROM PUBLIC, anon, authenticated;

-- Backfill: every existing profile gets a stable code.
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN SELECT id FROM public.profiles LOOP
    PERFORM private.ensure_user_referral_code(r.id);
  END LOOP;
END;
$$;

-- ============================================================================
-- 2. ONBOARDING COMPLETION (server-side record, not AsyncStorage)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.user_onboarding_status (
  user_id UUID PRIMARY KEY
    REFERENCES public.profiles(id) ON DELETE CASCADE,

  completed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.user_onboarding_status ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.user_onboarding_status
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.user_onboarding_status
TO authenticated;

DROP POLICY IF EXISTS user_onboarding_status_read_own
ON public.user_onboarding_status;

CREATE POLICY user_onboarding_status_read_own
ON public.user_onboarding_status
FOR SELECT TO authenticated
USING (
  user_id = auth.uid()
  OR private.is_platform_admin()
);

-- ============================================================================
-- 3. REFERRAL ATTRIBUTION (who invited whom, decided at signup)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.referral_attributions (
  invitee_id UUID PRIMARY KEY
    REFERENCES auth.users(id) ON DELETE CASCADE,

  inviter_id UUID NOT NULL
    REFERENCES public.profiles(id) ON DELETE RESTRICT,

  invitation_id UUID
    REFERENCES public.invitation_codes(id) ON DELETE RESTRICT,

  referral_code VARCHAR(16) NOT NULL,

  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'credited', 'void')),

  void_reason TEXT,

  attributed_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  credited_at TIMESTAMPTZ,

  CONSTRAINT referral_attributions_no_self
    CHECK (inviter_id <> invitee_id),

  CONSTRAINT referral_attributions_credited_at
    CHECK ((status = 'credited') = (credited_at IS NOT NULL)),

  CONSTRAINT referral_attributions_void_reason
    CHECK ((status = 'void') = (void_reason IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS idx_referral_attributions_inviter
ON public.referral_attributions(inviter_id, status);

ALTER TABLE public.referral_attributions ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.referral_attributions
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.referral_attributions
TO authenticated;

DROP POLICY IF EXISTS referral_attributions_read_own
ON public.referral_attributions;

CREATE POLICY referral_attributions_read_own
ON public.referral_attributions
FOR SELECT TO authenticated
USING (
  invitee_id = auth.uid()
  OR inviter_id = auth.uid()
  OR private.is_platform_admin()
);

-- ============================================================================
-- 4. REWARD LEDGER: ADD INVITEE SIDE
-- ============================================================================

ALTER TABLE public.referral_rewards
  ADD COLUMN IF NOT EXISTS beneficiary_id UUID
    REFERENCES public.profiles(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS beneficiary_role TEXT;

-- Legacy rows were all inviter rewards.
UPDATE public.referral_rewards
SET
  beneficiary_id = inviter_id,
  beneficiary_role = 'inviter'
WHERE beneficiary_id IS NULL
   OR beneficiary_role IS NULL;

ALTER TABLE public.referral_rewards
  ALTER COLUMN beneficiary_id SET NOT NULL,
  ALTER COLUMN beneficiary_role SET NOT NULL,
  ALTER COLUMN invitation_id DROP NOT NULL,
  DROP CONSTRAINT IF EXISTS referral_rewards_invitation_unique,
  DROP CONSTRAINT IF EXISTS referral_rewards_referred_unique,
  ADD CONSTRAINT referral_rewards_beneficiary_role_check
    CHECK (beneficiary_role IN ('inviter', 'invitee')),
  ADD CONSTRAINT referral_rewards_beneficiary_is_party
    CHECK (
      (beneficiary_role = 'inviter' AND beneficiary_id = inviter_id)
      OR (beneficiary_role = 'invitee' AND beneficiary_id = referred_user_id)
    ),
  ADD CONSTRAINT referral_rewards_referred_role_unique
    UNIQUE (referred_user_id, beneficiary_role);

CREATE INDEX IF NOT EXISTS idx_referral_rewards_beneficiary
ON public.referral_rewards(beneficiary_id, created_at DESC);

DROP POLICY IF EXISTS referral_rewards_read_own
ON public.referral_rewards;

CREATE POLICY referral_rewards_read_own
ON public.referral_rewards
FOR SELECT TO authenticated
USING (
  beneficiary_id = auth.uid()
  OR private.is_platform_admin()
);

-- Legacy successful referrals become credited attributions.
-- No retroactive invitee rewards.
INSERT INTO public.referral_attributions (
  invitee_id,
  inviter_id,
  invitation_id,
  referral_code,
  status,
  attributed_at,
  credited_at
)
SELECT
  rr.referred_user_id,
  rr.inviter_id,
  rr.invitation_id,
  rr.referral_code,
  'credited',
  rr.created_at,
  rr.created_at
FROM public.referral_rewards rr
WHERE rr.beneficiary_role = 'inviter'
ON CONFLICT (invitee_id) DO NOTHING;

-- ============================================================================
-- 5. BALANCE HELPER
-- ============================================================================

CREATE OR REPLACE FUNCTION private.apply_reward_balance(
  p_user UUID,
  p_amount NUMERIC,
  p_referrals INTEGER
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.user_reward_balances (
    user_id,
    balance_npr,
    total_earned_npr,
    total_referrals,
    updated_at
  )
  VALUES (
    p_user,
    p_amount,
    p_amount,
    p_referrals,
    now()
  )
  ON CONFLICT (user_id)
  DO UPDATE SET
    balance_npr = public.user_reward_balances.balance_npr + EXCLUDED.balance_npr,
    total_earned_npr = public.user_reward_balances.total_earned_npr + EXCLUDED.total_earned_npr,
    total_referrals = public.user_reward_balances.total_referrals + EXCLUDED.total_referrals,
    updated_at = now();
END;
$$;

REVOKE ALL ON FUNCTION private.apply_reward_balance(UUID, NUMERIC, INTEGER)
FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 6. SUCCESS GATE: CREDIT BOTH SIDES WHEN ALL CONDITIONS ARE MET
-- Returns the attribution status after evaluation.
-- ============================================================================

CREATE OR REPLACE FUNCTION private.try_credit_referral(p_invitee UUID)
RETURNS TEXT
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  c_inviter_reward CONSTANT NUMERIC := 5.00;
  c_invitee_reward CONSTANT NUMERIC := 5.00;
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

  -- Credit both sides.
  INSERT INTO public.referral_rewards (
    inviter_id,
    referred_user_id,
    beneficiary_id,
    beneficiary_role,
    invitation_id,
    referral_code,
    amount_npr,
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
    'credited',
    jsonb_build_object(
      'rule', 'referral_v2',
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
    'credited',
    jsonb_build_object(
      'rule', 'referral_v2',
      'referred_phone_norm', v_phone,
      'credited_at', now()
    )
  )
  ON CONFLICT (referred_user_id, beneficiary_role) DO NOTHING;

  PERFORM private.apply_reward_balance(v_att.inviter_id, c_inviter_reward, 1);
  PERFORM private.apply_reward_balance(p_invitee, c_invitee_reward, 0);

  INSERT INTO public.notifications (user_id, kind, title, body, data)
  VALUES (
    v_att.inviter_id,
    'referral_reward',
    'Referral reward earned!',
    'Your invited friend finished setup and verified their phone. NPR 5.00 was added to your balance.',
    jsonb_build_object('amount_npr', c_inviter_reward, 'referral_code', v_att.referral_code)
  );

  INSERT INTO public.notifications (user_id, kind, title, body, data)
  VALUES (
    p_invitee,
    'referral_welcome_reward',
    'Welcome reward added!',
    'You joined with a referral code. NPR 5.00 was added to your balance.',
    jsonb_build_object('amount_npr', c_invitee_reward, 'referral_code', v_att.referral_code)
  );

  UPDATE public.referral_attributions
  SET status = 'credited', credited_at = now(), void_reason = NULL
  WHERE invitee_id = p_invitee;

  RETURN 'credited';
END;
$$;

REVOKE ALL ON FUNCTION private.try_credit_referral(UUID)
FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 7. SIGNUP REDEMPTION: RECORD ATTRIBUTION, DO NOT CREDIT YET
-- ============================================================================

CREATE OR REPLACE FUNCTION private.redeem_invitation_code_on_signup()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_code TEXT :=
    NULLIF(
      upper(btrim(NEW.raw_user_meta_data ->> 'invitation_code')),
      ''
    );

  v_inv public.invitation_codes%ROWTYPE;
  v_referrer UUID;
BEGIN
  IF v_code IS NULL THEN
    RETURN NEW;
  END IF;

  -- Targeted or open per-invitation code. Atomic: one signup per invitation.
  UPDATE public.invitation_codes
  SET
    used = true,
    used_at = now(),
    used_by = NEW.id
  WHERE
    (
      upper(COALESCE(referral_code, '')) = v_code
      OR code = v_code
    )
    AND used = false
    AND expires_at > now()
    AND created_by IS DISTINCT FROM NEW.id
  RETURNING * INTO v_inv;

  IF FOUND THEN
    IF v_inv.created_by IS NOT NULL THEN
      INSERT INTO public.referral_attributions (
        invitee_id,
        inviter_id,
        invitation_id,
        referral_code
      )
      VALUES (
        NEW.id,
        v_inv.created_by,
        v_inv.id,
        COALESCE(v_inv.referral_code, v_inv.code)
      )
      ON CONFLICT (invitee_id) DO NOTHING;
    END IF;

    RETURN NEW;
  END IF;

  -- Stable per-user code.
  SELECT urc.user_id
  INTO v_referrer
  FROM public.user_referral_codes urc
  WHERE urc.referral_code = v_code;

  IF FOUND AND v_referrer <> NEW.id THEN
    INSERT INTO public.referral_attributions (
      invitee_id,
      inviter_id,
      invitation_id,
      referral_code
    )
    VALUES (
      NEW.id,
      v_referrer,
      NULL,
      v_code
    )
    ON CONFLICT (invitee_id) DO NOTHING;

    RETURN NEW;
  END IF;

  RAISE EXCEPTION
    'Invalid, expired, already used, or self-referral invitation code.'
    USING ERRCODE = '23514';
END;
$$;

REVOKE ALL ON FUNCTION
  private.redeem_invitation_code_on_signup()
FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 8. PHONE VERIFICATION TRIGGER: TRY TO CREDIT (ONBOARDING MAY STILL BE OPEN)
-- ============================================================================

CREATE OR REPLACE FUNCTION private.process_referral_reward()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.phone IS NULL OR NEW.phone_confirmed_at IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE'
     AND OLD.phone_confirmed_at IS NOT NULL
     AND OLD.phone = NEW.phone THEN
    RETURN NEW;
  END IF;

  PERFORM private.try_credit_referral(NEW.id);

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.process_referral_reward()
FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 9. ONBOARDING COMPLETION RPC
-- Called by the app at the terminal setup step (after sports + location).
-- Idempotent. Also tries to credit, in case phone verification came first.
-- ============================================================================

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

REVOKE ALL ON FUNCTION public.complete_onboarding()
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.complete_onboarding()
TO authenticated;

-- ============================================================================
-- 10. VERIFY CODE: ACCEPT STABLE USER CODES TOO
-- ============================================================================

CREATE OR REPLACE FUNCTION public.verify_referral_code(
  p_code TEXT
)
RETURNS TABLE (
  id UUID,
  referral_code VARCHAR,
  inviter_name TEXT,
  expires_at TIMESTAMPTZ,
  is_valid BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_code TEXT := upper(trim(COALESCE(p_code, '')));
BEGIN
  -- Per-invitation code (targeted or open).
  RETURN QUERY
  SELECT
    ic.id,
    COALESCE(ic.referral_code, ic.code)::VARCHAR,
    COALESCE(p.display_name, 'A Friend'),
    ic.expires_at,
    (NOT ic.used AND ic.expires_at > now())
  FROM public.invitation_codes ic
  LEFT JOIN public.profiles p
    ON p.id = ic.created_by
  WHERE
    upper(COALESCE(ic.referral_code, '')) = v_code
    OR ic.code = v_code
  LIMIT 1;

  IF FOUND THEN
    RETURN;
  END IF;

  -- Stable per-user code. No single expiry; validity = inviter is active.
  RETURN QUERY
  SELECT
    NULL::UUID,
    urc.referral_code::VARCHAR,
    COALESCE(p.display_name, 'A Friend'),
    NULL::TIMESTAMPTZ,
    (p.status = 'active')
  FROM public.user_referral_codes urc
  JOIN public.profiles p
    ON p.id = urc.user_id
  WHERE urc.referral_code = v_code
  LIMIT 1;
END;
$$;

REVOKE ALL ON FUNCTION public.verify_referral_code(TEXT)
FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.verify_referral_code(TEXT)
TO anon, authenticated;

-- ============================================================================
-- 11. DASHBOARD: STABLE CODE, SUCCESS COUNTS FROM ATTRIBUTIONS, BOTH ROLES
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_referral_dashboard()
RETURNS JSONB
LANGUAGE plpgsql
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

      rr.amount_npr AS reward_amount,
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
      rr.amount_npr,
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

  RETURN jsonb_build_object(
    'total_friends_invited', v_total,
    'successful_referrals', v_successful,
    'pending_referrals', v_pending_referrals,
    'pending_invitations', v_pending_invitations,

    'total_rewards_earned_npr',
      COALESCE(v_balance.total_earned_npr, 0.00),

    'current_balance_npr',
      COALESCE(v_balance.balance_npr, 0.00),

    'inviter_name', v_sender_name,
    'inviter_phone', v_user.phone,
    'active_referral_code', v_active_code,
    'default_message', v_default_message,
    'invitations', v_invitations,
    'reward_transactions', v_rewards,

    'onboarding_completed', EXISTS (
      SELECT 1 FROM public.user_onboarding_status uos WHERE uos.user_id = v_uid
    ),
    'my_referral', v_my_referral,
    'reward_rules', jsonb_build_object(
      'inviter_reward_npr', 5.00,
      'invitee_reward_npr', 5.00,
      'max_inviter_rewards', 50
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_referral_dashboard()
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.get_referral_dashboard()
TO authenticated;

-- ============================================================================
-- 12. SCHEMA CACHE RELOAD
-- ============================================================================

NOTIFY pgrst, 'reload schema';

COMMIT;

-- ============================================================================
-- END OF MIGRATION
-- ============================================================================

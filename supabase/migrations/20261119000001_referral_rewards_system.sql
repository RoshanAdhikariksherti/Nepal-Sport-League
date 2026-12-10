
-- ============================================================================
-- NSL: REFERRAL & REWARDS SYSTEM
-- Migration: 20261119000001_referral_rewards_system.sql
-- Reward: NPR 5 per eligible verified referral
-- ============================================================================

BEGIN;

-- ============================================================================
-- 1. INVITATION TABLE EXTENSION
-- ============================================================================

ALTER TABLE public.invitation_codes
  ADD COLUMN IF NOT EXISTS referral_code VARCHAR(16);

CREATE UNIQUE INDEX IF NOT EXISTS
  idx_invitation_codes_referral_code_unique
ON public.invitation_codes (referral_code)
WHERE referral_code IS NOT NULL;

-- Creators can see their own invitations.
DROP POLICY IF EXISTS invitation_codes_read
  ON public.invitation_codes;

CREATE POLICY invitation_codes_read
ON public.invitation_codes
FOR SELECT
TO authenticated
USING (
  created_by = auth.uid()
  OR used_by = auth.uid()
  OR sender_phone IN (
    SELECT phone FROM auth.users WHERE id = auth.uid()
  )
  OR sender_phone = auth.uid()::text
  OR sender_phone IN (
    SELECT phone_e164
    FROM public.user_verified_phones
    WHERE user_id = auth.uid()
  )
  OR recipient_phone IN (
    SELECT phone FROM auth.users WHERE id = auth.uid()
  )
  OR recipient_phone IN (
    SELECT phone_e164
    FROM public.user_verified_phones
    WHERE user_id = auth.uid()
  )
  OR private.is_platform_admin()
);

-- Direct authenticated INSERT is disabled.
-- Invitation creation must go through the SECURITY DEFINER RPC.
DROP POLICY IF EXISTS invitation_codes_insert
  ON public.invitation_codes;

REVOKE INSERT ON public.invitation_codes
FROM authenticated;

REVOKE INSERT (
  code,
  sender_phone,
  recipient_phone,
  recipient_name,
  expires_at,
  used,
  created_by,
  referral_code
)
ON public.invitation_codes
FROM authenticated;

-- ============================================================================
-- 2. REWARD LEDGER
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.referral_rewards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

  inviter_id UUID NOT NULL
    REFERENCES public.profiles(id) ON DELETE RESTRICT,

  referred_user_id UUID NOT NULL
    REFERENCES public.profiles(id) ON DELETE RESTRICT,

  invitation_id UUID NOT NULL
    REFERENCES public.invitation_codes(id) ON DELETE RESTRICT,

  referral_code VARCHAR(16) NOT NULL,

  amount_npr NUMERIC(10,2) NOT NULL DEFAULT 5.00
    CHECK (amount_npr > 0),

  status TEXT NOT NULL DEFAULT 'credited'
    CHECK (status IN ('credited', 'reversed')),

  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT referral_rewards_invitation_unique
    UNIQUE (invitation_id),

  CONSTRAINT referral_rewards_referred_unique
    UNIQUE (referred_user_id),

  CONSTRAINT referral_rewards_no_self_reward
    CHECK (inviter_id <> referred_user_id)
);

CREATE INDEX IF NOT EXISTS idx_referral_rewards_inviter
ON public.referral_rewards(inviter_id);

CREATE INDEX IF NOT EXISTS idx_referral_rewards_referred
ON public.referral_rewards(referred_user_id);

CREATE INDEX IF NOT EXISTS idx_referral_rewards_created_at
ON public.referral_rewards(created_at DESC);

ALTER TABLE public.referral_rewards ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.referral_rewards
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.referral_rewards
TO authenticated;

DROP POLICY IF EXISTS referral_rewards_read_own
ON public.referral_rewards;

CREATE POLICY referral_rewards_read_own
ON public.referral_rewards
FOR SELECT TO authenticated
USING (
  inviter_id = auth.uid()
  OR referred_user_id = auth.uid()
  OR private.is_platform_admin()
);

-- ============================================================================
-- 3. USER REWARD BALANCES
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.user_reward_balances (
  user_id UUID PRIMARY KEY
    REFERENCES public.profiles(id) ON DELETE RESTRICT,

  balance_npr NUMERIC(10,2) NOT NULL DEFAULT 0
    CHECK (balance_npr >= 0),

  total_earned_npr NUMERIC(10,2) NOT NULL DEFAULT 0
    CHECK (total_earned_npr >= 0),

  total_referrals INTEGER NOT NULL DEFAULT 0
    CHECK (total_referrals >= 0),

  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.user_reward_balances ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.user_reward_balances
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.user_reward_balances
TO authenticated;

DROP POLICY IF EXISTS user_reward_balances_read_own
ON public.user_reward_balances;

CREATE POLICY user_reward_balances_read_own
ON public.user_reward_balances
FOR SELECT TO authenticated
USING (
  user_id = auth.uid()
  OR private.is_platform_admin()
);

-- ============================================================================
-- 4. REFERRAL CODE GENERATOR
-- ============================================================================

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
    ) THEN
      RETURN v_code;
    END IF;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION private.generate_referral_code()
FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 5. SIX-DIGIT INVITATION CODE GENERATOR
-- ============================================================================

CREATE OR REPLACE FUNCTION private.generate_numeric_code()
RETURNS TEXT
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_code TEXT;
  v_bytes BYTEA;
  v_num BIGINT;
  v_attempts INTEGER := 0;
BEGIN
  LOOP
    v_attempts := v_attempts + 1;

    IF v_attempts > 100 THEN
      RAISE EXCEPTION 'Unable to generate unique invitation code';
    END IF;

    v_bytes := extensions.gen_random_bytes(4);

    v_num :=
      (
        (
          get_byte(v_bytes, 0)::BIGINT * 16777216
          + get_byte(v_bytes, 1)::BIGINT * 65536
          + get_byte(v_bytes, 2)::BIGINT * 256
          + get_byte(v_bytes, 3)::BIGINT
        ) % 900000
      );

    v_code := (100000 + v_num)::TEXT;

    IF NOT EXISTS (
      SELECT 1
      FROM public.invitation_codes
      WHERE code = v_code
    ) THEN
      RETURN v_code;
    END IF;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION private.generate_numeric_code()
FROM PUBLIC, anon, authenticated;

-- ============================================================================
-- 6. CREATE REFERRAL INVITATION RPC
-- ============================================================================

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

REVOKE ALL ON FUNCTION
  public.create_referral_invitation(TEXT, TEXT)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION
  public.create_referral_invitation(TEXT, TEXT)
TO authenticated;

-- ============================================================================
-- 7. VERIFY REFERRAL CODE RPC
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
END;
$$;

REVOKE ALL ON FUNCTION public.verify_referral_code(TEXT)
FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.verify_referral_code(TEXT)
TO anon, authenticated;

-- ============================================================================
-- 8. UPGRADE EXISTING INVITATION VERIFICATION RPC
-- ============================================================================

CREATE OR REPLACE FUNCTION public.verify_invitation_code(
  p_code TEXT
)
RETURNS TABLE (
  id UUID,
  code VARCHAR,
  recipient_name VARCHAR,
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
  RETURN QUERY
  SELECT
    ic.id,
    COALESCE(ic.referral_code, ic.code)::VARCHAR,
    ic.recipient_name,
    ic.expires_at,
    (NOT ic.used AND ic.expires_at > now())
  FROM public.invitation_codes ic
  WHERE
    upper(COALESCE(ic.referral_code, '')) = v_code
    OR ic.code = v_code
  LIMIT 1;
END;
$$;

REVOKE ALL ON FUNCTION public.verify_invitation_code(TEXT)
FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.verify_invitation_code(TEXT)
TO anon, authenticated;

-- ============================================================================
-- 9. ATOMIC SIGNUP INVITATION REDEMPTION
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
BEGIN
  IF v_code IS NULL THEN
    RETURN NEW;
  END IF;

  -- Atomic UPDATE: only one signup can redeem this invitation.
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

  IF NOT FOUND THEN
    RAISE EXCEPTION
      'Invalid, expired, already used, or self-referral invitation code.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION
  private.redeem_invitation_code_on_signup()
FROM PUBLIC, anon, authenticated;



-- ============================================================================
-- 10. PROCESS REFERRAL REWARD AFTER PHONE VERIFICATION
-- ============================================================================

CREATE OR REPLACE FUNCTION private.process_referral_reward()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_phone_norm TEXT;
  v_inv public.invitation_codes%ROWTYPE;
  v_inviter UUID;
  v_reward_id UUID;
  v_meta_code TEXT;
BEGIN
  IF NEW.phone IS NULL OR NEW.phone_confirmed_at IS NULL THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.phone_confirmed_at IS NOT NULL
       AND OLD.phone = NEW.phone THEN
      RETURN NEW;
    END IF;
  END IF;

  v_phone_norm := private.norm_phone(NEW.phone);

  IF v_phone_norm IS NULL THEN
    RETURN NEW;
  END IF;

  -- Find the invitation already redeemed during signup.
  SELECT * INTO v_inv
  FROM public.invitation_codes
  WHERE used_by = NEW.id
  ORDER BY used_at DESC NULLS LAST, created_at DESC
  LIMIT 1;

  -- Fallback for accounts whose signup metadata was not redeemed.
  IF v_inv.id IS NULL THEN
    v_meta_code := NULLIF(
      upper(btrim(NEW.raw_user_meta_data ->> 'invitation_code')),
      ''
    );

    IF v_meta_code IS NOT NULL THEN
      UPDATE public.invitation_codes
      SET
        used = true,
        used_at = now(),
        used_by = NEW.id
      WHERE
        (
          upper(COALESCE(referral_code, '')) = v_meta_code
          OR code = v_meta_code
        )
        AND used = false
        AND expires_at > now()
        AND created_by IS DISTINCT FROM NEW.id
      RETURNING * INTO v_inv;
    END IF;
  END IF;

  IF v_inv.id IS NULL THEN
    RETURN NEW;
  END IF;

  v_inviter := v_inv.created_by;

  IF v_inviter IS NULL OR v_inviter = NEW.id THEN
    RETURN NEW;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = v_inviter
      AND status = 'active'
  ) THEN
    RETURN NEW;
  END IF;

  -- The invited phone must match the recipient phone.
  IF v_inv.recipient_phone IS NOT NULL
     AND length(trim(v_inv.recipient_phone)) > 0
     AND private.norm_phone(v_inv.recipient_phone)
         IS DISTINCT FROM v_phone_norm THEN

    UPDATE public.invitation_codes
    SET
      used = false,
      used_at = NULL,
      used_by = NULL
    WHERE id = v_inv.id
      AND used_by = NEW.id;

    RETURN NEW;
  END IF;

  -- Prevent duplicate phone rewards.
  IF EXISTS (
    SELECT 1
    FROM public.referral_rewards rr
    JOIN auth.users au
      ON au.id = rr.referred_user_id
    WHERE private.norm_phone(au.phone) = v_phone_norm
      AND rr.referred_user_id <> NEW.id
  ) THEN
    RETURN NEW;
  END IF;

  -- Serialize rewards for this inviter.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_inviter::TEXT, 0)
  );

  IF EXISTS (
    SELECT 1
    FROM public.referral_rewards
    WHERE referred_user_id = NEW.id
       OR invitation_id = v_inv.id
  ) THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.referral_rewards (
    inviter_id,
    referred_user_id,
    invitation_id,
    referral_code,
    amount_npr,
    status,
    metadata
  )
  VALUES (
    v_inviter,
    NEW.id,
    v_inv.id,
    COALESCE(v_inv.referral_code, v_inv.code),
    5.00,
    'credited',
    jsonb_build_object(
      'referred_phone_norm', v_phone_norm,
      'credited_at', now()
    )
  )
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_reward_id;

  IF v_reward_id IS NOT NULL THEN
    INSERT INTO public.user_reward_balances (
      user_id,
      balance_npr,
      total_earned_npr,
      total_referrals,
      updated_at
    )
    VALUES (
      v_inviter,
      5.00,
      5.00,
      1,
      now()
    )
    ON CONFLICT (user_id)
    DO UPDATE SET
      balance_npr =
        public.user_reward_balances.balance_npr + 5.00,

      total_earned_npr =
        public.user_reward_balances.total_earned_npr + 5.00,

      total_referrals =
        public.user_reward_balances.total_referrals + 1,

      updated_at = now();

    PERFORM private.notify(
      v_inviter,
      'referral_reward',
      'Referral Reward Earned!',
      'Your invited friend has joined and verified their phone. You earned NPR 5.00!',
      jsonb_build_object(
        'amount_npr', 5.00,
        'reward_id', v_reward_id,
        'referral_code', COALESCE(v_inv.referral_code, v_inv.code)
      )
    );
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.process_referral_reward()
FROM PUBLIC, anon, authenticated;

CREATE TRIGGER on_phone_verified_process_referral
AFTER INSERT OR UPDATE OF phone, phone_confirmed_at
ON auth.users
FOR EACH ROW
EXECUTE FUNCTION private.process_referral_reward();

-- ============================================================================
-- 11. REFERRAL DASHBOARD RPC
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
  v_pending INTEGER;

  v_invitations JSONB;
  v_rewards JSONB;

  v_active_code TEXT;
  v_numeric_code TEXT;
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

  SELECT count(*)::INTEGER INTO v_total
  FROM public.invitation_codes
  WHERE created_by = v_uid;

  SELECT count(*)::INTEGER INTO v_successful
  FROM public.referral_rewards
  WHERE inviter_id = v_uid
    AND status = 'credited';

  SELECT count(*)::INTEGER INTO v_pending
  FROM public.invitation_codes
  WHERE created_by = v_uid
    AND used = false
    AND expires_at > now();

  -- Serialize dashboard code generation.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_uid::TEXT || ':dashboard', 0)
  );

  SELECT referral_code INTO v_active_code
  FROM public.invitation_codes
  WHERE created_by = v_uid
    AND referral_code IS NOT NULL
    AND used = false
    AND expires_at > now()
  ORDER BY created_at DESC
  LIMIT 1;

  IF v_active_code IS NULL THEN
    v_active_code := private.generate_referral_code();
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
      v_active_code,
      COALESCE(v_user.phone, v_uid::TEXT),
      '',
      'Friend',
      now() + interval '7 days',
      false,
      v_uid
    );
  END IF;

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

    WHERE ic.created_by = v_uid
    ORDER BY ic.created_at DESC
    LIMIT 20
  ) inv_row;

  SELECT COALESCE(jsonb_agg(rew_row), '[]'::jsonb)
  INTO v_rewards
  FROM (
    SELECT
      rr.id,
      rr.amount_npr,
      rr.referral_code,
      rr.status,
      rr.created_at,
      COALESCE(p.display_name, 'New Player') AS referred_user_name

    FROM public.referral_rewards rr
    LEFT JOIN public.profiles p
      ON p.id = rr.referred_user_id

    WHERE rr.inviter_id = v_uid
    ORDER BY rr.created_at DESC
    LIMIT 20
  ) rew_row;

  RETURN jsonb_build_object(
    'total_friends_invited', v_total,
    'successful_referrals', v_successful,
    'pending_invitations', v_pending,

    'total_rewards_earned_npr',
      COALESCE(v_balance.total_earned_npr, 0.00),

    'current_balance_npr',
      COALESCE(v_balance.balance_npr, 0.00),

    'inviter_name', v_sender_name,
    'inviter_phone', v_user.phone,
    'active_referral_code', v_active_code,
    'default_message', v_default_message,
    'invitations', v_invitations,
    'reward_transactions', v_rewards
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

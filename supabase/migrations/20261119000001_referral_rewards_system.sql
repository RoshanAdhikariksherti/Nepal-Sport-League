-- NSL - Referral & Rewards System
-- Implements complete Invite Friends & Earn Rewards (NPR 5) workflow.
-- Includes:
--   1. referral_code column on invitation_codes (format: NSL-XXXX-XXXX)
--   2. referral_rewards (immutable ledger of all referral bonuses)
--   3. user_reward_balances (user reward balance & summary)
--   4. create_referral_invitation RPC (rate limited, fraud checks, unique codes)
--   5. verify_referral_code RPC (accessible to anon & authenticated)
--   6. get_referral_dashboard RPC (stats, history, default message)
--   7. Server-side triggers for signup code redemption and phone OTP reward payout

-- -----------------------------------------------------------------------------
-- 1. Extend invitation_codes with referral_code column
-- -----------------------------------------------------------------------------
ALTER TABLE public.invitation_codes
  ADD COLUMN IF NOT EXISTS referral_code VARCHAR(16) UNIQUE;

CREATE INDEX IF NOT EXISTS idx_invitation_codes_referral_code
  ON public.invitation_codes (referral_code);

-- Update RLS policies on invitation_codes so created_by can always see their invitations
DROP POLICY IF EXISTS invitation_codes_read ON public.invitation_codes;
CREATE POLICY invitation_codes_read ON public.invitation_codes
  FOR SELECT TO authenticated
  USING (
    created_by = auth.uid()
    OR used_by = auth.uid()
    OR sender_phone IN (SELECT phone FROM auth.users WHERE id = auth.uid())
    OR sender_phone = auth.uid()::text
    OR sender_phone IN (SELECT phone_e164 FROM public.user_verified_phones WHERE user_id = auth.uid())
    OR recipient_phone IN (SELECT phone FROM auth.users WHERE id = auth.uid())
    OR recipient_phone IN (SELECT phone_e164 FROM public.user_verified_phones WHERE user_id = auth.uid())
    OR private.is_platform_admin()
  );

GRANT INSERT (
  code,
  referral_code,
  sender_phone,
  recipient_phone,
  recipient_name,
  expires_at,
  used,
  created_by
) ON public.invitation_codes TO authenticated;

-- -----------------------------------------------------------------------------
-- 2. Immutable Reward Ledger (referral_rewards)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.referral_rewards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  inviter_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  referred_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  invitation_id UUID NOT NULL REFERENCES public.invitation_codes(id) ON DELETE CASCADE,
  referral_code VARCHAR(16) NOT NULL,
  amount_npr NUMERIC(10,2) NOT NULL DEFAULT 5.00 CHECK (amount_npr > 0),
  status TEXT NOT NULL DEFAULT 'credited' CHECK (status IN ('credited', 'reversed')),
  metadata JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT referral_rewards_invitation_unique UNIQUE (invitation_id),
  CONSTRAINT referral_rewards_referred_unique UNIQUE (referred_user_id),
  CONSTRAINT referral_rewards_no_self_reward CHECK (inviter_id <> referred_user_id)
);

CREATE INDEX IF NOT EXISTS idx_referral_rewards_inviter ON public.referral_rewards(inviter_id);
CREATE INDEX IF NOT EXISTS idx_referral_rewards_referred ON public.referral_rewards(referred_user_id);
CREATE INDEX IF NOT EXISTS idx_referral_rewards_created_at ON public.referral_rewards(created_at DESC);

ALTER TABLE public.referral_rewards ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.referral_rewards FROM public, anon, authenticated;
GRANT SELECT ON TABLE public.referral_rewards TO authenticated;

DROP POLICY IF EXISTS referral_rewards_read_own ON public.referral_rewards;
CREATE POLICY referral_rewards_read_own ON public.referral_rewards
  FOR SELECT TO authenticated
  USING (
    inviter_id = auth.uid()
    OR referred_user_id = auth.uid()
    OR private.is_platform_admin()
  );

-- -----------------------------------------------------------------------------
-- 3. User Reward Balances (user_reward_balances)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_reward_balances (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  balance_npr NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (balance_npr >= 0),
  total_earned_npr NUMERIC(10,2) NOT NULL DEFAULT 0.00 CHECK (total_earned_npr >= 0),
  total_referrals INTEGER NOT NULL DEFAULT 0 CHECK (total_referrals >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.user_reward_balances ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.user_reward_balances FROM public, anon, authenticated;
GRANT SELECT ON TABLE public.user_reward_balances TO authenticated;

DROP POLICY IF EXISTS user_reward_balances_read_own ON public.user_reward_balances;
CREATE POLICY user_reward_balances_read_own ON public.user_reward_balances
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR private.is_platform_admin()
  );

-- -----------------------------------------------------------------------------
-- 4. Code Generation Helper (NSL-XXXX-XXXX)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.generate_referral_code()
RETURNS text
LANGUAGE plpgsql
VOLATILE
SET search_path = ''
AS $$
DECLARE
  v_chars text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  v_code text;
  v_bytes bytea;
  v_idx int;
  v_exists boolean;
  v_attempts int := 0;
BEGIN
  LOOP
    v_attempts := v_attempts + 1;
    IF v_attempts > 50 THEN
      -- Fallback to md5 random uuid if too many collisions
      RETURN 'NSL-' || upper(substr(md5(gen_random_uuid()::text), 1, 4)) || '-' || upper(substr(md5(gen_random_uuid()::text), 5, 4));
    END IF;

    v_bytes := gen_random_bytes(8);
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

    SELECT EXISTS (SELECT 1 FROM public.invitation_codes WHERE referral_code = v_code) INTO v_exists;
    IF NOT v_exists THEN
      RETURN v_code;
    END IF;
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION private.generate_referral_code() FROM public, anon, authenticated;

-- Helper to generate 6-digit companion code
CREATE OR REPLACE FUNCTION private.generate_numeric_code()
RETURNS text
LANGUAGE plpgsql
VOLATILE
SET search_path = ''
AS $$
DECLARE
  v_code text;
  v_bytes bytea;
  v_num bigint;
  v_exists boolean;
  v_attempts int := 0;
BEGIN
  LOOP
    v_attempts := v_attempts + 1;
    v_bytes := gen_random_bytes(4);
    v_num := ((get_byte(v_bytes, 0) << 24) | (get_byte(v_bytes, 1) << 16) | (get_byte(v_bytes, 2) << 8) | get_byte(v_bytes, 3)) & 2147483647;
    v_code := (100000 + (v_num % 900000))::text;
    SELECT EXISTS (SELECT 1 FROM public.invitation_codes WHERE code = v_code) INTO v_exists;
    IF NOT v_exists OR v_attempts > 50 THEN
      RETURN v_code;
    END IF;
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION private.generate_numeric_code() FROM public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5. RPC: create_referral_invitation
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_referral_invitation(
  p_recipient_phone TEXT,
  p_recipient_name TEXT DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user();
  v_user auth.users%rowtype;
  v_profile public.profiles%rowtype;
  v_norm_recipient text;
  v_norm_sender text;
  v_referral_code text;
  v_num_code text;
  v_inv_id uuid;
  v_expires_at timestamptz := now() + interval '7 days';
  v_sender_name text;
  v_existing_inv record;
BEGIN
  -- Rate limit: max 25 referral invitations per 24 hours per user
  PERFORM private.rate_limit('referral_invite', 25, interval '1 day');

  SELECT * INTO v_user FROM auth.users WHERE id = v_uid;
  SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid;

  v_norm_recipient := private.norm_phone(p_recipient_phone);
  IF v_norm_recipient IS NULL THEN
    PERFORM private.fail('invalid_phone', 400);
  END IF;

  -- Self-referral prevention: verify recipient phone is not inviter's phone
  v_norm_sender := private.norm_phone(v_user.phone);
  IF v_norm_sender IS NOT NULL AND v_norm_sender = v_norm_recipient THEN
    PERFORM private.fail('self_invitation_forbidden', 400);
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.user_verified_phones
    WHERE user_id = v_uid AND phone_e164 = '+' || v_norm_recipient
  ) THEN
    PERFORM private.fail('self_invitation_forbidden', 400);
  END IF;

  v_sender_name := coalesce(
    v_profile.display_name,
    v_user.raw_user_meta_data ->> 'display_name',
    v_user.raw_user_meta_data ->> 'full_name',
    'A Friend'
  );

  -- Check if there is already an active, unused invitation for this recipient phone by this inviter
  SELECT * INTO v_existing_inv
    FROM public.invitation_codes
   WHERE created_by = v_uid
     AND private.norm_phone(recipient_phone) = v_norm_recipient
     AND used = false
     AND expires_at > now()
   ORDER BY created_at DESC
   LIMIT 1;

  IF v_existing_inv.id IS NOT NULL AND v_existing_inv.referral_code IS NOT NULL THEN
    -- Reuse existing active referral invitation
    RETURN jsonb_build_object(
      'id', v_existing_inv.id,
      'referral_code', v_existing_inv.referral_code,
      'code', v_existing_inv.code,
      'recipient_phone', '+' || v_norm_recipient,
      'recipient_name', coalesce(p_recipient_name, v_existing_inv.recipient_name, 'Friend'),
      'expires_at', v_existing_inv.expires_at,
      'inviter_name', v_sender_name,
      'is_existing', true
    );
  END IF;

  v_referral_code := private.generate_referral_code();
  v_num_code := private.generate_numeric_code();

  INSERT INTO public.invitation_codes (
    code,
    referral_code,
    sender_phone,
    recipient_phone,
    recipient_name,
    expires_at,
    used,
    created_by
  ) VALUES (
    v_num_code,
    v_referral_code,
    coalesce(v_user.phone, v_uid::text),
    '+' || v_norm_recipient,
    coalesce(nullif(trim(p_recipient_name), ''), 'Friend'),
    v_expires_at,
    false,
    v_uid
  ) RETURNING id INTO v_inv_id;

  RETURN jsonb_build_object(
    'id', v_inv_id,
    'referral_code', v_referral_code,
    'code', v_num_code,
    'recipient_phone', '+' || v_norm_recipient,
    'recipient_name', coalesce(nullif(trim(p_recipient_name), ''), 'Friend'),
    'expires_at', v_expires_at,
    'inviter_name', v_sender_name,
    'is_existing', false
  );
END;
$$;
REVOKE ALL ON FUNCTION public.create_referral_invitation(TEXT, TEXT) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.create_referral_invitation(TEXT, TEXT) TO authenticated;

-- -----------------------------------------------------------------------------
-- 6. RPC: verify_referral_code and verify_invitation_code
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.verify_referral_code(p_code TEXT)
RETURNS TABLE (
  id uuid,
  referral_code varchar,
  inviter_name text,
  expires_at timestamptz,
  is_valid boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_code text := upper(trim(coalesce(p_code, '')));
BEGIN
  RETURN QUERY
  SELECT
    ic.id,
    coalesce(ic.referral_code, ic.code) AS referral_code,
    coalesce(p.display_name, 'A Friend') AS inviter_name,
    ic.expires_at,
    (NOT ic.used AND ic.expires_at > now()) AS is_valid
  FROM public.invitation_codes ic
  LEFT JOIN public.profiles p ON p.id = ic.created_by
  WHERE (upper(ic.referral_code) = v_code OR ic.code = v_code)
  LIMIT 1;
END;
$$;
REVOKE ALL ON FUNCTION public.verify_referral_code(TEXT) FROM public;
GRANT EXECUTE ON FUNCTION public.verify_referral_code(TEXT) TO anon, authenticated;

-- Upgrade verify_invitation_code to also accept referral_code format
CREATE OR REPLACE FUNCTION public.verify_invitation_code(p_code text)
RETURNS TABLE (
  id uuid,
  code varchar,
  recipient_name varchar,
  expires_at timestamptz,
  is_valid boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_code text := upper(trim(coalesce(p_code, '')));
BEGIN
  RETURN QUERY
  SELECT ic.id, coalesce(ic.referral_code, ic.code) AS code, ic.recipient_name, ic.expires_at,
         (NOT ic.used AND ic.expires_at > now()) AS is_valid
    FROM public.invitation_codes ic
   WHERE (upper(ic.referral_code) = v_code OR ic.code = v_code)
   LIMIT 1;
END;
$$;
REVOKE ALL ON FUNCTION public.verify_invitation_code(text) FROM public;
GRANT EXECUTE ON FUNCTION public.verify_invitation_code(text) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 7. Update Signup Trigger: redeem_invitation_code_on_signup
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.redeem_invitation_code_on_signup()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_code text := nullif(upper(btrim(NEW.raw_user_meta_data ->> 'invitation_code')), '');
  v_inv public.invitation_codes%rowtype;
BEGIN
  IF v_code IS NULL THEN
    RETURN NEW;
  END IF;

  -- Look up matching invitation (by referral_code or legacy code)
  SELECT * INTO v_inv
    FROM public.invitation_codes
   WHERE (upper(referral_code) = v_code OR code = v_code)
     AND used = false
     AND expires_at > now()
   LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid, expired, or already used invitation code.'
      USING ERRCODE = '23514';
  END IF;

  -- Prevent self-referral redemption
  IF v_inv.created_by = NEW.id THEN
    RAISE EXCEPTION 'You cannot redeem your own invitation code.'
      USING ERRCODE = '23514';
  END IF;

  -- Mark invitation as redeemed by the new user
  UPDATE public.invitation_codes
     SET used = true,
         used_at = now(),
         used_by = NEW.id
   WHERE id = v_inv.id
     AND used = false;

  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.redeem_invitation_code_on_signup() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_redeem_invitation_code ON auth.users;
CREATE TRIGGER on_auth_user_redeem_invitation_code
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION private.redeem_invitation_code_on_signup();

-- -----------------------------------------------------------------------------
-- 8. Reward Processing on Phone OTP Verification
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.process_referral_reward()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_phone_norm text;
  v_inv public.invitation_codes%rowtype;
  v_inviter_id uuid;
  v_reward_id uuid;
  v_meta_code text;
BEGIN
  -- Rewards are only triggered when the user's phone is confirmed
  IF NEW.phone IS NULL OR NEW.phone_confirmed_at IS NULL THEN
    RETURN NEW;
  END IF;

  -- On UPDATE, only proceed if phone_confirmed_at just became non-null
  -- or if phone changed to a newly confirmed phone
  IF TG_OP = 'UPDATE' THEN
    IF OLD.phone_confirmed_at IS NOT NULL AND OLD.phone = NEW.phone THEN
      RETURN NEW;
    END IF;
  END IF;

  v_phone_norm := private.norm_phone(NEW.phone);
  IF v_phone_norm IS NULL THEN
    RETURN NEW;
  END IF;

  -- 1. Find the invitation redeemed by this user
  SELECT * INTO v_inv
    FROM public.invitation_codes
   WHERE used_by = NEW.id
   ORDER BY used_at DESC NULLS LAST, created_at DESC
   LIMIT 1;

  -- If not linked by used_by yet, check raw_user_meta_data
  IF v_inv.id IS NULL THEN
    v_meta_code := nullif(upper(btrim(NEW.raw_user_meta_data ->> 'invitation_code')), '');
    IF v_meta_code IS NOT NULL THEN
      SELECT * INTO v_inv
        FROM public.invitation_codes
       WHERE (upper(referral_code) = v_meta_code OR code = v_meta_code)
         AND (used_by IS NULL OR used_by = NEW.id)
       ORDER BY created_at DESC
       LIMIT 1;

      IF v_inv.id IS NOT NULL AND NOT v_inv.used THEN
        UPDATE public.invitation_codes
           SET used = true, used_at = now(), used_by = NEW.id
         WHERE id = v_inv.id AND used = false;
      END IF;
    END IF;
  END IF;

  -- No invitation redeemed by this user -> no reward
  IF v_inv.id IS NULL THEN
    RETURN NEW;
  END IF;

  v_inviter_id := v_inv.created_by;
  IF v_inviter_id IS NULL OR v_inviter_id = NEW.id THEN
    RETURN NEW;
  END IF;

  -- Verify inviter profile exists and is active
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = v_inviter_id AND status = 'active') THEN
    RETURN NEW;
  END IF;

  -- FRAUD CHECK 1: Exactly one referral reward per referred user
  IF EXISTS (SELECT 1 FROM public.referral_rewards WHERE referred_user_id = NEW.id) THEN
    RETURN NEW;
  END IF;

  -- FRAUD CHECK 2: Exactly one reward per invitation
  IF EXISTS (SELECT 1 FROM public.referral_rewards WHERE invitation_id = v_inv.id) THEN
    RETURN NEW;
  END IF;

  -- FRAUD CHECK 3: Prevent duplicate rewards for the same verified phone number across different accounts
  IF EXISTS (
    SELECT 1 FROM public.referral_rewards rr
    JOIN auth.users au ON au.id = rr.referred_user_id
    WHERE private.norm_phone(au.phone) = v_phone_norm
      AND rr.referred_user_id <> NEW.id
  ) THEN
    RETURN NEW;
  END IF;

  -- FRAUD CHECK 4: Ensure the verified phone belongs to the invited phone number (if recipient_phone was provided)
  IF v_inv.recipient_phone IS NOT NULL AND length(trim(v_inv.recipient_phone)) > 0 THEN
    IF private.norm_phone(v_inv.recipient_phone) IS DISTINCT FROM v_phone_norm THEN
      -- If the user verified a completely different phone number than the invited one, do not auto-award
      RETURN NEW;
    END IF;
  END IF;

  -- Atomic advisory lock per inviter to prevent concurrent race condition payouts
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_inviter_id::text, 0));

  -- Re-check under lock
  IF EXISTS (SELECT 1 FROM public.referral_rewards WHERE referred_user_id = NEW.id) THEN
    RETURN NEW;
  END IF;

  IF EXISTS (SELECT 1 FROM public.referral_rewards WHERE invitation_id = v_inv.id) THEN
    RETURN NEW;
  END IF;

  -- Credit NPR 5 to the inviter in the immutable ledger
  INSERT INTO public.referral_rewards (
    inviter_id,
    referred_user_id,
    invitation_id,
    referral_code,
    amount_npr,
    status,
    metadata
  ) VALUES (
    v_inviter_id,
    NEW.id,
    v_inv.id,
    coalesce(v_inv.referral_code, v_inv.code),
    5.00,
    'credited',
    jsonb_build_object(
      'referred_phone_norm', v_phone_norm,
      'credited_at', now()
    )
  )
  ON CONFLICT (invitation_id) DO NOTHING
  RETURNING id INTO v_reward_id;

  -- If inserted successfully, update the inviter's reward balance
  IF v_reward_id IS NOT NULL THEN
    INSERT INTO public.user_reward_balances (
      user_id,
      balance_npr,
      total_earned_npr,
      total_referrals,
      updated_at
    ) VALUES (
      v_inviter_id,
      5.00,
      5.00,
      1,
      now()
    )
    ON CONFLICT (user_id) DO UPDATE SET
      balance_npr = public.user_reward_balances.balance_npr + 5.00,
      total_earned_npr = public.user_reward_balances.total_earned_npr + 5.00,
      total_referrals = public.user_reward_balances.total_referrals + 1,
      updated_at = now();

    -- Notify the inviter
    PERFORM private.notify(
      v_inviter_id,
      'referral_reward',
      'Referral Reward Earned!',
      'Your invited friend has joined and verified their phone. You earned NPR 5.00!',
      jsonb_build_object(
        'amount_npr', 5.00,
        'reward_id', v_reward_id,
        'referral_code', coalesce(v_inv.referral_code, v_inv.code)
      )
    );
  END IF;

  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.process_referral_reward() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS on_phone_verified_process_referral ON auth.users;
CREATE TRIGGER on_phone_verified_process_referral
  AFTER INSERT OR UPDATE OF phone, phone_confirmed_at ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION private.process_referral_reward();

-- -----------------------------------------------------------------------------
-- 9. RPC: get_referral_dashboard
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_referral_dashboard()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user();
  v_profile public.profiles%rowtype;
  v_user auth.users%rowtype;
  v_balance public.user_reward_balances%rowtype;
  v_total_invited integer;
  v_successful integer;
  v_pending integer;
  v_invitations jsonb;
  v_rewards jsonb;
  v_active_code text;
  v_num_code text;
  v_sender_name text;
  v_default_message text;
BEGIN
  SELECT * INTO v_profile FROM public.profiles WHERE id = v_uid;
  SELECT * INTO v_user FROM auth.users WHERE id = v_uid;
  SELECT * INTO v_balance FROM public.user_reward_balances WHERE user_id = v_uid;

  v_sender_name := coalesce(
    v_profile.display_name,
    v_user.raw_user_meta_data ->> 'display_name',
    'Player'
  );

  -- Count total invitations sent by this user
  SELECT count(*)::integer INTO v_total_invited
    FROM public.invitation_codes
   WHERE created_by = v_uid;

  -- Count successful rewarded referrals
  SELECT count(*)::integer INTO v_successful
    FROM public.referral_rewards
   WHERE inviter_id = v_uid AND status = 'credited';

  -- Count pending invitations
  SELECT count(*)::integer INTO v_pending
    FROM public.invitation_codes
   WHERE created_by = v_uid
     AND used = false
     AND expires_at > now();

  -- Get active referral code (latest unused, unexpired) or generate one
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
    v_num_code := private.generate_numeric_code();

    INSERT INTO public.invitation_codes (
      code,
      referral_code,
      sender_phone,
      recipient_phone,
      recipient_name,
      expires_at,
      used,
      created_by
    ) VALUES (
      v_num_code,
      v_active_code,
      coalesce(v_user.phone, v_uid::text),
      '',
      'Friend',
      now() + interval '7 days',
      false,
      v_uid
    );
  END IF;

  v_default_message := 'Namaste! ' || v_sender_name || ' has invited you to Nepal Sport League. ' ||
    'Use referral code ' || v_active_code || ' during signup. ' ||
    'Join tournaments, find matches, and play sports across Nepal!';

  -- Recent invitations (last 20)
  SELECT coalesce(jsonb_agg(inv_row), '[]'::jsonb) INTO v_invitations
  FROM (
    SELECT
      ic.id,
      coalesce(ic.referral_code, ic.code) AS referral_code,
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
      rr.amount_npr AS reward_amount,
      ic.created_at,
      ic.expires_at
    FROM public.invitation_codes ic
    LEFT JOIN public.referral_rewards rr ON rr.invitation_id = ic.id
    WHERE ic.created_by = v_uid
    ORDER BY ic.created_at DESC
    LIMIT 20
  ) inv_row;

  -- Recent rewards (last 20)
  SELECT coalesce(jsonb_agg(rew_row), '[]'::jsonb) INTO v_rewards
  FROM (
    SELECT
      rr.id,
      rr.amount_npr,
      rr.referral_code,
      rr.status,
      rr.created_at,
      coalesce(p.display_name, 'New Player') AS referred_user_name
    FROM public.referral_rewards rr
    LEFT JOIN public.profiles p ON p.id = rr.referred_user_id
    WHERE rr.inviter_id = v_uid
    ORDER BY rr.created_at DESC
    LIMIT 20
  ) rew_row;

  RETURN jsonb_build_object(
    'total_friends_invited', v_total_invited,
    'successful_referrals', v_successful,
    'pending_invitations', v_pending,
    'total_rewards_earned_npr', coalesce(v_balance.total_earned_npr, 0.00),
    'current_balance_npr', coalesce(v_balance.balance_npr, 0.00),
    'inviter_name', v_sender_name,
    'inviter_phone', v_user.phone,
    'active_referral_code', v_active_code,
    'default_message', v_default_message,
    'invitations', v_invitations,
    'reward_transactions', v_rewards
  );
END;
$$;
REVOKE ALL ON FUNCTION public.get_referral_dashboard() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_referral_dashboard() TO authenticated;

NOTIFY pgrst, 'reload schema';

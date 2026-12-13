-- ============================================================================
-- NSL: INVITATION & REFERRAL SYSTEM HARDENING
-- Migration: 20261217000001_harden_invitation_and_referral_system.sql
--
-- Forward-only. Builds on 20261216000001.
-- Fixes:
--   1. Revoke legacy mark_invitation_code_as_used from PUBLIC/anon/authenticated.
--   2. Harden cleanup_expired_invitation_codes (search_path, privileges, FK-safe).
--   3. Drop stale invitation_codes_update RLS policy.
--   4. Replace ON DELETE RESTRICT on referral tables so account deletion works
--      while preserving immutable reward ledger rows for audit.
--   5. Add BEFORE UPDATE OR DELETE immutability trigger on referral_rewards.
--   6. Ensure redeem_invitation_code_on_signup requires active inviter profile.
--   7. Add rate limiting for authenticated callers on verify_referral_code /
--      verify_invitation_code and remove recipient_name PII leak to anon.
--   8. Revoke anon execute on get_my_badges().
--   9. Add list_my_league_invites() RPC for team admins to view/respond to
--      pending tournament invitations.
-- ============================================================================

BEGIN;

-- 1. Revoke legacy mark_invitation_code_as_used
REVOKE ALL ON FUNCTION public.mark_invitation_code_as_used(VARCHAR, UUID)
FROM PUBLIC, anon, authenticated;

-- 2. Harden cleanup_expired_invitation_codes
CREATE OR REPLACE FUNCTION public.cleanup_expired_invitation_codes()
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  DELETE FROM public.invitation_codes ic
  WHERE ic.expires_at < now()
    AND ic.used = false
    AND NOT EXISTS (
      SELECT 1 FROM public.referral_attributions ra WHERE ra.invitation_id = ic.id
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.referral_rewards rr WHERE rr.invitation_id = ic.id
    );
END;
$$;

REVOKE ALL ON FUNCTION public.cleanup_expired_invitation_codes()
FROM PUBLIC, anon, authenticated;

-- 3. Drop stale RLS update policy on invitation_codes
DROP POLICY IF EXISTS invitation_codes_update ON public.invitation_codes;

-- 4. Allow account deletion without breaking referral ledger / attribution FKs
ALTER TABLE public.user_reward_balances
  DROP CONSTRAINT IF EXISTS user_reward_balances_user_id_fkey,
  ADD CONSTRAINT user_reward_balances_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE;

ALTER TABLE public.referral_attributions
  ALTER COLUMN inviter_id DROP NOT NULL,
  DROP CONSTRAINT IF EXISTS referral_attributions_inviter_id_fkey,
  DROP CONSTRAINT IF EXISTS referral_attributions_invitation_id_fkey,
  DROP CONSTRAINT IF EXISTS referral_attributions_no_self,
  ADD CONSTRAINT referral_attributions_inviter_id_fkey
    FOREIGN KEY (inviter_id) REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD CONSTRAINT referral_attributions_invitation_id_fkey
    FOREIGN KEY (invitation_id) REFERENCES public.invitation_codes(id) ON DELETE SET NULL,
  ADD CONSTRAINT referral_attributions_no_self
    CHECK (inviter_id IS NULL OR inviter_id <> invitee_id);

ALTER TABLE public.referral_rewards
  ALTER COLUMN inviter_id DROP NOT NULL,
  ALTER COLUMN referred_user_id DROP NOT NULL,
  ALTER COLUMN beneficiary_id DROP NOT NULL,
  DROP CONSTRAINT IF EXISTS referral_rewards_inviter_id_fkey,
  DROP CONSTRAINT IF EXISTS referral_rewards_referred_user_id_fkey,
  DROP CONSTRAINT IF EXISTS referral_rewards_beneficiary_id_fkey,
  DROP CONSTRAINT IF EXISTS referral_rewards_invitation_id_fkey,
  DROP CONSTRAINT IF EXISTS referral_rewards_no_self_reward,
  DROP CONSTRAINT IF EXISTS referral_rewards_beneficiary_is_party,
  ADD CONSTRAINT referral_rewards_inviter_id_fkey
    FOREIGN KEY (inviter_id) REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD CONSTRAINT referral_rewards_referred_user_id_fkey
    FOREIGN KEY (referred_user_id) REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD CONSTRAINT referral_rewards_beneficiary_id_fkey
    FOREIGN KEY (beneficiary_id) REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD CONSTRAINT referral_rewards_invitation_id_fkey
    FOREIGN KEY (invitation_id) REFERENCES public.invitation_codes(id) ON DELETE SET NULL,
  ADD CONSTRAINT referral_rewards_no_self_reward
    CHECK (inviter_id IS NULL OR referred_user_id IS NULL OR inviter_id <> referred_user_id),
  ADD CONSTRAINT referral_rewards_beneficiary_is_party
    CHECK (
      (beneficiary_role = 'inviter' AND (beneficiary_id IS NULL OR inviter_id IS NULL OR beneficiary_id = inviter_id))
      OR (beneficiary_role = 'invitee' AND (beneficiary_id IS NULL OR referred_user_id IS NULL OR beneficiary_id = referred_user_id))
    );

-- 5. Database-level immutability protection on referral_rewards ledger
CREATE OR REPLACE FUNCTION private.guard_referral_rewards_immutable()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'referral_rewards ledger rows are immutable and cannot be deleted'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.beneficiary_role IS DISTINCT FROM OLD.beneficiary_role
     OR NEW.referral_code IS DISTINCT FROM OLD.referral_code
     OR NEW.amount_npr IS DISTINCT FROM OLD.amount_npr
     OR NEW.amount_points IS DISTINCT FROM OLD.amount_points
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'referral_rewards immutable columns cannot be modified'
      USING ERRCODE = '42501';
  END IF;

  -- Allow FK ON DELETE SET NULL cascades only when the referenced row no longer exists.
  IF NEW.inviter_id IS DISTINCT FROM OLD.inviter_id THEN
    IF NEW.inviter_id IS NOT NULL OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = OLD.inviter_id) THEN
      RAISE EXCEPTION 'referral_rewards.inviter_id cannot be modified' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NEW.referred_user_id IS DISTINCT FROM OLD.referred_user_id THEN
    IF NEW.referred_user_id IS NOT NULL OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = OLD.referred_user_id) THEN
      RAISE EXCEPTION 'referral_rewards.referred_user_id cannot be modified' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NEW.beneficiary_id IS DISTINCT FROM OLD.beneficiary_id THEN
    IF NEW.beneficiary_id IS NOT NULL OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = OLD.beneficiary_id) THEN
      RAISE EXCEPTION 'referral_rewards.beneficiary_id cannot be modified' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NEW.invitation_id IS DISTINCT FROM OLD.invitation_id THEN
    IF NEW.invitation_id IS NOT NULL OR EXISTS (SELECT 1 FROM public.invitation_codes ic WHERE ic.id = OLD.invitation_id) THEN
      RAISE EXCEPTION 'referral_rewards.invitation_id cannot be modified' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (OLD.status = 'credited' AND NEW.status = 'reversed') THEN
      RAISE EXCEPTION 'referral_rewards.status can only transition from credited to reversed'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.guard_referral_rewards_immutable()
FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_guard_referral_rewards_immutable ON public.referral_rewards;
CREATE TRIGGER trg_guard_referral_rewards_immutable
  BEFORE UPDATE OR DELETE ON public.referral_rewards
  FOR EACH ROW
  EXECUTE FUNCTION private.guard_referral_rewards_immutable();

-- 6. Ensure redeem_invitation_code_on_signup checks active inviter profile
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
  UPDATE public.invitation_codes ic
  SET
    used = true,
    used_at = now(),
    used_by = NEW.id
  WHERE
    (
      upper(COALESCE(ic.referral_code, '')) = v_code
      OR ic.code = v_code
    )
    AND ic.used = false
    AND ic.expires_at > now()
    AND ic.created_by IS DISTINCT FROM NEW.id
    AND (
      ic.created_by IS NULL
      OR EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = ic.created_by AND p.status = 'active'
      )
    )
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

  -- Stable per-user code (must belong to an active inviter).
  SELECT urc.user_id
  INTO v_referrer
  FROM public.user_referral_codes urc
  JOIN public.profiles p ON p.id = urc.user_id
  WHERE urc.referral_code = v_code
    AND p.status = 'active';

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

REVOKE ALL ON FUNCTION private.redeem_invitation_code_on_signup()
FROM PUBLIC, anon, authenticated;

-- 7. Harden verify_referral_code and verify_invitation_code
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
  IF auth.uid() IS NOT NULL THEN
    PERFORM private.rate_limit('verify_invite_code', 30, interval '1 hour');
  END IF;

  IF v_code = '' THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    ic.id,
    COALESCE(ic.referral_code, ic.code)::VARCHAR,
    COALESCE(p.display_name, 'A Friend'),
    ic.expires_at,
    (NOT ic.used AND ic.expires_at > now() AND (p.id IS NULL OR p.status = 'active'))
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

REVOKE ALL ON FUNCTION public.verify_referral_code(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_referral_code(TEXT) TO anon, authenticated;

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
  IF auth.uid() IS NOT NULL THEN
    PERFORM private.rate_limit('verify_invite_code', 30, interval '1 hour');
  END IF;

  IF v_code = '' THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    ic.id,
    COALESCE(ic.referral_code, ic.code)::VARCHAR,
    NULL::VARCHAR,
    ic.expires_at,
    (NOT ic.used AND ic.expires_at > now())
  FROM public.invitation_codes ic
  WHERE
    upper(COALESCE(ic.referral_code, '')) = v_code
    OR ic.code = v_code
  LIMIT 1;

  IF FOUND THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    NULL::UUID,
    urc.referral_code::VARCHAR,
    NULL::VARCHAR,
    NULL::TIMESTAMPTZ,
    (p.status = 'active')
  FROM public.user_referral_codes urc
  JOIN public.profiles p
    ON p.id = urc.user_id
  WHERE urc.referral_code = v_code
  LIMIT 1;
END;
$$;

REVOKE ALL ON FUNCTION public.verify_invitation_code(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_invitation_code(TEXT) TO anon, authenticated;

-- 8. Revoke anon execute on get_my_badges()
REVOKE ALL ON FUNCTION public.get_my_badges() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_badges() TO authenticated;

-- 9. List pending tournament/league invitations for teams the caller administers
CREATE OR REPLACE FUNCTION public.list_my_league_invites()
RETURNS TABLE (
  id uuid,
  league_id uuid,
  league_name text,
  sport_id smallint,
  team_id uuid,
  team_name text,
  invited_by_name text,
  created_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := private.require_user();
BEGIN
  RETURN QUERY
  SELECT
    lti.id,
    l.id,
    l.name,
    l.sport_id,
    t.id,
    t.name,
    COALESCE(p.display_name, 'Organizer'),
    lti.created_at
  FROM public.league_team_invites lti
  JOIN public.leagues l ON l.id = lti.league_id AND l.status IN ('upcoming', 'active')
  JOIN public.teams t ON t.id = lti.team_id AND t.status = 'active'
  LEFT JOIN public.profiles p ON p.id = lti.invited_by
  WHERE lti.status = 'pending'
    AND private.is_team_admin(lti.team_id, v_uid)
  ORDER BY lti.created_at DESC
  LIMIT 50;
END;
$$;

REVOKE ALL ON FUNCTION public.list_my_league_invites() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_my_league_invites() TO authenticated;

NOTIFY pgrst, 'reload schema';

COMMIT;

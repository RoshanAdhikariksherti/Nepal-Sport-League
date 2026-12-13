-- ============================================================================
-- NSL: REVOKE UNNECESSARY ANON TABLE GRANT ON referral_badge_definitions
-- Migration: 20261217000002_revoke_anon_table_grant_referral_badge_definitions.sql
--
-- Forward-only. Builds on 20261217000001.
-- referral_badge_definitions is only read by authenticated users (via
-- get_my_badges() SECURITY DEFINER RPC). Granting direct table SELECT to
-- anon violates NSL's zero-anon-table-grants security invariant.
-- ============================================================================

BEGIN;

REVOKE ALL ON public.referral_badge_definitions FROM PUBLIC, anon;
GRANT SELECT ON public.referral_badge_definitions TO authenticated;

DROP POLICY IF EXISTS referral_badge_definitions_read ON public.referral_badge_definitions;
CREATE POLICY referral_badge_definitions_read
  ON public.referral_badge_definitions
  FOR SELECT
  TO authenticated
  USING (true);

NOTIFY pgrst, 'reload schema';

COMMIT;

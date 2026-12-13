-- Additive migration: enable Row Level Security on public.referral_badge_definitions
-- Rollback note: ALTER TABLE public.referral_badge_definitions DISABLE ROW LEVEL SECURITY;
--   DROP POLICY IF EXISTS referral_badge_definitions_read ON public.referral_badge_definitions;

BEGIN;

ALTER TABLE public.referral_badge_definitions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS referral_badge_definitions_read ON public.referral_badge_definitions;
CREATE POLICY referral_badge_definitions_read
  ON public.referral_badge_definitions
  FOR SELECT
  TO anon, authenticated
  USING (true);

COMMIT;

NOTIFY pgrst, 'reload schema';

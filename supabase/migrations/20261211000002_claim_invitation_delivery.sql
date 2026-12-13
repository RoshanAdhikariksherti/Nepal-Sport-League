BEGIN;

ALTER TABLE public.invitation_codes
  ADD COLUMN IF NOT EXISTS delivery_claim_token uuid;

-- Delivery state is mutated only by the service-role Edge Functions and
-- SECURITY DEFINER database functions. Clients have no direct update path.
REVOKE UPDATE ON public.invitation_codes
  FROM PUBLIC, anon, authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';

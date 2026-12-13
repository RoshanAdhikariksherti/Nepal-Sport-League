-- Enforce the WhatsApp invitation send quota across Edge Function instances.
-- The existing private.rate_limit table and per-user advisory lock provide
-- durable, concurrency-safe accounting; clients cannot choose the limit/action.
CREATE OR REPLACE FUNCTION public.claim_invitation_delivery_quota()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.rate_limit(
    'invitation_delivery',
    10,
    interval '1 hour'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.claim_invitation_delivery_quota()
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_invitation_delivery_quota()
TO authenticated;

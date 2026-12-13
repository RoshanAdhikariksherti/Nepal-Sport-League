-- Claim pending notification outbox rows atomically for the service-only worker.
-- A five-minute lease allows recovery if an Edge Function invocation is terminated.
BEGIN;

ALTER TABLE public.notification_outbox
  ADD COLUMN IF NOT EXISTS claimed_at timestamptz,
  ADD COLUMN IF NOT EXISTS claim_token uuid;

CREATE INDEX IF NOT EXISTS notification_outbox_lease_idx
  ON public.notification_outbox (claimed_at)
  WHERE status = 'pending';

CREATE OR REPLACE FUNCTION public.claim_notification_outbox(p_limit integer DEFAULT 50)
RETURNS TABLE (id uuid, claim_token uuid)
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH candidates AS (
    SELECT o.id
      FROM public.notification_outbox AS o
     WHERE o.status = 'pending'
       AND (o.claimed_at IS NULL OR o.claimed_at < now() - interval '5 minutes')
     ORDER BY o.created_at ASC
     LIMIT least(greatest(coalesce(p_limit, 50), 1), 100)
     FOR UPDATE SKIP LOCKED
  ), claimed AS (
    UPDATE public.notification_outbox AS o
       SET claimed_at = now(),
           claim_token = gen_random_uuid()
      FROM candidates AS c
     WHERE o.id = c.id
     RETURNING o.id, o.claim_token
  )
  SELECT claimed.id, claimed.claim_token FROM claimed;
$$;

REVOKE ALL ON FUNCTION public.claim_notification_outbox(integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_notification_outbox(integer) TO service_role;

COMMIT;

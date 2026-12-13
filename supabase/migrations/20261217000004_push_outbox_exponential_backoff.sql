-- ============================================================================
-- NSL: PUSH NOTIFICATION OUTBOX EXPONENTIAL BACKOFF
-- Migration: 20261217000004_push_outbox_exponential_backoff.sql
--
-- Forward-only. Builds on 20261215000001_claim_notification_outbox.sql.
-- Adds next_attempt_at so failed outbox rows wait with exponential backoff
-- before being reclaimed, preventing rapid exhaustion of retry attempts.
-- ============================================================================

BEGIN;

ALTER TABLE public.notification_outbox
  ADD COLUMN IF NOT EXISTS next_attempt_at timestamptz;

CREATE INDEX IF NOT EXISTS notification_outbox_next_attempt_idx
  ON public.notification_outbox (next_attempt_at, created_at ASC)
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
       AND (o.next_attempt_at IS NULL OR o.next_attempt_at <= now())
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

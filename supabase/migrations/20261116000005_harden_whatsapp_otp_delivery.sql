ALTER TABLE public.phone_otp_codes
  ADD COLUMN IF NOT EXISTS delivery_status text NOT NULL DEFAULT 'sent'
    CHECK (delivery_status IN ('pending', 'sent', 'unknown', 'failed'));

CREATE TABLE IF NOT EXISTS private.phone_otp_ip_events (
  ip_hash text NOT NULL CHECK (ip_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

CREATE INDEX IF NOT EXISTS phone_otp_ip_events_lookup_idx
  ON private.phone_otp_ip_events (ip_hash, created_at DESC);
CREATE INDEX IF NOT EXISTS phone_otp_ip_events_expiry_idx
  ON private.phone_otp_ip_events (created_at);

ALTER TABLE private.phone_otp_ip_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.phone_otp_ip_events FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.reserve_phone_otp_with_ip(
  p_phone_e164 text,
  p_code_hash text,
  p_ip_hash text,
  p_ttl_seconds integer
)
RETURNS TABLE (reservation_id uuid, reserved boolean, reason text, retry_after integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := clock_timestamp();
  v_latest timestamptz;
  v_oldest timestamptz;
  v_count integer;
  v_retry integer;
  v_lock bigint;
  v_reservation_id uuid;
BEGIN
  IF p_phone_e164 IS NULL OR p_phone_e164 !~ '^\+[1-9][0-9]{7,14}$'
     OR p_code_hash IS NULL OR p_code_hash !~ '^[a-f0-9]{64}$'
     OR p_ip_hash IS NULL OR p_ip_hash !~ '^[a-f0-9]{64}$'
     OR p_ttl_seconds IS NULL OR p_ttl_seconds NOT BETWEEN 60 AND 900 THEN
    RETURN QUERY SELECT NULL::uuid, false, 'invalid'::text, 0;
    RETURN;
  END IF;

  FOR v_lock IN
    SELECT lock_key
      FROM (VALUES
        (pg_catalog.hashtextextended(p_phone_e164, 0)),
        (pg_catalog.hashtextextended('otp-ip:' || p_ip_hash, 0))
      ) AS locks(lock_key)
     ORDER BY lock_key
  LOOP
    PERFORM pg_catalog.pg_advisory_xact_lock(v_lock);
  END LOOP;

  v_now := clock_timestamp();
  DELETE FROM private.phone_otp_ip_events WHERE created_at < v_now - interval '1 hour';

  SELECT count(*)::integer, min(created_at)
    INTO v_count, v_latest
    FROM private.phone_otp_ip_events
   WHERE ip_hash = p_ip_hash
     AND created_at >= v_now - interval '1 hour';

  IF v_count >= 15 THEN
    v_retry := greatest(1, ceil(extract(epoch FROM (v_latest + interval '1 hour' - v_now)))::integer);
    RETURN QUERY SELECT NULL::uuid, false, 'ip_rate_limit'::text, v_retry;
    RETURN;
  END IF;

  INSERT INTO private.phone_otp_ip_events (ip_hash, created_at) VALUES (p_ip_hash, v_now);

  SELECT count(*)::integer, min(created_at), max(created_at)
    INTO v_count, v_oldest, v_latest
    FROM public.phone_otp_codes
   WHERE phone_e164 = p_phone_e164
     AND created_at >= v_now - interval '1 hour';

  IF v_count >= 5 THEN
    v_retry := greatest(1, ceil(extract(epoch FROM (v_oldest + interval '1 hour' - v_now)))::integer);
    RETURN QUERY SELECT NULL::uuid, false, 'rate_limit'::text, v_retry;
    RETURN;
  END IF;

  IF v_latest IS NOT NULL AND v_latest > v_now - interval '60 seconds' THEN
    v_retry := greatest(1, ceil(extract(epoch FROM (v_latest + interval '60 seconds' - v_now)))::integer);
    RETURN QUERY SELECT NULL::uuid, false, 'cooldown'::text, v_retry;
    RETURN;
  END IF;

  UPDATE public.phone_otp_codes
     SET consumed_at = v_now,
         delivery_status = CASE WHEN delivery_status = 'pending' THEN 'unknown' ELSE delivery_status END
   WHERE phone_e164 = p_phone_e164
     AND consumed_at IS NULL;

  DELETE FROM public.phone_otp_codes
   WHERE phone_e164 = p_phone_e164 AND created_at < v_now - interval '24 hours';

  INSERT INTO public.phone_otp_codes (phone_e164, code_hash, expires_at, delivery_status, created_at)
  VALUES (p_phone_e164, p_code_hash, v_now + make_interval(secs => p_ttl_seconds), 'pending', v_now)
  RETURNING id INTO v_reservation_id;

  RETURN QUERY SELECT v_reservation_id, true, null::text, 0;
END;
$$;

CREATE OR REPLACE FUNCTION public.finish_phone_otp_delivery(
  p_reservation_id uuid,
  p_outcome text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_phone text;
BEGIN
  IF p_reservation_id IS NULL OR p_outcome IS NULL OR p_outcome NOT IN ('sent', 'unknown', 'failed') THEN
    RETURN false;
  END IF;

  SELECT phone_e164 INTO v_phone FROM public.phone_otp_codes WHERE id = p_reservation_id;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_phone, 0));

  UPDATE public.phone_otp_codes
     SET delivery_status = p_outcome,
         consumed_at = CASE WHEN p_outcome = 'failed' THEN clock_timestamp() ELSE consumed_at END
   WHERE id = p_reservation_id
     AND delivery_status IN ('pending', 'unknown', p_outcome)
     AND consumed_at IS NULL
     AND expires_at > clock_timestamp();

  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.consume_phone_otp(
  p_phone_e164 text,
  p_code_hash text
)
RETURNS TABLE (status text, attempts integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_otp public.phone_otp_codes%rowtype;
  v_attempts integer;
  v_now timestamptz := clock_timestamp();
BEGIN
  IF p_phone_e164 IS NULL OR p_phone_e164 !~ '^\+[1-9][0-9]{7,14}$'
     OR p_code_hash IS NULL OR p_code_hash !~ '^[a-f0-9]{64}$' THEN
    RETURN QUERY SELECT 'invalid'::text, 0;
    RETURN;
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_phone_e164, 0));
  v_now := clock_timestamp();

  SELECT * INTO v_otp
    FROM public.phone_otp_codes
   WHERE phone_e164 = p_phone_e164
     AND consumed_at IS NULL
     AND delivery_status <> 'failed'
   ORDER BY created_at DESC
   LIMIT 1
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'invalid'::text, 0;
    RETURN;
  END IF;

  IF v_otp.expires_at <= v_now THEN
    UPDATE public.phone_otp_codes SET consumed_at = v_now WHERE id = v_otp.id;
    RETURN QUERY SELECT 'expired'::text, v_otp.attempts;
    RETURN;
  END IF;

  IF v_otp.delivery_status = 'pending' THEN
    -- Allow the 10-second provider deadline and a short finalization grace period.
    IF v_otp.created_at > v_now - interval '15 seconds' THEN
      RETURN QUERY SELECT 'pending'::text, v_otp.attempts;
      RETURN;
    END IF;
    UPDATE public.phone_otp_codes SET delivery_status = 'unknown' WHERE id = v_otp.id;
  END IF;

  IF v_otp.attempts >= 5 THEN
    UPDATE public.phone_otp_codes SET consumed_at = v_now WHERE id = v_otp.id;
    RETURN QUERY SELECT 'locked'::text, v_otp.attempts;
    RETURN;
  END IF;

  IF v_otp.code_hash <> p_code_hash THEN
    UPDATE public.phone_otp_codes AS c
       SET attempts = c.attempts + 1,
           consumed_at = CASE WHEN c.attempts + 1 >= 5 THEN v_now ELSE c.consumed_at END
     WHERE c.id = v_otp.id
     RETURNING c.attempts INTO v_attempts;

    RETURN QUERY SELECT CASE WHEN v_attempts >= 5 THEN 'locked' ELSE 'incorrect' END,
                        v_attempts;
    RETURN;
  END IF;

  UPDATE public.phone_otp_codes SET consumed_at = v_now WHERE id = v_otp.id;
  RETURN QUERY SELECT 'consumed'::text, v_otp.attempts;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_phone_otp_with_ip(text, text, text, integer) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.finish_phone_otp_delivery(uuid, text) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.consume_phone_otp(text, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_phone_otp_with_ip(text, text, text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.finish_phone_otp_delivery(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.consume_phone_otp(text, text) TO service_role;

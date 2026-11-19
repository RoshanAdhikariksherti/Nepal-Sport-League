CREATE OR REPLACE FUNCTION public.reserve_phone_otp(
  p_phone_e164 text,
  p_code_hash text,
  p_ttl_seconds integer
)
RETURNS TABLE (reserved boolean, reason text, retry_after integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_now timestamptz := clock_timestamp();
  v_latest timestamptz;
  v_count integer;
  v_retry integer;
BEGIN
  IF p_phone_e164 !~ '^\+[1-9][0-9]{7,14}$' OR p_code_hash !~ '^[a-f0-9]{64}$'
     OR p_ttl_seconds NOT BETWEEN 60 AND 900 THEN
    RETURN QUERY SELECT false, 'invalid'::text, 0;
    RETURN;
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_phone_e164, 0));

  SELECT count(*)::integer, max(created_at)
    INTO v_count, v_latest
    FROM public.phone_otp_codes
   WHERE phone_e164 = p_phone_e164
     AND created_at >= v_now - interval '1 hour';

  IF v_count >= 5 THEN
    RETURN QUERY SELECT false, 'rate_limit'::text, 0;
    RETURN;
  END IF;

  IF v_latest IS NOT NULL AND v_latest > v_now - interval '60 seconds' THEN
    v_retry := greatest(1, ceil(extract(epoch FROM (v_latest + interval '60 seconds' - v_now)))::integer);
    RETURN QUERY SELECT false, 'cooldown'::text, v_retry;
    RETURN;
  END IF;

  UPDATE public.phone_otp_codes
     SET consumed_at = v_now
   WHERE phone_e164 = p_phone_e164
     AND consumed_at IS NULL;

  INSERT INTO public.phone_otp_codes (phone_e164, code_hash, expires_at)
  VALUES (p_phone_e164, p_code_hash, v_now + make_interval(secs => p_ttl_seconds));

  DELETE FROM public.phone_otp_codes
   WHERE created_at < v_now - interval '24 hours';

  RETURN QUERY SELECT true, null::text, 0;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_phone_otp_failure(p_otp_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_attempts integer;
BEGIN
  UPDATE public.phone_otp_codes
     SET attempts = attempts + 1,
         consumed_at = CASE WHEN attempts + 1 >= 5 THEN clock_timestamp() ELSE consumed_at END
   WHERE id = p_otp_id
     AND consumed_at IS NULL
     AND expires_at > clock_timestamp()
     AND attempts < 5
  RETURNING attempts INTO v_attempts;

  RETURN v_attempts;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_phone_otp(text, text, integer) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_phone_otp_failure(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_phone_otp(text, text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_phone_otp_failure(uuid) TO service_role;

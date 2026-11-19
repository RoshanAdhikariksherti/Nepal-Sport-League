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

REVOKE ALL ON FUNCTION public.consume_phone_otp(text, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_phone_otp(text, text) TO service_role;

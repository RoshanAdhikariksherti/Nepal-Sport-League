CREATE INDEX IF NOT EXISTS whatsapp_auth_phone_lookup_idx ON auth.users (phone);
CREATE INDEX IF NOT EXISTS whatsapp_auth_email_lookup_idx ON auth.users (lower(email));
CREATE INDEX IF NOT EXISTS phone_otp_codes_expiry_idx ON public.phone_otp_codes (created_at);

CREATE OR REPLACE FUNCTION public.resolve_whatsapp_account(p_phone_e164 text)
RETURNS TABLE (status text, user_id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_ids uuid[];
  v_user auth.users%rowtype;
  v_email text;
BEGIN
  IF p_phone_e164 IS NULL OR p_phone_e164 !~ '^\+9779[0-9]{9}$' THEN
    RETURN QUERY SELECT 'conflict'::text, null::uuid;
    RETURN;
  END IF;
  v_email := substr(p_phone_e164, 2) || '@nsl.phone';
  SELECT array_agg(candidate.id) INTO v_ids FROM (
    SELECT id FROM auth.users WHERE phone IN (p_phone_e164, substr(p_phone_e164, 2))
    UNION
    SELECT id FROM auth.users WHERE lower(email) = v_email
    UNION
    SELECT p.user_id FROM public.user_verified_phones p WHERE phone_e164 = p_phone_e164
  ) candidate;
  IF v_ids IS NULL THEN
    RETURN QUERY SELECT 'available'::text, null::uuid;
    RETURN;
  END IF;
  IF cardinality(v_ids) <> 1 THEN
    RETURN QUERY SELECT 'conflict'::text, null::uuid;
    RETURN;
  END IF;
  SELECT * INTO v_user FROM auth.users WHERE id = v_ids[1];
  IF NOT FOUND OR lower(v_user.email) IS DISTINCT FROM v_email
     OR v_user.phone IS NULL OR v_user.phone NOT IN (p_phone_e164, substr(p_phone_e164, 2))
     OR v_user.phone_confirmed_at IS NULL
     OR NOT EXISTS (SELECT 1 FROM public.user_verified_phones p WHERE p.phone_e164 = p_phone_e164 AND p.user_id = v_user.id)
     OR EXISTS (SELECT 1 FROM auth.identities i WHERE i.user_id = v_user.id AND i.provider NOT IN ('email', 'phone')) THEN
    RETURN QUERY SELECT 'conflict'::text, null::uuid;
    RETURN;
  END IF;
  IF v_user.deleted_at IS NOT NULL OR v_user.banned_until > clock_timestamp()
     OR NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = v_user.id AND p.status = 'active')
     OR EXISTS (SELECT 1 FROM auth.mfa_factors f WHERE f.user_id = v_user.id AND f.status = 'verified') THEN
    RETURN QUERY SELECT 'disabled'::text, null::uuid;
    RETURN;
  END IF;
  RETURN QUERY SELECT 'existing'::text, v_user.id;
END;
$$;
REVOKE ALL ON FUNCTION public.resolve_whatsapp_account(text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_whatsapp_account(text) TO service_role;

CREATE OR REPLACE FUNCTION private.guard_whatsapp_auth_account()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_phone text; v_account record;
BEGIN
  IF lower(coalesce(new.email, '')) !~ '@nsl\.phone$' THEN RETURN new; END IF;
  v_phone := CASE WHEN new.phone LIKE '+%' THEN new.phone ELSE '+' || new.phone END;
  IF TG_OP = 'INSERT' OR new.email IS DISTINCT FROM old.email THEN
    IF new.raw_app_meta_data ->> 'whatsapp_phone_account' IS DISTINCT FROM 'true'
       OR v_phone IS NULL OR v_phone !~ '^\+9779[0-9]{9}$'
       OR lower(new.email) <> substr(v_phone, 2) || '@nsl.phone'
       OR new.phone_confirmed_at IS NULL THEN
      RAISE EXCEPTION USING errcode = '23514', message = 'reserved_email_namespace';
    END IF;
  END IF;
  IF TG_OP = 'UPDATE' AND new.encrypted_password IS DISTINCT FROM old.encrypted_password THEN
    SELECT * INTO v_account FROM public.resolve_whatsapp_account(v_phone);
    IF v_account.status IS DISTINCT FROM 'existing' OR v_account.user_id IS DISTINCT FROM old.id
       OR new.phone IS DISTINCT FROM old.phone OR new.email IS DISTINCT FROM old.email
       OR new.phone_confirmed_at IS NULL THEN
      RAISE EXCEPTION USING errcode = '23514', message = 'whatsapp_account_not_eligible';
    END IF;
  END IF;
  RETURN new;
END;
$$;
REVOKE ALL ON FUNCTION private.guard_whatsapp_auth_account() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS guard_whatsapp_auth_account ON auth.users;
CREATE TRIGGER guard_whatsapp_auth_account BEFORE INSERT OR UPDATE OF email, encrypted_password ON auth.users
FOR EACH ROW EXECUTE FUNCTION private.guard_whatsapp_auth_account();

CREATE OR REPLACE FUNCTION private.sync_verification()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.profiles SET
    email_verified = new.email IS NOT NULL AND new.email_confirmed_at IS NOT NULL AND status = 'active',
    phone_verified = new.phone IS NOT NULL AND new.phone_confirmed_at IS NOT NULL AND status = 'active'
  WHERE id = new.id;
  RETURN new;
END;
$$;
REVOKE ALL ON FUNCTION private.sync_verification() FROM public, anon, authenticated;
DROP TRIGGER IF EXISTS on_auth_user_verified ON auth.users;
CREATE TRIGGER on_auth_user_verified AFTER UPDATE OF email, phone, email_confirmed_at, phone_confirmed_at ON auth.users
FOR EACH ROW EXECUTE FUNCTION private.sync_verification();

CREATE OR REPLACE FUNCTION public.reserve_phone_otp(p_phone_e164 text, p_code_hash text, p_ttl_seconds integer)
RETURNS TABLE (reserved boolean, reason text, retry_after integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_now timestamptz; v_latest timestamptz; v_oldest timestamptz; v_count integer;
BEGIN
  IF p_phone_e164 IS NULL OR p_phone_e164 !~ '^\+9779[0-9]{9}$'
     OR p_code_hash IS NULL OR p_code_hash !~ '^[a-f0-9]{64}$'
     OR p_ttl_seconds IS NULL OR p_ttl_seconds NOT BETWEEN 60 AND 900 THEN
    RETURN QUERY SELECT false, 'invalid'::text, 0;
    RETURN;
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_phone_e164, 0));
  v_now := clock_timestamp();
  SELECT count(*)::integer, min(created_at), max(created_at) INTO v_count, v_oldest, v_latest
  FROM public.phone_otp_codes WHERE phone_e164 = p_phone_e164 AND created_at >= v_now - interval '1 hour';
  IF v_count >= 5 THEN
    RETURN QUERY SELECT false, 'rate_limit'::text, greatest(1, ceil(extract(epoch FROM v_oldest + interval '1 hour' - v_now))::integer);
    RETURN;
  END IF;
  IF v_latest > v_now - interval '60 seconds' THEN
    RETURN QUERY SELECT false, 'cooldown'::text, greatest(1, ceil(extract(epoch FROM v_latest + interval '60 seconds' - v_now))::integer);
    RETURN;
  END IF;
  UPDATE public.phone_otp_codes SET consumed_at = v_now WHERE phone_e164 = p_phone_e164 AND consumed_at IS NULL;
  DELETE FROM public.phone_otp_codes WHERE phone_e164 = p_phone_e164 AND created_at < v_now - interval '24 hours';
  INSERT INTO public.phone_otp_codes (phone_e164, code_hash, expires_at, created_at)
  VALUES (p_phone_e164, p_code_hash, v_now + make_interval(secs => p_ttl_seconds), v_now);
  RETURN QUERY SELECT true, null::text, 0;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_phone_otp_failure(p_otp_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_phone text; v_attempts integer; v_now timestamptz;
BEGIN
  SELECT phone_e164 INTO v_phone FROM public.phone_otp_codes WHERE id = p_otp_id;
  IF NOT FOUND THEN RETURN null; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_phone, 0));
  v_now := clock_timestamp();
  UPDATE public.phone_otp_codes SET attempts = attempts + 1,
    consumed_at = CASE WHEN attempts + 1 >= 5 THEN v_now ELSE consumed_at END
  WHERE id = p_otp_id AND consumed_at IS NULL AND expires_at > v_now AND attempts < 5
    AND delivery_status <> 'failed'
  RETURNING attempts INTO v_attempts;
  RETURN v_attempts;
END;
$$;
REVOKE ALL ON FUNCTION public.reserve_phone_otp(text, text, integer) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_phone_otp_failure(uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_phone_otp(text, text, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_phone_otp_failure(uuid) TO service_role;

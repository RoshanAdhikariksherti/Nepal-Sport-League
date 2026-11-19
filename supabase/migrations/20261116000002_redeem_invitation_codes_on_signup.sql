CREATE OR REPLACE FUNCTION private.redeem_invitation_code_on_signup()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_code text := nullif(btrim(NEW.raw_user_meta_data ->> 'invitation_code'), '');
BEGIN
  IF v_code IS NULL THEN
    RETURN NEW;
  END IF;

  UPDATE public.invitation_codes
     SET used = true,
         used_at = now(),
         used_by = NEW.id
   WHERE code = v_code
     AND used = false
     AND expires_at > now();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invalid, expired, or already used invitation code.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.redeem_invitation_code_on_signup() FROM public, anon, authenticated;

DROP TRIGGER IF EXISTS on_auth_user_redeem_invitation_code ON auth.users;
CREATE TRIGGER on_auth_user_redeem_invitation_code
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION private.redeem_invitation_code_on_signup();

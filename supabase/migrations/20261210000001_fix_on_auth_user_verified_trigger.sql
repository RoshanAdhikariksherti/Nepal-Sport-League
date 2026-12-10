-- Forward-only migration: ensure on_auth_user_verified trigger watches all columns
-- read by private.sync_verification() (email, phone, email_confirmed_at, phone_confirmed_at).

DROP TRIGGER IF EXISTS on_auth_user_verified ON auth.users;
CREATE TRIGGER on_auth_user_verified
  AFTER UPDATE OF email, phone, email_confirmed_at, phone_confirmed_at ON auth.users
  FOR EACH ROW EXECUTE FUNCTION private.sync_verification();

# NSL Security Test Results

## Execution

- Isolated PostgreSQL RLS/security suite: **147/147 checks passed** after applying all 46 migrations to a fresh local PostgreSQL 18 database with minimal Supabase Auth/Storage stubs. Includes four durable invitation quota checks and three referral reward lifecycle checks. No hosted Supabase data or credentials were used. This is not full Supabase/PostgREST parity.
- Hosted Supabase API/RLS checks: **Not run**. No staging project/account was identified, and no hosted endpoint was called.
- Edge Function request tests: not run against live service; no live function called. Mock tests cover WhatsApp OTP/invitation-code paths and account-deletion failure/success sequencing; the account-deletion handler is included in strict TypeScript validation.
- Credentials: `.env` was not read into the QA copy or reported. No production/staging credential used.
- Destructive operations, account deletion, payments, and referral awards: not attempted.

## Static observations

- Migrations contain RLS and function grants; static schema contract matched 91 app-referenced RPCs and 30 tables.
- Server-side service-role references were seen in Edge Functions; values are not included here.
- OTP endpoints disable gateway JWT verification by design and must rely on handler validation/rate limits; dynamic tests remain pending.
- Premium/referral schemas exist; hosted grants, idempotency, and user-facing flows remain unverified.
- No confirmed client-side service-role exposure or exploitable authorization issue was established in this pass.
- Account deletion now fails closed on any `delete_my_account` RPC error. Five mocked tests verify that admin Auth deletion follows successful anonymization only; hosted reachability remains unverified.
- The SQL suite's static invariant confirms all `SECURITY DEFINER` functions pin `search_path`; the new typing-indicator migration removed the one prior exception.
- Cloudinary uploads are unsigned with public delivery URLs. Twelve role-policy and four helper call-path tests cover app-side guards; preset-level restrictions, server-enforced authorization and public delivery remain unverified. No upload was made.

## Follow-up

Run `supabase/tests/test_security.py` against a fresh disposable database; exercise each function with missing/invalid JWT, wrong owner, malformed payload, repeated requests, and disallowed origin. Never target production or issue rewards.

- Account export is tested with a VM-mocked Edge Function: authenticated complete export succeeds; unsupported methods, missing caller, RPC failure, and incomplete RPC data are rejected. No hosted request was made.

- Push sender VM tests confirm service-role bearer rejection, non-admin cross-user denial, and the 502 response when Expo accepts zero tickets; an accepted Expo ticket is the only tested success path. No live push was sent.

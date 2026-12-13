# NSL Supabase Edge Functions — Full Audit & Remediation

**Project:** Nepal Sport League (NSL)  
**Audit Date:** 2026-12-13  
**Status:** **Verified** (All 9 Edge Functions + `_shared/whatsapp.ts` audited, fixed, and passing tests)

---

## 1. Edge Functions Inventory

| Function | Purpose | `verify_jwt` (`config.toml`) | Frontend Callers | Required Secrets / Env Vars | Existing Tests |
|---|---|---|---|---|---|
| `delete-account` | Anonymize profile via `delete_my_account` RPC then delete `auth.users` | `true` | `src/app/appsettingsscreen.tsx` | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | `delete_account.test.cjs` (5 tests) |
| `export-account-data` | Export user data atomically via `export_my_account_data` RPC + auth metadata | *Missing* (should be `true`) | `src/app/appsettingsscreen.tsx` | `SUPABASE_URL`, `SUPABASE_ANON_KEY` | `export_account.test.cjs` (5 tests) |
| `process-push-outbox` | Cron worker claiming `notification_outbox` rows & sending via Expo Push API | `false` (uses `PUSH_OUTBOX_CRON_SECRET` / `service_role`) | Scheduled worker (server-to-server) | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `PUSH_OUTBOX_CRON_SECRET` | `process_push_outbox.test.cjs` (8 tests) |
| `send-invitation-code` | Claim & deliver owned `invitation_codes` row over WhatsApp | `true` | `src/app/auth/send-invitation.tsx`, `src/lib/auth.ts` | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ALLOWED_ORIGINS` | *Missing* → adding `send_invitation_code.test.cjs` |
| `send-push-notification` | Direct Expo Push delivery (self or platform admin) | `true` | `src/lib/edge-dispatch.ts`, `src/lib/push-notifications.ts` | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | `push_notification.test.cjs` (5 tests) |
| `send-referral-invitation` | Create referral invitation via RPC & deliver over WhatsApp | *Missing* (should be `true`) | `src/lib/edge-dispatch.ts` | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ALLOWED_ORIGINS` | *Missing* → adding `send_referral_invitation.test.cjs` |
| `send-whatsapp-otp` | Generate, hash, rate-limit, and send 6-digit WhatsApp OTP | `false` (pre-auth) | `src/lib/auth.ts`, `src/lib/whatsapp-auth-client.ts` | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `OTP_HASH_SECRET`, `OTP_TRUSTED_PROXY_SECRET`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ALLOWED_ORIGINS` | `whatsapp_otp.test.cjs` (141 tests) |
| `verify-whatsapp-otp` | Atomically consume OTP and sign in / create or link WhatsApp account | `false` (pre-auth + optional JWT) | `src/lib/auth.ts`, `src/app/userprofilescreen.tsx`, `src/lib/whatsapp-auth-client.ts` | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `OTP_HASH_SECRET`, `OTP_TRUSTED_PROXY_SECRET`, `WHATSAPP_ALLOWED_ORIGINS` | `whatsapp_otp.test.cjs` |
| `welcome-email` | Send HTML welcome email via Resend to confirmed user | `true` | `src/lib/edge-dispatch.ts` | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `RESEND_API_KEY`, `WELCOME_EMAIL_FROM` | `welcome_email.test.cjs` (4 tests) |
| `_shared/whatsapp.ts` | CORS, JSON headers, E.164 normalization, OTP gen/hash, Meta Graph API client | N/A | Imported by WhatsApp & invitation functions | See above | `whatsapp_otp.test.cjs` |

---

## 2. Confirmed Defects & Remediation Plan

| ID | Function / File | Severity | Defect | Status |
|---|---|---|---|---|
| EF-01 | `send-invitation-code/index.ts` | **High** | Requires `normalizeE164(body.senderPhone)` even though `senderPhone` is unused for `created_by` ownership; breaks all email-registered callers (`auth.ts` sends email/uid slice, `send-invitation.tsx` sends `''`). | **Fixed** |
| EF-02 | `supabase/config.toml` | **Medium** | Missing `[functions.export-account-data]` (`verify_jwt = true`) and `[functions.send-referral-invitation]` (`verify_jwt = true`). | **Fixed** |
| EF-03 | `delete-account/index.ts` | **Medium** | Uses non-null `!` on `SUPABASE_URL`/`ANON_KEY`/`SERVICE_ROLE_KEY` without 503 guard; CORS headers omit `apikey, x-client-info` used by `supabase.functions.invoke`. | **Fixed** |
| EF-04 | `export-account-data/index.ts` | **Medium** | Uses non-null `!` on env vars without 503 guard; CORS omits `apikey, x-client-info`; 401 leaks `authError?.message` in `details`. | **Fixed** |
| EF-05 | `welcome-email/index.ts` | **Medium** | `fetch('https://api.resend.com/emails')` lacks `AbortSignal.timeout(10_000)` and `try/catch` (network/timeout error causes unhandled 500 instead of 502). | **Fixed** |
| EF-06 | `send-push-notification/index.ts` & `src/lib/push-notifications.ts` | **Medium** | `fetch('https://exp.host/...')` lacks `AbortSignal.timeout(15_000)` and `Array.isArray(expoData?.data)` check; `push-notifications.ts` omits `apikey` header. | **Fixed** |
| EF-07 | `send-referral-invitation/index.ts` | **Medium** | `create_referral_invitation` RPC errors always return 400 with raw `rpcError.message` instead of mapping `rate_limited` (`429`) and `self_invitation_forbidden` / `invalid_phone` (`400`) cleanly. | **Fixed** |
| EF-08 | `supabase/tests/` | **High** | Missing automated test suites for `send-invitation-code` and `send-referral-invitation`. | **Fixed** |

---

## 3. Verification Log
- Edge Function `.test.cjs` suites (all 8 files run with `node`):
  - `delete_account.test.cjs`: **5/5 passed**
  - `export_account.test.cjs`: **5/5 passed**
  - `process_push_outbox.test.cjs`: **8/8 passed**
  - `push_notification.test.cjs`: **5/5 passed**
  - `send_invitation_code.test.cjs`: **3/3 passed** *(new)*
  - `send_referral_invitation.test.cjs`: **3/3 passed** *(new)*
  - `welcome_email.test.cjs`: **5/5 passed**
  - `whatsapp_otp.test.cjs`: **141/141 passed** (1 DB-only integration test skipped)
- `npm run typecheck` (`tsc --noEmit`): **Passed** (exit code `0`).
- `npm test -- --runInBand`: **Passed** (`32/32` suites, `419/419` tests).
- `npm run lint` (`eslint .`): **Passed** (`0` errors, `17` pre-existing warnings in unrelated files).
- `git diff --check`: **Passed** (exit code `0`).
- **Not deployed:** No Edge Functions or migrations were deployed to production.

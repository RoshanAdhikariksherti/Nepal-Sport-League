# NSL Authentication Deep Test

31 targeted cases are tracked below. Every case is **NOT EXECUTED** in the app UI. Existing unit tests do not constitute an end-to-end auth pass.

| Case | Status | Note |
|---|---|---|
| AUTH-001 empty signup fields | NOT EXECUTED | App UI not reached; no staging provider/account; no real OTP sent |
| AUTH-002 malformed email | NOT EXECUTED | App UI not reached; no staging provider/account; no real OTP sent |
| AUTH-003 duplicate email | NOT EXECUTED | App UI not reached; no staging provider/account; no real OTP sent |
| AUTH-004 weak password | NOT EXECUTED | App UI not reached; no staging provider/account; no real OTP sent |
| AUTH-005 valid signup with staging account | NOT EXECUTED | App UI not reached; no staging provider/account; no real OTP sent |
| AUTH-006 verification required | NOT EXECUTED | App UI not reached; no staging provider/account; no real OTP sent |
| AUTH-007 resend verification | NOT EXECUTED | App UI not reached; no staging provider/account; no real OTP sent |
| AUTH-008 valid login | NOT EXECUTED | App UI not reached; no staging provider/account; no real OTP sent |
| AUTH-009 incorrect password | NOT EXECUTED | App UI not reached; no staging provider/account; no real OTP sent |
| AUTH-010 unknown account | NOT EXECUTED | App UI not reached; no staging provider/account; no real OTP sent |
| AUTH-011 logout | NOT EXECUTED | App UI not reached; no staging provider/account; no real OTP sent |
| AUTH-012 session restore | NOT EXECUTED | App UI not reached; no staging provider/account; no real OTP sent |
| AUTH-013 expired-session refresh | NOT EXECUTED | App UI not reached; no staging provider/account; no real OTP sent |
| AUTH-014 recovery request | NOT EXECUTED | App UI not reached; no staging provider/account; no real OTP sent |
| AUTH-015 unknown recovery address | NOT EXECUTED | App UI not reached; no staging provider/account; no real OTP sent |
| AUTH-016 password reset | NOT EXECUTED | App UI not reached; no staging provider/account; no real OTP sent |
| AUTH-017 unverified-user restrictions | NOT EXECUTED | App UI not reached; no staging provider/account; no real OTP sent |
| AUTH-018 Google sign-in entry | NOT EXECUTED | App UI not reached; no staging provider/account; no real OTP sent |
| AUTH-019 Google callback success | NOT EXECUTED | App UI not reached; no staging provider/account; no real OTP sent |
| AUTH-020 Google cancellation/failure | NOT EXECUTED | App UI not reached; no staging provider/account; no real OTP sent |
| AUTH-021 duplicate provider account | NOT EXECUTED | App UI not reached; no staging provider/account; no real OTP sent |
| AUTH-022 malformed phone | NOT EXECUTED | App UI not reached; no staging provider/account; no real OTP sent |
| AUTH-023 Nepal E.164 format | NOT EXECUTED | App UI not reached; no staging provider/account; no real OTP sent |
| AUTH-024 OTP request | NOT EXECUTED | App UI not reached; no staging provider/account; no real OTP sent |
| AUTH-025 valid OTP | NOT EXECUTED | App UI not reached; no staging provider/account; no real OTP sent |
| AUTH-026 incorrect OTP | NOT EXECUTED | App UI not reached; no staging provider/account; no real OTP sent |
| AUTH-027 empty/short OTP | NOT EXECUTED | App UI not reached; no staging provider/account; no real OTP sent |
| AUTH-028 expired OTP | NOT EXECUTED | App UI not reached; no staging provider/account; no real OTP sent |
| AUTH-029 reused OTP | NOT EXECUTED | App UI not reached; no staging provider/account; no real OTP sent |
| AUTH-030 resend/rate limit | NOT EXECUTED | App UI not reached; no staging provider/account; no real OTP sent |
| AUTH-031 verified phone persistence | NOT EXECUTED | App UI not reached; no staging provider/account; no real OTP sent |

## Static discovery

Email signup/login, email verification, password recovery/reset, auth callback, invitation codes and invitation delivery routes/functions exist. WhatsApp OTP Edge Functions and hardening migrations/tests exist. Session provider, secure storage, sign-out, caches and post-auth redirect helpers exist. A direct Google OAuth provider call was not found in the scanned client entry points; confirm provider configuration and runtime route before declaring absent. The welcome-email Edge Function has four mocked auth, verification, escaping and provider-failure logging checks; the 31 UI authentication cases remain unexecuted.

## Safety

No staging credentials were provided. The temporary QA bundle excluded .env, Supabase remained unconfigured, and no real OTP was sent. Do not test deletion or production auth data.
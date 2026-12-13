# NSL Authentication, Onboarding & Setup — End-to-End Audit & Verification

**Project:** Nepal Sport League (NSL)  
**Audit Date:** 2026-12-13  
**Status:** LOCALLY VERIFIED (External OAuth / WhatsApp Cloud API / Physical Device flows documented below)

---

## 1. Screen-by-Screen Checklist

| Screen / Route | Features & Controls | Status |
|---|---|---|
| `src/app/splashscreen.tsx` | Animated splash, session restore check, onboarding check -> `/onboardingscreen`, `/auth/login`, or `/(tabs)/home` | LOCALLY VERIFIED |
| `src/app/onboardingscreen.tsx` | 3-slide carousel, Back/Skip/Next/Get started, `hasCompletedOnboarding` / `markOnboardingComplete` | LOCALLY VERIFIED |
| `src/app/auth/login.tsx` | Email/password login, show/hide password, Forgot password, Google OAuth, Continue with WhatsApp, Sign up, unverified-email link | LOCALLY VERIFIED |
| `src/app/auth/signup.tsx` | Full name, email, password + confirm (`passwordSchema`), optional referral/invitation code, Google OAuth, Continue with WhatsApp, Have an invitation code link | LOCALLY VERIFIED |
| `src/app/auth/verify-email.tsx` | 6-digit email OTP verification (`signup` / `email` fallback), 30s resend cooldown, back to signup/login | LOCALLY VERIFIED |
| `src/app/auth/verify-whatsapp.tsx` | Nepal mobile normalization (`normalizeNepalMobile`), WhatsApp OTP send (60s cooldown), 6-digit sanitized OTP verify, password sign-in | LOCALLY VERIFIED |
| `src/app/auth/forgot-password.tsx` | Email recovery OTP send (60s cooldown), 6-digit OTP + new password + confirm with visibility toggles -> `completePasswordRecovery` | LOCALLY VERIFIED |
| `src/app/auth/reset-password.tsx` | Legacy route redirect -> `/setnewpasswordscreen` | LOCALLY VERIFIED |
| `src/app/auth/callback.tsx` | PKCE `code` exchange, `token_hash` `verifyOtp`, fragment `access_token`/`refresh_token` `setSession`, duplicate-callback session recovery, `syncProviderDisplayName`, routing (`recovery` / `signup` / `home`) | LOCALLY VERIFIED |
| `src/app/auth/enter-invitation-code.tsx` | Validates `NSL-XXXX-XXXX` / 6-char invitation code via `verify_referral_code` / `verify_invitation_code` RPC -> `/auth/signup` | LOCALLY VERIFIED |
| `src/app/auth/send-invitation.tsx` | Referral dashboard, copy/share code, WhatsApp direct & Edge Function delivery (`send-referral-invitation`) | LOCALLY VERIFIED |
| `src/app/sportsselectscreen.tsx` | Loads `list_sports`, pre-selects existing sport, saves first sport via `save_profile` (supports email-less WhatsApp accounts), Skip -> `/locationselectscreen` | LOCALLY VERIFIED |
| `src/app/rolesselectscreen.tsx` | Deprecated step; safely redirects -> `/locationselectscreen` (roles are per-team in `team_members.role`) | LOCALLY VERIFIED |
| `src/app/setupprofilescreen.tsx` | Checks `player_sports`, triggers `welcome-email` if new, routes to `PlayerProfile` (`mode: 'create'` or view) / `EditUserProfile` | LOCALLY VERIFIED |
| `src/app/smsverifyscreen.tsx` | Nepal `+977` mobile validation, `supabase.auth.updateUser({ phone })` -> `VerificationCode` | LOCALLY VERIFIED |
| `src/app/verificationcodescreen.tsx` | 6-digit `phone_change` OTP verification, 60s resend cooldown, duplicate-phone error handling | LOCALLY VERIFIED |
| `src/app/verifyaccountscreen.tsx` | Resend confirmation email (60s cooldown), link to `/auth/verify-email`, SMS/WhatsApp verify links when signed in | LOCALLY VERIFIED |
| `src/app/setnewpasswordscreen.tsx` | Recovery link / `PASSWORD_RECOVERY` listener, `passwordSchema` + confirm + visibility toggles -> `updateUser` + local sign-out -> `/auth/login` | LOCALLY VERIFIED |
| `src/app/appsettingsscreen.tsx` | Email/phone/password change (with reauth), Log out (`local`), Log out from all devices (`global`), Delete account (email OTP or `DELETE` confirm) | LOCALLY VERIFIED |

---

## 2. Security, Storage & Backend Verification

- **Session Storage (`src/lib/secureStorage.ts`):** Uses `expo-secure-store` (`AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`) with 1800-byte chunked manifests and generation UUIDs; falls back to `AsyncStorage` only if native SecureStore is unavailable.
- **Route Protection (`src/app/_layout.tsx`):** `Stack.Protected` separates `!authenticated` and `authenticated` routes; `DeepLinkHandler` routes `nepalsportleague://auth/callback` and recovery/signup links cleanly.
- **Sign-Out (`src/lib/sign-out.ts`):** `signOutAndRedirect()` (`scope: 'local'`) and `signOutAllDevicesAndRedirect()` (`scope: 'global'`) both unregister device push tokens, remove `auth-token` from SecureStore, and clear all in-memory caches (`clearSessionCaches()`).
- **WhatsApp OTP Edge Functions (`send-whatsapp-otp`, `verify-whatsapp-otp`):** Verified via `npm run test:supabase-mocks` (171 passing assertions covering HMAC pepper hashing, atomic OTP consumption, origin allowlists, 10s timeouts, and production mock guards).
- **Auth Config (`supabase/config.toml` & `app.json`):** `scheme: "nepalsportleague"`, `minimum_password_length = 10`, `password_requirements = "lower_upper_letters_digits"`, `enable_refresh_token_rotation = true`, `double_confirm_changes = true`, `secure_password_change = true`.

---

## 3. Fixes Applied in This Pass

1. **AUTH-01:** Added **Continue with WhatsApp** (`/auth/verify-whatsapp`) to both `login.tsx` and `signup.tsx`, and **Have an invitation code?** (`/auth/enter-invitation-code`) to `signup.tsx`.
2. **AUTH-02:** Implemented `signOutAllDevicesAndRedirect()` (`scope: 'global'`) in `src/lib/sign-out.ts` and wired **Log out from all devices** in `src/app/appsettingsscreen.tsx`.
3. **AUTH-03:** Added 60s resend cooldown + password visibility toggles to `src/app/auth/forgot-password.tsx`.
4. **AUTH-04:** Sanitized OTP input to digits + `autoComplete="one-time-code"` in `src/app/auth/verify-whatsapp.tsx`.
5. **AUTH-05:** Fixed `sportsselectscreen.tsx` to support email-less WhatsApp/phone accounts and pre-select existing sports.
6. **AUTH-06:** Added 60s resend cooldowns to `verificationcodescreen.tsx` and `verifyaccountscreen.tsx`, `KeyboardAvoidingView` to `smsverifyscreen.tsx` & `verificationcodescreen.tsx`, and explicit `setCheckingSession(false)` + Back to Sign In link on `setnewpasswordscreen.tsx`.
7. **AUTH-07:** Cleaned up `Linking` listener teardown in `signInWithGoogle()` (`src/lib/auth.ts`).

---

## 4. External Configuration Required for Physical Devices (BLOCKED on External Credentials)

- **Google OAuth:** Configure Google OAuth Client ID/Secret in Supabase Dashboard -> Authentication -> Providers -> Google, and ensure `nepalsportleague://auth/callback` is in Supabase Redirect URLs.
- **WhatsApp Cloud API:** Set `OTP_HASH_SECRET`, `OTP_TRUSTED_PROXY_SECRET`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_ALLOWED_ORIGINS` via `supabase secrets set`.
- **SMS / Email SMTP:** Configure Twilio/MessageBird (for Supabase phone OTP) and Resend (`RESEND_API_KEY`) for transactional emails.
- **Physical Device Verification:** Run EAS development/preview build on Android & iOS to mark flows `DEVICE VERIFIED`.

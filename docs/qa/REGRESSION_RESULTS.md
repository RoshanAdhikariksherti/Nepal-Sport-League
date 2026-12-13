# NSL Regression Results

- `npm run ci`: passed after the latest changes (TypeScript, static schema: 91 RPCs/30 tables, QA inventory, Jest, Supabase mocks).
- Jest: 24 suites / 357 tests passed in full CI, including four storage-helper call-path regressions, an Auth invitation helper no-direct-write guard, and authenticated referral invitation RPC argument mapping.
- `npm run test:supabase-mocks`: 161 total; 160 passed, 0 failed, 1 PostgreSQL integration test skipped. Coverage includes 5 account-deletion, 31 invitation delivery, 5 account-export, 5 push-handler, and 4 welcome-email tests.
- `npm run lint`: passed with 25 warnings and 0 errors.
- `supabase/tests/test_security.py`: 147/147 passed on isolated PostgreSQL 18 after all 46 migrations with minimal Supabase Auth/Storage stubs, including referral reward eligibility, amount, and idempotency.
- Android Expo JS export: succeeded with dotenv disabled; 2,046 modules bundled to a Hermes artifact in `%TEMP%`; no app installation or launch occurred.
- iOS Expo JS export: succeeded with dotenv disabled; 1,961 modules bundled to a 6.4 MB Hermes artifact in `%TEMP%`; no native build, installation, or runtime validation occurred.
- QA inventory guard: 94 routes and 79 feature IDs match their trackers.
- SEC-STATIC-001: account deletion fails closed on any anonymization RPC error; five handler regressions pass.
- SEC-STATIC-002: both invitation handlers use atomic row claims; thirty-one tests cover missing/invalid bearer, denied origins, unsupported methods, malformed JSON/code/recipients, durable shared request quotas, ownership/expiry/replay states, concurrency, successful delivery, and provider outcomes. Ambiguous claims currently do not expire and can require operator recovery.
- SEC-STATIC-004: additive migration pins `update_typing_indicator()` search path; the SQL invariant finds zero unpinned `SECURITY DEFINER` functions.
- BUG-EDGE-001: account export rejects unsupported methods and incomplete/failing RPC results; five handler tests pass.
- SEC-STATIC-006: push sender returns 502 when Expo accepts zero tickets; five handler tests pass.
- BUG-EDGE-002: welcome-email no longer logs provider response bodies; four tests cover auth, verification, HTML escaping, and safe failure logs.
- Team media uploads now call authenticated `get_team_profile` before upload; 12 role-policy unit cases pass. This is a client preflight and does not replace signed server-side Cloudinary authorization.
- All three app upload call sites (avatar, team logo, post image) use the shared helper. Four focused tests prove denials happen before file/network reads and the authorized path checks team role before reading the image; no Cloudinary request was made.
- SEC-STATIC-008: the exposed legacy `useAuth.sendInvitationCode` helper now creates rows through `create_referral_invitation` rather than direct INSERT/fallback. Source inspection found no app UI caller; dedicated no-direct-write and authenticated RPC mapping regressions pass. Hosted behavior remains unverified.
- No screen interaction, hosted request, real OTP, email, push, referral reward, or financial transaction was made. Route and UI regression testing remains unexecuted under current scope.

For future confirmed defects, record a unique ID, evidence, expected/actual behavior, fix, regression test, full Jest run, and runtime/build status. Preserve existing user changes.
- Android native :app:assembleDebug did not complete: Ninja/NDK clang++ process spawn returned CreateProcess: Access is denied, including arm64-only. Output was isolated under %TEMP%; existing APK was unchanged.


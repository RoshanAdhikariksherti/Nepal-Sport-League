# NSL Final QA Report (In Progress)

| Measure | Count |
|---|---:|
| Screens/routes discovered | 94 |
| Screens fully tested | 0 |
| Screens partially tested | 0 |
| Screens blocked | 1 |
| Screens not executed | 93 |
| Feature QA targets discovered | 79 |
| Features fully tested | 0 |
| Features partially tested | 7 (account export handler, push sender, media upload preflight, referral invitation delivery, referral reward SQL lifecycle, active language sync, invitation RPC helper) |
| Features blocked | 0 |
| Features not executed | 72 |
| Counted unique test cases (357 Jest + 161 mocks + 147 SQL security + 230 hosted/UI mission) | 895 |
| Passed | 664 |
| Failed (current run) | 0 |
| Skipped | 1 |
| Blocked | 2 |
| Not executed | 228 |

The 230 mission cases comprise 94 route-entry, 79 feature, 31 auth, 18 cross-platform/UI, and 8 security cases. One route-entry case and the Android native build case are blocked; the other 228 mission cases have not run. Extra per-control cases require runtime screen inspection.

## Executed

- Fresh `npm run ci`: passed after the invitation helper correction; TypeScript, static schema (91 RPCs/30 tables), inventory check (94 routes/79 targets), Jest 24 suites / 357 tests, and Supabase mocks (160 passed, 1 skipped, 0 failed).
- The QA inventory gate in CI passed: all 94 routes match both screen trackers; all 79 feature IDs are unique and sequential.
- Fresh `npm run lint`: passed with 25 warnings and 0 errors.
- Fresh Supabase mock suite: 161 cases; 160 passed, 1 PostgreSQL integration case skipped, 0 failed. Five tests cover account export authorization, method handling, complete payload requirements, failure behavior, and success; five push tests cover sender authorization and delivery outcomes; four welcome-email tests cover auth, verification, HTML escaping, and safe provider logging. This includes five account-deletion and thirty-one invitation authentication/validation/quota/concurrency/outcome regression cases. Jest also has twelve storage-role permission cases.
- Isolated PostgreSQL security suite: 147/147 checks passed after applying all 46 migrations with minimal Supabase stubs; includes referral signup redemption, verified-phone credit, and repeated-update idempotency. No hosted project was used.
- Android JS bundle smoke check: `EXPO_NO_DOTENV=1 npx expo export --platform android` completed (2,046 modules, Hermes bundle in `%TEMP%`). It was not installed or launched.
- iOS JS bundle smoke check: `EXPO_NO_DOTENV=1 npx expo export --platform ios` completed (1,961 modules, 6.4 MB Hermes bundle in `%TEMP%`). This does not verify a native iOS build or runtime.
- Android native `:app:assembleDebug`: blocked; Ninja failed to spawn NDK `clang++` (`CreateProcess: Access is denied`) for native modules, including arm64. Build outputs were redirected to `%TEMP%`; the existing APK was not modified.
- Earlier Android startup: black screen while the dev client could not connect to Expo CLI; no route reached.
- Xiaomi: Android 15 connected; existing APK failed with ABI mismatch and did not install.

## Lint results

- `npm run lint` now exits 0 after the ESLint config was scoped to skip generated `.claude/worktrees` and Deno Edge Function files and to recognize Node globals in the CJS test harness.
- Current lint output: 25 warnings, 0 errors.
- `npx eslint src` previously exited successfully with 13 warnings and no errors.
- The Node VM/mock suite executes all 8 Edge Function handlers for selected behavior; a Deno-aware lint/typecheck run is not configured in this environment.

## Dependency security

- Added a `decode-uri-component@^0.5.1` override for Expo Router's affected query-string chain. Fresh isolated manifest audit: 11 moderate, 0 high, 0 critical (previously 3 high). A valid/malformed query parsing smoke check, full CI, SDK compatibility check, and both platform bundle exports passed.
- Remaining moderate advisory chains are recorded under SEC-DEPS-001 in `NSL_SECURITY_AUDIT.md`.

## Limits

This is **not a complete app QA sign-off**. No screen interaction, end-to-end feature journey, hosted auth/API/RLS test, iOS flow, Cloudinary preset verification, or reward transaction is complete. Account export is partially covered by handler-level mocks only. The repo `.env` was not copied into the isolated Expo project. Existing source edits were preserved. Changes include additive database hardening, durable invitation quota and invitation-claim migrations, fail-closed account deletion, invitation atomic claims, team-media role preflight, regression coverage, QA inventory CI checks, ESLint configuration, and a corrected stale assertion in the OTP mock suite. The Cloudinary preflight is a client guard; server-side signed upload enforcement still requires Cloudinary configuration.

BUG-EDGE-001/002 and SEC-STATIC-001/002/006/007/008 were fixed with mock, source-review, or isolated SQL regression checks. SEC-STATIC-008 covers the Auth invitation helper's revoked direct INSERT; its source path now uses the authorized creation RPC, but no active UI caller or hosted flow was tested. SEC-STATIC-004 was fixed in an additive migration and verified against the fully migrated scratch database and SQL invariant suite. SEC-STATIC-003 remains configuration-unverified. SEC-DEPS-001 high dependency advisories are mitigated by a patched decoder override; 11 moderate advisories remain. The user confirmed Supabase PostgreSQL is hosted and Cloudinary provides image storage. No hosted service calls were made.

## Resume point

1. If runtime testing is later resumed, use a dedicated emulator profile with no personal accounts or private data.
2. Load the isolated Metro project and confirm the root screen before AUTH-001.
3. Run auth with test-only backend/accounts, then screen and feature IDs in order.
4. Save redacted screenshots/logs and update counts per executed case. Physical-device interaction remains paused under the user's current scope.

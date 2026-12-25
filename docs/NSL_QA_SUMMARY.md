# NSL QA Summary

## Counts as of 2026-12-11

- Screens/routes discovered: 99; fully tested 0, partially tested 0, blocked 1, not executed 98.
- Feature targets: 97; fully tested 0, partially tested 7 (account export handler, push sender, media upload preflight, referral invitation delivery, referral reward SQL lifecycle, active language sync, invitation RPC helper), blocked 0, not executed 90.
- Counted unique test cases: 895 (357 Jest + 161 Supabase mocks + 147 isolated SQL security + 230 hosted/UI mission); passed 664, failed 0, skipped 1, blocked 2, not executed 228.
- Auth cases: 31, all not executed.

## Executed checks

- Fresh `npm run ci`: passed; includes typecheck, schema check (91 app-referenced RPCs and 30 tables), and Jest 24 suites / 357 tests.
- Standalone `npm test -- --runInBand`: 23 suites / 350 tests passed in an earlier rerun; the latest full CI run passed 24 suites / 357 tests.
- QA inventory gate inside CI passed: 94 route files match both screen trackers, and 79 feature IDs are unique/sequential and agree with the summary.
- Fresh `npm run lint`: passed with 25 warnings and 0 errors.
- Fresh `npm run test:supabase-mocks`: 161 tests; 160 passed, 1 PostgreSQL case skipped, 0 failed. Includes five export-handler cases for auth, methods, RPC errors, payload integrity, and successful export; five push-handler cases cover sender authorization and provider outcomes. Five account-deletion tests cover failure/success ordering; thirty-one invitation tests cover missing/invalid bearer, denied origins, unsupported methods, malformed JSON/code/recipients, durable shared request quotas, ownership/expiry/replay states, concurrent claims, successful delivery, and definite/ambiguous provider outcomes. Twelve storage permission unit cases cover authorized team roles and denied access. Two new regressions verify the auth helper uses the creation RPC without direct table writes and that the RPC receives the expected recipient arguments.
- Isolated PostgreSQL 18 security suite: 147 passed, 0 failed after all 46 migrations were applied with minimal Supabase stubs. The suite includes four durable invitation-quota checks and three referral-reward lifecycle checks covering code redemption, the verified-phone NPR 5 credit, and idempotency on repeated verification updates. It did not connect to hosted Supabase.
- Cloudinary upload helper regression: 4 Jest tests verify unauthorized avatar, team-logo, and post-image requests stop before fetch, and authorized team media reaches local file-read only after the Supabase role check. All three app call sites use the shared helper; no Cloudinary request was made.

- Android Metro bundle smoke check: `EXPO_NO_DOTENV=1 npx expo export --platform android --output-dir <temp>` succeeded; 2,046 modules bundled to a Hermes artifact. The export stayed in `%TEMP%` and did not install or launch the app.
- iOS Metro bundle smoke check: `EXPO_NO_DOTENV=1 npx expo export --platform ios --output-dir <temp>` succeeded; 1,961 modules bundled to a 6.4 MB Hermes artifact. The export stayed in `%TEMP%` and did not install or launch the app. This is not iOS native build or runtime validation.

## Latest source-review finding

- **SEC-STATIC-008:** An exposed but currently unused `useAuth.sendInvitationCode` helper directly inserted invitation rows despite the migration revoking authenticated INSERT. It now uses the authorized `create_referral_invitation` RPC and removes the legacy insert fallback. RPC mapping and no-direct-insert guard tests passed in fresh CI. Source/migration review only; no UI caller or hosted request was exercised.

## Edge Function coverage

The automated VM/mock suites invoke all 8 Edge Function handler modules, but only selected behavior per handler is covered. Invitation handlers still need quota-deployment verification and hosted provider/database error-path checks; see the handler-level table in `NSL_TEST_PLAN.md`. No deployed Supabase/Edge endpoint or third-party provider was called.

## Dependency audit

- `npx expo install --check --npm` reports dependencies aligned with the current SDK 57 manifest. The Expo patch installer updated only the local installed tree; the tracked Expo version was restored and ignored package-lock/bun.lock files were preserved.
- An isolated audit lockfile based on tracked `package.json` initially reported 14 advisories (11 moderate, 3 high, 0 critical). A `decode-uri-component@^0.5.1` override removed the high findings; a fresh audit now reports 11 moderate, 0 high, 0 critical. Full CI, SDK compatibility, Android/iOS bundle exports, and malformed-query smoke checks passed with the override. See `NSL_SECURITY_AUDIT.md` (SEC-DEPS-001).

## Runtime

The Android development client showed a black surface because it could not connect to Expo CLI; no route rendered. A temporary Metro session used a source copy without `.env`, but route loading was not verified. The Xiaomi Android 15 device was connected, but the existing debug APK was ABI-incompatible and did not install. No UI flow or local screenshot file was completed.

## Security and scope

The user confirmed the app uses a hosted Supabase PostgreSQL project and Cloudinary storage. No hosted credentials or records were used. No OTP, account deletion, financial transaction, or referral reward was triggered. Docker was unavailable, so full Supabase parity tests were not possible; the isolated PostgreSQL suite used scratch-only data. The physical device was not inspected further after unrelated private content appeared in its mirror; no content was saved to QA files.

Security review now tracks the nine application findings (including fixed SEC-STATIC-007/008) plus SEC-DEPS-001 (dependency risk): BUG-EDGE-001/002 and SEC-STATIC-001/002/004/006/007/008 are fixed with mock or isolated SQL evidence. SEC-STATIC-003 is partially mitigated for standard app uploads; server-side Cloudinary authorization and preset controls remain unverified. No hosted Supabase, Cloudinary, WhatsApp, or Expo push calls were made. See `NSL_SECURITY_AUDIT.md` and `BUG_REPORT.md`.

## Source changes

Edge Functions now fail closed on account-anonymization RPC errors and atomically claim invitation deliveries. The legacy Auth invitation helper now creates rows through the authorized referral RPC instead of direct table inserts. The client now checks team-role authorization before team media uploads. Five account-deletion, thirty-one invitation, five export, five push, four welcome-email, and twelve storage permission cases cover these changes. QA tooling now checks inventory drift in CI. Seven pre-existing source modifications were preserved. ESLint configuration and the existing invitation response assertion also retain their QA-only corrections. Detailed trackers are in `SCREEN_INVENTORY.md`, `FEATURE_INVENTORY.md`, `SCREEN_BY_SCREEN_RESULTS.md`, `FEATURE_BY_FEATURE_RESULTS.md`, `AUTHENTICATION_DEEP_TEST.md`, `SECURITY_TEST_RESULTS.md`, `BUG_REPORT.md`, `REGRESSION_RESULTS.md`, and `FINAL_QA_REPORT.md`.



## Lint

`npm run lint` now exits 0 after ESLint was scoped to skip generated `.claude/worktrees` and Deno Edge Function files and given Node globals for the CJS test harness. It reports 25 warnings and 0 errors. A Deno lint/typecheck command is not configured.

- Android native :app:assembleDebug was attempted with output redirected to %TEMP%; the arm64-only build reached native C++ tasks, then Ninja failed to spawn NDK clang++ (CreateProcess: Access is denied). Direct clang++.exe --version succeeds. The pre-existing APK was not overwritten or installed.

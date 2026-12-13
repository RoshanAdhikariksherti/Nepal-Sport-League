# NSL Test Plan

## Execution rules

- Use staging/test projects and accounts only. Do not invoke real payments, referral payouts, OTP sends to real numbers, account deletion, or production writes.
- Record each run with app build/commit, emulator/device, OS, locale, theme, font scale, network state, test account class, result, and evidence path. Redact all credentials and personal data.
- A route found in source is not a passed test. Mark unexecuted flows `Not run`.

## Existing automated infrastructure

- Jest 29 + jest-expo, configured for `src/**/*.test.{ts,tsx}`; latest run passed 24 suites / 357 tests, including Auth invitation-helper no-direct-write and RPC argument-mapping regressions.
- `npm run check:qa-inventories` cross-checks source route files against both screen trackers, verifies unique sequential feature IDs, and checks summary counts. It runs within `npm run ci` to catch inventory drift.
- 24 Jest test files; React Native Testing Library and Maestro are not listed in dependencies/configuration.
- Supabase CLI is installed; Docker is unavailable, so a full local Supabase stack is not available. PostgreSQL 18 was used on an isolated loopback-only scratch cluster with minimal Auth/Storage stubs: all 46 migrations applied and `test_security.py` passed 147/147 checks. This verifies SQL behavior under those stubs, not hosted Supabase/PostgREST parity. The security script accepts `NSL_TEST_DATABASE_URL`; `psycopg2` was loaded from a temporary Python 3.12 dependency directory.
- Android SDK/emulator is installed and `emulator-5554` is online; app package is installed. Maestro is not present.

- Android and iOS JavaScript bundle smoke checks passed with Expo export and dotenv disabled. Android native assemble was attempted but blocked when Ninja could not spawn NDK clang++ for C++ module builds. These exports do not validate native builds or runtime screens.
- Deno CLI is not installed, and no Deno lint/typecheck task is configured. Node VM/mock suites execute all 8 Edge Function handlers for selected cases; scenario-level gaps remain, and no Deno-aware typecheck/lint is configured here.
- Localization source scan: the teams, matches, chat, leagues, leaderboard, moderation, and directories dictionaries are empty. General screen translation coverage is incomplete by source inspection; no full-route Nepali/English runtime pass was performed.

## Edge Function handler coverage

The Node VM harness transpiles and executes all eight deployed handler modules using local mocks. This is handler-level evidence only; it does not validate Supabase JWT verification, PostgREST/RLS parity, Deno runtime behavior, provider delivery, deployment configuration, or hosted secrets.

| Edge Function | Executed coverage | Remaining high-value cases |
|---|---|---|
| `send-whatsapp-otp` | CORS/origin, malformed/foreign phone, proxy/IP rate controls, provider outcomes, reservation/finalization paths; database integration case is skipped in this environment | Hosted JWT/platform behavior, deployed rate limits, real provider configuration; no real OTP send |
| `verify-whatsapp-otp` | CORS/origin, malformed/wrong OTP, pending/consumed states, account creation/update ordering, safe responses | Hosted auth/database race behavior and end-to-end signup/session |
| `send-invitation-code` | Auth/validation, CORS/methods, owner/expiry/replay, durable shared quota, atomic claim, provider outcomes; client helper source path now uses the authorized referral creation RPC | No current UI caller for the legacy auth helper; hosted deployment and hosted database/provider failures remain |
| `send-referral-invitation` | Auth/validation, CORS/methods, durable shared quota, SQL referral issuance, atomic claim, provider outcomes | Profile/RPC/claim failures and hosted reward/referral flow remain |
| `delete-account` | Invalid caller, anonymization errors, successful ordering, Auth deletion failure | Method/CORS behavior and hosted deletion only in disposable staging; never production |
| `export-account-data` | Caller authorization, supported methods, complete payload, incomplete/error RPC behavior | Hosted data shape, download/UI behavior, deployed function authorization |
| `send-push-notification` | Service-key rejection, cross-user authorization, provider HTTP/transport/ticket failures and success | JWT role claims and deployed provider behavior; no live push sent |
| `welcome-email` | Bearer/method requirements, verified caller, HTML escaping, safe provider error logging | Hosted auth/provider configuration and delivery; no live email sent |

## Prioritized execution matrix

| Priority | Flow | Checks | Status |
|---|---|---|---|
| P0 | App launch/session | cold launch, auth redirect, persist/recover session, background/foreground, restart, offline/online | Not run on UI |
| P0 | Auth | email signup/login/logout/recovery, email verification, WhatsApp OTP invalid/valid/rate limits, Google OAuth config/callback | Unit coverage partial; UI not run; OAuth unverified |
| P0 | Authorization | anon/authenticated/owner/other-user access; RLS and RPC role boundaries; edge JWT verification | Migrated scratch SQL suite 147/147; hosted Edge/API checks not run |
| P1 | Teams/players | create, join request, invite, roster, profile, ratings, permissions | Not run on UI |
| P1 | Matches/challenges | discover/create/request/accept, lineup, chat, result confirmation, rating | Not run on UI |
| P1 | Social | post, search, follow/unfollow, notification preferences, block/report | Not run on UI |
| P1 | Notifications | Push sender auth gates and Expo accepted/failed ticket outcomes | Mocked Edge Function tests pass; UI preferences/hosted send not run |
| P1 | Account data export | Authenticated full payload, unsupported methods, failed/malformed RPC behavior | Mocked Edge Function checks pass; UI/hosted route not run |
| P1 | Premium/referrals | access entitlement, theme unlock, referral eligibility and NPR 5 reward idempotency | Referral trigger SQL lifecycle partially exercised on scratch only; premium/theme UI and hosted referral flow not run |
| P1 | Cloudinary media | avatar ownership, team-role authorization, upload limits, preset behavior, public delivery | 16 policy/helper unit tests; all three app upload sites share helper; live preset/upload/delivery not verified |
| P1 | Locations | venue/map permission, search, booking availability, denied permission | Not run on UI |
| P2 | Layout/accessibility | small/large screen, font scale, dark/light, Nepali/English, labels/touch targets, overflow | Not run on UI |
| P2 | Localization | Settings language persistence, screen coverage, missing keys, formatting and fallback | Active error-language sync unit-tested; full screen coverage not run; seven domain dictionaries empty |
| P2 | Resilience | slow/2G, request failure, offline, keyboard, scrolling, rotation, process recreation | Unit network tests only; UI not run |

## Device/test matrix

- Android: attached API 36 emulator `sdk_gphone16k_x86_64`; supplement with API 29/33 and small/large screen profiles.
- iOS: native project exists; no iOS simulator was available in this host assessment.
- Locale: English and Nepali (`en`, `ne`); include long strings and missing-key scans.
- Theme/text: system light/dark and largest supported font scale.
- Network: normal, airplane/offline, constrained/2G, backend timeout.

## Infrastructure recommendations

1. Keep Jest tests and add focused RNTL component/screen tests only after identifying stable accessible selectors.
2. Add Maestro smoke flows for launch/auth navigation, tabs, key forms, keyboard, and session persistence once test backend/accounts are available.
3. Bring up a disposable Supabase local stack on a Docker-enabled host, or run PostgreSQL policy tests in isolated CI. Never point destructive fixtures at hosted production.
4. Use a CI emulator matrix and artifact retention for screenshots/logs; ensure test credentials come from scoped CI secrets and are never printed.
## Deep-test execution update

- Screen/feature/auth/security tracker files are in this directory, with IDs and exact statuses.
- Android emulator: launch attempted. The development client showed a black surface while disconnected from Expo CLI; the filtered current-process log recorded `Cannot connect to Expo CLI`.
- A local Metro session was run from a temporary copy excluding `.env`, but route rendering was not verified through UI. The session was stopped and ADB port forwards were removed.
- A connected Xiaomi Android 15 device lacked the app; the existing debug APK was incompatible (ABI mismatch), so the install failed and device UI interaction stopped.

## Additional automated check


`npm run test:supabase-mocks`: 161 tests; 160 passed, 1 PostgreSQL integration test skipped. Includes WhatsApp OTP, five account-deletion, thirty-one invitation auth/validation/quota/concurrency/outcome, five account-export, five push-handler, and four welcome-email regression tests. No live provider or hosted Edge Function call was made.

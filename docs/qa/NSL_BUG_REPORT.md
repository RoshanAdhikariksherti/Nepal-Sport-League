# NSL Bug Report

## Confirmed bugs

### SEC-STATIC-001 — Account deletion continued after anonymization error (Medium; fixed)

- **Affected area:** `supabase/functions/delete-account/index.ts`
- **Reproduction:** Mock authenticated caller; make `delete_my_account` return an error whose message begins `unauthenticated`.
- **Expected:** Stop and return an error; never delete the Auth user unless the anonymization/audit RPC succeeds.
- **Actual before fix:** Handler returned HTTP 200 and called admin `deleteUser` once.
- **Fix:** Any anonymization RPC error now returns HTTP 500 before admin Auth deletion.
- **Regression:** Five mocked tests cover RPC errors, invalid caller, success ordering, and Auth API failure; all pass. No real user or service was used.

Hosted reachability and end-to-end account deletion remain unverified. Automated Jest and schema/type checks do not exercise the application UI, external auth providers, or hosted authorization behavior.

### SEC-STATIC-008 — Legacy Auth invitation helper used revoked table INSERT (Medium; fixed)

- **Affected area:** `src/lib/auth.ts` `useAuth.sendInvitationCode`; this method is currently exposed by the hook but has no call site in the app UI.
- **Reproduction from source contract:** Call the helper against a database after `20261119000001_referral_rewards_system.sql` is applied. The helper attempted `INSERT` into `public.invitation_codes`, while that migration explicitly revokes authenticated INSERT and requires the `create_referral_invitation` SECURITY DEFINER RPC.
- **Expected:** Create the invitation through the authorized RPC and deliver its referral code.
- **Actual before fix:** The first direct INSERT was denied by the documented grant state; the helper then tried a weaker legacy INSERT fallback and returned failure if that too was denied. This mismatch was confirmed by source/migration review, not by a hosted runtime call.
- **Fix:** The helper now uses `createReferralInvitationRpc`, removes client-side code generation and the direct-insert fallback, and sends the RPC-issued referral code to the existing Edge Function.
- **Regression/evidence:** `src/lib/rpc.test.ts` verifies the authenticated RPC name and argument mapping. Fresh `npm run ci` passed (24 Jest suites / 357 tests; 160 Supabase mocks passed, 1 integration case skipped). Tests assert the Auth helper calls the RPC and has no direct invitation-table insert, and verify RPC argument mapping. No UI caller, hosted service, provider, or device was exercised.

### BUG-I18N-001 — Friendly errors kept the old language after Settings change (P2; fixed)

- **Affected area:** App Settings language choice and screens that use `friendlyError()`.
- **Reproduction from source flow:** Change English to Nepali in Settings, then trigger an error handled by `friendlyError()` without restarting the app.
- **Expected:** Friendly error text immediately uses Nepali.
- **Actual before fix:** Settings wrote its local state and database setting directly, while `friendlyError()` read the separate active-language cache owned by `LanguageProvider`.
- **Fix:** Settings now uses the shared provider setter; provider state and the active-language cache stay synchronized, and failed persistence reverts both.
- **Regression:** `src/lib/errors.test.ts` verifies active-language selection affects `friendlyError()`; the focused test and full `npm run ci` pass.
- **Runtime/evidence limit:** Source-confirmed issue and unit-level regression; Settings UI behavior was not exercised and no screenshot is available.

### SEC-STATIC-004 — SECURITY DEFINER typing trigger had no fixed search path (Medium; fixed)

- **Affected area:** `public.update_typing_indicator()` database trigger.
- **Reproduction:** Apply all migrations to the isolated PostgreSQL scratch DB and run the static security invariant checking SECURITY DEFINER `proconfig`.
- **Expected:** Every definer function pins its search path and schema-qualifies protected relations.
- **Actual before fix:** `update_typing_indicator()` had no `search_path` setting and inserted into unqualified `message_typing`.
- **Fix:** Additive migration `20261211000001_harden_typing_indicator_search_path.sql` sets an empty search path and qualifies `public.message_typing`.
- **Regression:** The isolated SQL security suite reports zero unpinned definer functions and passes 147 checks. This is a scratch PostgreSQL run, not hosted Supabase validation.

### SEC-DEPS-001 — Expo Router query decoder advisory (High; mitigated)
- **Severity / area:** High dependency risk; Expo Router deep-link/query parsing.
- **Reproduction:** Resolve the SDK 57 dependency tree and run a manifest-based `npm audit --omit=dev`; before the override it reported a high advisory chain through `query-string` to `decode-uri-component`.
- **Expected:** Router's query parser uses a patched decoder while retaining SDK 57 compatibility.
- **Actual before fix:** Resolved `decode-uri-component` was in the affected range; npm's suggested router fix required a major SDK/router upgrade.
- **Fix:** `package.json` overrides only `decode-uri-component` to `^0.5.1`.
- **Regression/evidence:** Fresh isolated manifest audit is 11 moderate, 0 high, 0 critical; query-string valid/malformed parsing smoke check, `npm run ci`, Expo SDK check, and Android/iOS bundle exports pass. No app UI or hosted endpoints were exercised.

### SEC-STATIC-007 — Invitation send quota was isolate-local (Medium; fixed)

- **Affected area:** `send-invitation-code` and `send-referral-invitation` Edge Functions.
- **Reproduction:** Invoke each handler from two independent VM runtimes; before the fix each instance owned a separate 10/hour Map.
- **Expected:** One per-user hourly quota is shared across Edge Function instances.
- **Actual before fix:** The counter restarted with each isolate, so separate runtimes did not share usage. No provider request was made during reproduction.
- **Fix:** Added additive migration `20261211000003_durable_invitation_delivery_quota.sql`; both handlers call the authenticated RPC backed by the durable rate-event table and advisory lock.
- **Regression:** Two mocked cross-runtime tests and four isolated SQL checks; 46 migrations applied and 147 SQL checks passed. Hosted deployment remains unverified.

## QA blockers / coverage gaps (not product bugs)

### QA-ENV-001 — Emulator UI could not be driven in this run
- **Severity:** High (blocks requested end-to-end UI coverage)
- **Affected area:** Android test execution
- **Reproduction:** Android device is online and package `com.merokitab.nepalsportleague` is installed; the available UI automation surface exposed Android Studio only as a minimized window and no emulator window. No screen interaction or screenshot was claimed.
- **Expected:** A visible/controllable emulator surface to navigate screens and capture evidence.
- **Actual:** Device readiness is confirmed by ADB, but the UI was not exercised through the available computer-use interface.
- **Suggested resolution:** Expose/restore the emulator window to the UI automation session, then run the matrix in `NSL_TEST_PLAN.md`.
- **Evidence:** No failure screenshot; no UI failure was observed.

### QA-ENV-002 — Hosted Supabase/Cloudinary behavior not verified
- **Severity:** High (blocks hosted backend and storage sign-off)
- **Affected area:** hosted Supabase/PostgREST, Edge Functions, and Cloudinary upload preset
- **Reproduction:** No non-production hosted project/account or Cloudinary preset was identified; no hosted request was made.
- **Expected:** Run the security matrix against dedicated staging services with test accounts and a restricted non-production upload preset.
- **Actual:** 147 SQL security assertions passed on isolated PostgreSQL 18 with Supabase stubs; hosted behavior and Cloudinary preset restrictions remain unverified.
- **Suggested resolution:** Use a dedicated staging project and test accounts; keep destructive fixtures isolated from production.
- **Evidence:** Isolated migration and SQL suite results; no live service call.

## Triage note

Do not treat missing test execution as a product defect. Assign bug IDs to confirmed reproducible product failures and attach numbered screenshots/log excerpts with secrets and personal data redacted.
## Deep-test run update

The earlier assessment's emulator UI-access blocker is superseded: Android Studio did expose the emulator/device UI. The installed development client still could not render a route because it could not connect to Expo CLI (QA-ENV-001 in `BUG_REPORT.md`). The Xiaomi install blocker is QA-ENV-002. The earlier no-product-bug note predates later source/mock findings, including the fixed account-deletion path and SEC-STATIC-008.
## Latest runtime evidence

The Android Studio window was later accessible, so the initial UI-tool limitation is no longer current. The development client remained black because no reachable Expo CLI bundle was selected (QA-ENV-001 in `BUG_REPORT.md`). The user's Xiaomi was not compatible with the available APK (QA-ENV-002). Neither issue establishes an app feature pass.

## Automated-only update

Per current scope, no additional phone interaction was performed. The account-deletion handler's RPC failure path was reproduced using mocked clients, fixed to fail closed, and covered by regression tests. SEC-STATIC-002 invitation concurrency was fixed using atomic database claims and covered by mocked provider tests.

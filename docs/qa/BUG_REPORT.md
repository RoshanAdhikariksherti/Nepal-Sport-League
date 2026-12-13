# NSL Bug Report (Deep QA)

## Confirmed product bugs

No runtime-confirmed product bugs. The app route UI was not reached; this is not a clean QA sign-off.

### BUG-I18N-001 — Active language cache is stale after changing Settings language
- Severity: P2
- Affected screen: App Settings and screens using `friendlyError()`
- Reproduction from source flow: open Settings in English, select Nepali, then trigger a known error handled through `friendlyError()` before restarting the app.
- Expected: the friendly error is displayed in Nepali immediately after language selection.
- Actual: Settings updates its own state and `user_settings` row directly, but does not update the `LanguageProvider` language cache read by `friendlyError()`; the cached language changes only when that provider reloads.
- Evidence: `appsettingsscreen.tsx` uses its own `saveSetting('language', ...)` path; `errors.ts` calls `getActiveLanguage()`; the only current writer for that cache is `LanguageProvider`.
- Status: Fixed by routing Settings changes through `LanguageProvider.setLanguage`, synchronizing provider/global state and rolling back on persistence errors; focused regression and typecheck pass. Runtime behavior is not yet verified.
- Screenshot: unavailable because the Settings UI journey was not run under the current automated-only scope.

## Mock/static security findings (no live-service validation)

| ID | Severity | Area | Reproduction / evidence | Expected | Actual | Status |
|---|---|---|---|---|---|---|
| SEC-STATIC-001 | Medium | Account deletion Edge Function | Mocked VM execution: caller auth succeeds; `delete_my_account` returns `unauthenticated` | Do not delete Auth user unless anonymization/audit succeeds or an explicitly verified idempotent state exists | Initially returned 200 and called admin `deleteUser`; fixed to return 500 and stop | Fixed; 5 mocked regression tests pass; hosted flow not tested |
| SEC-STATIC-002 | Medium | Invitation delivery Edge Functions | Mocked concurrent Edge Function execution for both handlers; each pair raced on a shared atomic compare-and-set row | At most one send and only the claim holder reports success | Before fix both requests could send prior to delivery stamp; after fix one request claims and sends | Fixed for duplicate prevention; thirty-one mocked tests cover missing/invalid bearer, CORS/methods, validation, durable quota response, ownership/expiry/replay, concurrency, successful delivery, and provider outcomes. Ambiguous claims have no expiry and may require operator recovery; no live provider call |
| SEC-STATIC-003 | Medium | Cloudinary uploads (SCR-028, SCR-031, SCR-050) | Static review: team logo/post uploads previously ran before server-authorized DB writes; all three app call sites now share the preflight helper | Upload authorization and preset limits prevent unauthorized public assets and quota abuse | Helper denies unauthorized team/avatar attempts before fetch; helper-level tests verify the guard order. Client checks can still be bypassed; modified clients may upload public orphan files if preset allows it | Partially mitigated for normal app workflow; 12 role-policy and 4 helper call-path tests pass; server-side upload authorization and preset configuration remain unverified; no Cloudinary call |
| BUG-EDGE-001 | Medium | Account export Edge Function (SCR-010) | Mocked handler reproduced HTTP 200 partial profile/sports export after the full export RPC returned an error; authenticated DELETE was also accepted | Return complete authenticated exports only; reject unsupported methods and signal failure when full data cannot be produced | Previously returned partial payload as successful attachment; now enforces GET/POST and required export fields, returning generic 503 on RPC error/incomplete result | Fixed; five mocked regressions pass; hosted API untested |
| BUG-EDGE-002 | Low | Welcome-email Edge Function (SCR-018 signup) | Mocked provider rejection included synthetic recipient/key text in its response body; handler logged the body | Do not log provider body data; preserve generic failure response | Raw provider body was logged; now status only is logged | Fixed; four mocked welcome-email tests pass, no live send |
| SEC-STATIC-007 | Medium | Invitation delivery Edge Functions | Separate mocked Edge isolates had separate in-memory 10/hour counters | Enforce the same user quota across serverless instances | Removed per-isolate maps; both handlers now claim a slot through the durable authenticated DB quota RPC | Fixed in source; 2 cross-runtime mocks + 4 scratch SQL quota checks pass; migration not deployed to hosted Supabase |
| SEC-STATIC-006 | Medium | Push sender Edge Function (SCR-009 notification settings) | Mocked Expo provider rejection/transport failure returned HTTP 200 `{sent:true,sentCount:0}` | Report success only when Expo accepts a ticket | Failed batches were logged and then reported as successful; now returns a generic 502 when accepted-ticket count is zero | Fixed; five mocked tests cover auth gates, provider failures, and success |
| SEC-STATIC-004 | Medium | `update_typing_indicator()` trigger | SQL invariant on isolated migrated PostgreSQL found SECURITY DEFINER function with no fixed path | Every SECURITY DEFINER pins `search_path` | Trigger relied on caller search path to resolve `message_typing` | Fixed by additive migration; 147 SQL checks pass |

BUG-EDGE-001/002, SEC-STATIC-001, SEC-STATIC-002, SEC-STATIC-004, and SEC-STATIC-006 are fixed with mocked/isolated database tests. SEC-STATIC-003 remains configuration-unverified. These findings are not claims of production incidents. No hosted provider calls were made. SEC-STATIC-003 requires review of Cloudinary preset settings in a non-production account.

### SEC-DEPS-001 — Expo Router query decoder advisory (High; mitigated)
- **Severity / area:** High dependency risk; Expo Router deep-link/query parsing.
- **Reproduction:** Resolve the SDK 57 dependency tree and run a manifest-based `npm audit --omit=dev`; before the override it reported a high advisory chain through `query-string` to `decode-uri-component`.
- **Expected:** Router's query parser uses a patched decoder while retaining SDK 57 compatibility.
- **Actual before fix:** Resolved `decode-uri-component` was in the affected range; npm's suggested router fix required a major SDK/router upgrade.
- **Fix:** `package.json` overrides only `decode-uri-component` to `^0.5.1`.
- **Regression/evidence:** Fresh isolated manifest audit is 11 moderate, 0 high, 0 critical; query-string valid/malformed parsing smoke check, `npm run ci`, Expo SDK check, and Android/iOS bundle exports pass. No app UI or hosted endpoints were exercised.

## QA blockers

### QA-ENV-001 — Development client cannot reach Expo bundle
- Severity: P1 test blocker
- Area: Android startup / all routes
- Reproduction: launch the installed development client while its configured Expo CLI host is unavailable.
- Expected: app renders the route UI or shows a recoverable connection state.
- Actual: black app surface; filtered app log reports it cannot connect to Expo CLI.
- Evidence: live emulator observation and filtered app log; no local screenshot artifact saved.
- Suggested action: select a reachable Metro bundle and verify first launch with Supabase unconfigured.

### QA-ENV-002 — Existing APK ABI mismatch on Xiaomi
- Severity: P2 test blocker
- Area: connected Android 15 phone
- Reproduction: first-install existing `app-debug.apk`.
- Expected: compatible debug APK installs.
- Actual: `INSTALL_FAILED_NO_MATCHING_ABIS`; package remains uninstalled.
- Suggested action: build arm64-v8a in isolated output before any further device installation.

### QA-ENV-003 — Hosted Supabase behavior not verified
- Severity: P1 coverage blocker
- Area: hosted Supabase/PostgREST, Edge Functions, and Cloudinary configuration
- Reproduction: no staging project/account or approved test endpoint was available; no hosted endpoint was called.
- Expected: run the isolated security matrix against an identified staging project and non-production Cloudinary preset.
- Actual: 147 SQL security checks passed on scratch PostgreSQL with stubs, but hosted Supabase behavior and Cloudinary preset configuration remain unverified.
- Suggested action: provide a dedicated staging project and test account; keep all destructive fixtures isolated.

### QA-ENV-004 — Android native debug build blocked by Ninja process creation
- Severity: P1 test blocker
- Area: Android native build / device validation
- Reproduction: run `android/gradlew --offline --no-daemon -PreactNativeArchitectures=arm64-v8a :app:assembleDebug` with the app build output redirected to `%TEMP%`.
- Expected: Gradle compiles native modules and produces an arm64 debug APK in the isolated output directory.
- Actual: Ninja fails to spawn NDK `clang++` with `CreateProcess: Access is denied` during native module compilation (including Expo Modules Core/Reanimated); no new APK was produced. A direct `clang++ --version` invocation worked, so the precise Windows process-spawn cause is undetermined.
- Evidence: latest arm64-only assemble attempt failed during C++ compilation; the pre-existing `android/app/build/outputs/apk/debug/app-debug.apk` remained unchanged (99,775,982 bytes; 2026-12-05 02:06:37).
- Suggested action: investigate Windows/NDK/Ninja process execution policy or reproduce on a clean supported Android build host, then retry without installing or overwriting the existing APK.

## Privacy handling

A personal-device mirror briefly showed unrelated private screen content. Physical-device inspection stopped; no content was copied to project files or QA reports. No personal values are reproduced here.

## Resolved test-only mismatch

The first OTP suite run failed because a mocked assertion omitted the handler's existing referralCode response property. The assertion was updated; the current rerun passes 111 cases with one PostgreSQL test skipped. No product behavior changed and this is not a confirmed app defect.

### QA-TOOL-001 — Repository lint command reports environment/config errors (resolved)
- Severity: P2 QA tooling
- Reproduction: `npm run lint`.
- Expected: app and Node test sources lint without resolver/runtime-global errors; Deno sources use Deno-aware validation.
- Actual at initial run: 19 errors and 52 warnings, including Deno `npm:` imports, Node globals, and nested `.claude/worktrees` files. `npx eslint src` exited successfully with 13 warnings and no errors.
- Resolution: ESLint now skips generated worktrees and Deno Edge Function files and declares Node globals for the CJS test harness. The lint command exits 0; 25 warnings remain.
## Tooling regression

QA-TOOL-001 is resolved in the current worktree: `npm run lint` exits 0 with 25 warnings and 0 errors after the ESLint ignore/globals configuration was corrected. Deno Edge Function files are intentionally excluded from ESLint because `npm:` specifiers are Deno-specific; the Node mock suites cover WhatsApp OTP and invitation-code handlers only.


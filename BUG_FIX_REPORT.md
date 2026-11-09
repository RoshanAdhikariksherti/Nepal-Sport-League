# BUG_FIX_REPORT.md — Nepal Sport League

Last updated: 2026-11-03 (Phase 1 execution)

## Bugs fixed in this pass

### BF-01 — Missing iOS buildNumber (F-01, P0, App Store blocker)
- **Root cause:** `app.json` had `ios.bundleIdentifier` but no `ios.buildNumber`; Expo/IPA builds
  fail or reuse ambiguous versioning on App Store Connect.
- **Files affected:** `app.json`
- **Fix applied:** Added `"buildNumber": "1.0.0"` under `expo.ios`.
- **Verification:** `npx expo config --type public` resolves; `npx tsc --noEmit` clean.
- **Result:** RESOLVED

### BF-02 — AdMob package present with no ad code (F-02, P0, iOS launch-crash risk)
- **Root cause:** `react-native-google-mobile-ads` was a dependency and a config plugin, but the app
  contains zero ad code and no AdMob unit IDs. On iOS the plugin requires
  `GADApplicationIdentifier`; without it the app crashes at launch. The package also requires a
  custom development build (not Expo Go compatible).
- **Files affected:** `package.json`, `package-lock.json`, `app.config.js`
- **Fix applied:** Removed the plugin entry from `app.config.js`; ran `npm uninstall
  react-native-google-mobile-ads`. Verified zero references remain (`grep` across src/ and config;
  `npm ls` empty).
- **Verification:** `npx expo config --type public` resolves without the plugin; all gates pass
  (tsc, eslint, jest 37/37, expo-doctor 21/21).
- **Result:** RESOLVED

### BF-03 — CRLF churn / no .gitattributes (F-06, P1)
- **Root cause:** No `.gitattributes`; contributors on Windows with `core.autocrlf=true` produced
  line-ending churn (warnings on every `git diff`, spurious-looking modified files).
- **Files affected:** new `.gitattributes`
- **Fix applied:** Added `.gitattributes` normalizing all text files to LF (`* text=auto eol=lf`),
  CRLF for Windows scripts (`*.bat/*.cmd/*.ps1`), and binary exclusions for images/fonts/keystores/
  app packages. Renormalization happens naturally as files are next committed.
- **Verification:** file present; next commit will carry normalized endings.
- **Result:** RESOLVED

## Findings re-inspected and closed as non-issues

### BF-04 — setInterval leaks (F-10, P2)
- `src/hooks/use-live-map-challenges.ts:24` — the 45s poll timer is cleared in the focus-effect
  cleanup (`clearInterval(pollTimer)` at line 84) alongside channel removal and refresh-timer clear.
- `src/app/newchallengescreen.tsx:204` — the 60s clock timer returns `clearInterval` cleanup.
- **Result:** Both already correct in the current tree (fixed by the uncommitted perf work).
  No change needed.

### BF-05 — console.log flag (F-08, partial)
- `src/lib/storage.ts:112` logs upload sizes (bucket name + byte counts) — explicitly
  user-requested, contains no tokens/PII. **Result:** Intentional; retained. Sentry (F-08 proper)
  remains open pending account decision.

## Bugs fixed by the uncommitted working-tree work (verified, not yet committed — F-03)

These were fixed in the previous session and are verified present; they ride with the F-03 commit:
- Hardened `supabase/functions/send-invitation-code/index.ts` (+104 lines: validation/rate limiting).
- `supabase/config.toml` `verify_jwt = true` flip (unauthenticated function invocation rejected).
- Performance/leak fixes across 109 files (pagination, session caches, debounce, admin probe,
  performance-indexes migration).

## Verification method

Every fix above was verified by re-running the full gate suite on 2026-11-03:
`npx tsc --noEmit` (0 errors) · `npx eslint .` (0 errors) · `npx jest` (37/37) ·
`npx expo-doctor` (21/21) · `npx expo config --type public` (resolves).

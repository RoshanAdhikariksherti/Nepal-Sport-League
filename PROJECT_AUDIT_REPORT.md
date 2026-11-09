# PROJECT_AUDIT_REPORT.md — Nepal Sport League

Last updated: 2026-11-03 (Phase 1 execution)

## 1. Project Overview

React Native Expo app (Expo SDK 57, React Native 0.86.3, React 19.2.3, New Architecture) for organizing
sports leagues, challenges, grounds, and teams in Nepal. Backend is Supabase (Postgres + Auth + Storage
+ Edge Functions + Realtime). 83 screens under `src/app`, ~100 routes, navigation centralized through
`src/hooks/use-app-navigation.ts` (route map) with some literal `router.push('/...')` strings.

## 2. Architecture

| Layer | Location | Notes |
|---|---|---|
| Screens | `src/app/**` | Expo Router file-based routes |
| Navigation | `src/hooks/use-app-navigation.ts` | `Record<string,string>` route map; textual grep gives false orphan positives |
| Supabase client | `src/lib/supabase.ts` | Publishable key only; fail-fast config guard; global fetch wrapper with 12s/45s timeouts + single retry on idempotent methods |
| Auth | `src/lib/auth.ts`, `src/lib/auth-session.tsx`, `src/lib/secureStorage.ts` | SecureStore-backed session |
| Storage | `src/lib/storage.ts` | Image compression before upload; size caps enforced client-side (3 MB post-images / 2 MB others) |
| Edge Functions | `supabase/functions/**` | send-whatsapp-otp, verify-whatsapp-otp, send-invitation-code, welcome-email, delete-account; service-role secrets only server-side |
| Database | `supabase/migrations/**` | 26+ migrations |
| Schema contract | `scripts/check-schema.mjs` | Validates client RPC/table usage against migrations (62 RPCs, 28 tables pass as of 2026-11-01) |

Native folders `android/` and `ios/` exist locally but are gitignored (CNG); EAS builds run prebuild in
the cloud. `eas.json` has development/preview/production profiles, `autoIncrement: true`,
`appVersionSource: remote`.

## 3. Quality Gates (re-verified 2026-11-03 after Phase 1 fixes)

| Gate | Result |
|---|---|
| `npx tsc --noEmit` | PASS (0 errors) |
| `npx eslint .` | PASS (0 errors) |
| `npx jest` | PASS (7 suites, 37 tests) |
| `npx expo-doctor` | PASS (21/21 checks) |
| `npx expo config --type public` | PASS (resolves after ads-plugin removal) |
| Supabase RLS | RLS enabled on every table (loop migration `20260101000004_rls.sql` + explicit enables); private storage buckets with owner/captain-scoped policies |
| Secrets | Publishable key only in client; service-role keys only in Edge Functions; none in repo |

## 4. Findings Register

| ID | Severity | Finding | Status (2026-11-03) |
|---|---|---|---|
| F-01 | P0 | `ios.buildNumber` missing in app.json — App Store blocker | **FIXED** — set to `1.0.0` in app.json |
| F-02 | P0 | `react-native-google-mobile-ads` dep + plugin present with zero ad code and no AdMob IDs — iOS launch-crash risk | **FIXED** — package uninstalled, plugin removed from app.config.js; config verified |
| F-03 | P0 | ~2,155 lines of uncommitted work incl. hardened `send-invitation-code` edge function + `verify_jwt=true` flip in supabase/config.toml | **Commit-ready** — user must commit + redeploy the function (see FINAL_IMPLEMENTATION_REPORT.md) |
| F-04 | P1 | GOOGLE_MAPS_API_KEY placeholder → maps plugin skipped, Android maps degrade | OPEN — needs a real key from the user (by design the config refuses to bake a fake key) |
| F-05 | P1 | No PrivacyInfo.xcprivacy in iOS project | OPEN — needed before App Store submission |
| F-06 | P1 | No .gitattributes; CRLF churn | **FIXED** — `.gitattributes` added (LF normalization, binary exclusions) |
| F-07 | P1 | Dead WHATSAPP_WEB_* vars in .env; live WhatsApp Cloud API secrets unverifiable from repo | OPEN — Supabase dashboard check required (user) |
| F-08 | P1 | No Sentry crash reporting | OPEN — deferred: requires account/DSN choice. Single remaining `console.log` (src/lib/storage.ts:112) is an intentional user-requested upload-size log, no sensitive data |
| F-09 | P1 | On-device smoke test of 83 screens never done | OPEN — needs emulator/device (user) |
| F-10 | P2 | setInterval perf smells | **VERIFIED NON-ISSUE** — both sites (`use-live-map-challenges.ts:24`, `newchallengescreen.tsx:204`) have proper cleanup in current code |
| F-11 | P2 | @expo/ngrok | OPEN (dev-only, low priority) |
| F-12 | P2 | Tracked `.idea/` directory | OPEN (cosmetic) |
| F-13 | P2 | Duplicate `walk` icon ×17 | OPEN (cosmetic, from Phase 0 count) |
| F-14 | P2 | Stale dist/ | **NON-ISSUE** — dist/ is gitignored local build output (11 MB), not tracked |

## 5. Hardcoded / Static Data Findings

Full detail in STATIC_DATA_AUDIT.md. Summary: no mock-data fallbacks to the UI were found; Supabase
queries feed all dynamic screens. Remaining static values are legitimate (design tokens, labels,
permission strings, the maps-key gate logic).

## 6. Security Findings

- RLS on every table; storage buckets private with owner/captain-scoped policies. ✔
- Client uses publishable key only; no service-role key in repo. ✔
- Edge functions hold service-role secrets via Deno env, not in code. ✔
- `send-invitation-code` hardening (rate limiting / validation) is present in the working tree but
  **not yet committed or deployed** — see F-03. Until redeployed, the live function may still be the
  unhardened version.
- `config.toml` flips `verify_jwt = true` — matches the client sending authenticated requests.

## 7. Tool Notes

- `rnopt` does not exist on npm (404); `node-code-cleaner` crashes (missing bundled knip);
  `native-doctor` v0.8.0 works (see native-doctor-report.md, score 80/100).
- native-doctor false positives confirmed: SYSTEM_ALERT_WINDOW is debug-manifest-only;
  POST_NOTIFICATIONS merges from expo-notifications library manifest.

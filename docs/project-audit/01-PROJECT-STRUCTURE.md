# NSL Project Audit — 01 Project Structure

Read-only audit, 2026-11-15. All counts from direct enumeration.

## 1. Root layout

```
nepal-sport-league/
├── src/                        # all application source
│   ├── app/                    # 106 Expo Router route files (.tsx)
│   ├── components/             # 10 shared .tsx + ui/ (18) + storybook/ (1)
│   ├── hooks/                  # 9 hooks + 4 hook tests
│   ├── lib/                    # 33 lib modules + 15 tests + i18n/ (8 dicts)
│   └── theme/                  # 4 files (colors.ts, styles.ts, tokens.ts, theme-context.tsx)
├── supabase/
│   ├── migrations/             # 32 SQL files
│   ├── functions/              # 7 Edge Functions + _shared/whatsapp.ts
│   ├── config.toml, seed.sql, maintenance_cron.sql
│   ├── migration-ledger.json, sync_schema_migrations.sql
│   └── tests/                  # 00_stubs.sql, run_migrations.sh, test_security.py
├── scripts/                    # check-schema.mjs, supabase-migration-ledger.mjs,
│                               # codemod-themed-styles.mjs, fixup-theme-imports.mjs,
│                               # supabase-proxy.js (dev proxy → hqpaaswzpgpaqgttacam.supabase.co:54321)
├── docs/                       # 6 prior reports + NSL_COMPLETE_SCHEMA.sql (3k lines)
├── android/, ios/, dist/       # native shells + local web export (gitignored build artifacts)
├── app.json / app.config.js    # bundle com.merokitab.nepalsportleague, extra.eas.projectId (app.json:88)
├── server.js                   # static server for dist/ web export; SPA fallback; rejects POST/PUT/PATCH/DELETE
│                               #   without X-CSRF-Token + X-Requested-With (server.js:45-54); dev/demo shim
├── package.json + bun.lock + package-lock.json   # TWO lockfiles committed (see §4)
├── jest.config.js (testEnvironment 'node'), jest.setup.js, eslint.config.js, tsconfig.json
├── .env / .env.example         # env drift — see §4
└── report.txt, report2.txt, audit-report.html, remote-introspection.json   # root artifacts — see §3
```

Entry chain: `package.json "main": "expo-router/entry"` → `src/app/_layout.tsx` (provider stack, auth gating, deep-link handler) → `src/app/index.tsx` redirects to `/splashscreen` → `onboardingscreen` → `auth/login` or `/(tabs)/home`.

## 2. Source inventory by type

| Area | Files | Notes |
|---|---|---|
| `src/app` routes | 106 `.tsx` | 2 `_layout.tsx`, `index.tsx`, `+not-found.tsx`, 5 tab files (3 are 1-line re-export shims), 9 `auth/*`, 89 stack screens |
| Components | 29 `.tsx` + 1 ts (live-map-types) + `ui/index.ts` barrel | 10 root (ErrorBoundary, GlobalErrorBoundary, LazyBoundary, ThemeSelector, live-map×4, offline-gate, shimmer, stadium-floodlights), 18 in `ui/`, 1 StorybookViewer |
| Hooks | 9 ts + 4 tests | `use-app-navigation` (route table + navigate/replace/goBack) is imported by ~80 screens |
| Lib | 33 ts/tsx + 15 tests + `i18n/` 8 dicts | supabase client, auth, storage, realtime-service, rpc wrappers, caches, sanitization, schemas (zod), errors, i18n |
| Theme | 4 files | 6 named themes + system; ThemeSelector used by exactly 1 screen (appsettingsscreen) |
| Migrations | 32 SQL | oldest 20250101000000, newest 20261115000001 |
| Edge Functions | 7 + `_shared/` | see 04 §8 |
| Tests | 19 `*.test.ts` (0 component tests) | all passing; node-environment only |
| Scripts | 5 .mjs/.js | schema contract checker + ledger generator + 2 codemods + proxy |

## 3. Root artifacts (not application code)

| File | Status | What it is |
|---|---|---|
| `remote-introspection.json` | **git-tracked** | Dump of hosted DB: 36 tables, 92 functions, 15 triggers — dated ~2026-10-21 (predates message_typing, calendar_events, ground_bookings, phone_otp_codes, tournament_bracket_picks). Committing a live-schema dump is questionable hygiene. |
| `report.txt` / `report2.txt` | untracked | Two prior plain-text audit reports (2026-11-14/15). |
| `audit-report.html` | untracked | 94 KB branded HTML audit report (repo root, not in docs/). |
| `server.js` | untracked | Web-export static server; blocks all mutating HTTP without CSRF headers; hardcodes nothing secret; demo hosting shim. |
| `metadata.json` | tracked | Contains `"capabilities": ["MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API"]` — nothing in the repo uses Gemini; leftover tooling metadata. |
| `bun.lock` + `package-lock.json` | both tracked | Two different package managers' lockfiles — drift risk. |

## 4. Configuration and git hygiene

**Untracked-but-required source files** (verified via `git status --porcelain` on 2026-11-15):

- `src/lib/query-cache.ts` — the TTL/SWR cache used by `nearby.ts`, `findvenuescreen.tsx`, `findtournscreen.tsx`. The app does not build without it in a fresh clone.
- `src/lib/query-cache.test.ts`, `src/lib/network-resilience-2g.test.ts`
- `supabase/functions/send-push-notification/` — the push Edge Function (calls Expo Push API).
- `supabase/migrations/20261114000001_restrict_ground_bookings_and_bracket_picks.sql`
- `supabase/migrations/20261115000001_atomic_phone_otp_limits.sql`

**Deleted in tree but still indexed:** `docs/index.html`, `docs/rep_v1..v3.html` (`D` in git status) — pending commit.

**`.idea/` is committed** (IDE state incl. `.idea/caches/deviceStreaming.xml`, currently modified) — should be ignored.

**Env drift (names only, no values):** `.env.example` declares 14 keys; local `.env` has 6. Present locally but undocumented: `GOOGLE_IOS_URL_SCHEME`, `WHATSAPP_WEB_JWT_SECRET`, `WHATSAPP_WEB_SESSION_TIMEOUT`. Declared but missing locally: `EXPO_PUBLIC_WEB_URL`, `GOOGLE_SERVICES_JSON`, `EXPO_PUBLIC_SENTRY_DSN`, `OTP_HASH_SECRET`, `MOCK_WHATSAPP`, `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_TEMPLATE_NAME`, `WHATSAPP_TEMPLATE_LANG`, `RESEND_API_KEY`, `WELCOME_EMAIL_FROM`. Consequences: no Sentry DSN (reporting.ts stores errors locally only), WhatsApp functions depend on secrets set server-side, `app.config.js:8-11` has a placeholder-key guard so a fake Google Maps key is never baked into the manifest.

**Verified clean:** `npx tsc --noEmit` passes; `npx jest` 19/19 suites (95 tests) pass; `scripts/check-schema.mjs` static mode passes (every table/RPC the client calls exists in migrations).

## 5. Directory-level observations

- `src/app` route naming is flat and suffix-based (`*screen.tsx`) rather than nested folders — the entire navigation surface is registered in two `Stack.Protected` groups in `src/app/_layout.tsx:197-290` (~70 authenticated routes).
- `src/lib/i18n/` has 7 empty placeholder dictionaries (`export const xStrings: StringDict = {}`) — scaffolding never filled.
- `docs/` holds six prior status/fix reports, one of which (`project-complete-status.md`) already admits push delivery and e2e testing gaps — consistent with this audit's findings.
- `android/` (incl. `android/build/` gradle output) and `ios/` are regenerated native shells; `dist/` is a local web export.

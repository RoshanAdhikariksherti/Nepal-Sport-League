# NSL Production Readiness Assessment

**Last updated:** 2026-12-24 (Post Phase 3 Batches 1–5 + Final Release Readiness Polish)  
**Authoritative audit details:** `docs/audit/SUMMARY.md`, `docs/audit/04_GAP_LIST.md`, and `docs/PRODUCTION_DEPLOY_RUNBOOK.md`.

---

## Release Gate Status (Current)

| Gate | Status | Evidence |
| --- | --- | --- |
| **1: Repository, Build & Lint** | ✅ **PASS** | `tsc --noEmit` (0 errors); `eslint .` (0 errors, 0 warnings); `expo export -p web` (`npm run build`) PASS; `expo-doctor` (21/21 PASS); `preflight` (6/6 invariants PASS). |
| **2: Automated Unit, Schema & Mock Tests** | ✅ **PASS** | `jest` **60/60 suites, 791/791 tests PASS**; `test:supabase-mocks` **198 pass, 0 fail, 1 skipped** (live PG); `check-schema.mjs` PASS (145 RPCs, 35 tables); `check-qa-inventories.mjs` PASS (99 routes, 97 targets). |
| **3: Security & Backend Integrity (Local)** | ✅ **PASS (Local)** | 60/60 public tables RLS-enabled; 0 `SECURITY DEFINER` missing `search_path`; 19/19 Realtime tables covered; 0 wildcard CORS `*` headers; server-side step-up re-auth on GDPR export & account deletion; signed Cloudinary (`nsl/` prefix); free-only ground booking fail-closed launch guard (`PAYMENTS_ENABLED=false`); 11 launch sports seeded; **50 points = NPR 50** referral anti-abuse hardened. **Pending remote `supabase db push` & Edge Function deploy.** |
| **4: UI/UX, Accessibility & i18n** | ✅ **PASS** | 0 nested `<FlatList>`/`<ScrollView>` violations; 0 `Alert.alert` calls in `src/app/`; root `<ThemeProvider>` hook order fixed; **100% EN/NE bilingual coverage** across all 99 routed inventory screens + `+not-found.tsx` with instant signed-out switching. |
| **5: External Credentials & Remote Deploy** | ⏳ **PENDING OPERATOR** | Requires `supabase db push` (8 migrations `20261225000001`–`20261226000002`), Edge Function deploy + secrets (`ALLOWED_ORIGINS`, `PAYMENTS_ENABLED=false`, Cloudinary, WhatsApp OTP, Resend, `PUSH_OUTBOX_CRON_SECRET`), Google OAuth IDs, `pg_cron` (`supabase/maintenance_cron.sql`), and EAS `GOOGLE_MAPS_API_KEY` / `GOOGLE_MAPS_IOS_API_KEY` + APNs (`google-services.json` present). |
| **6: Physical Device Runtime QA** | ⏳ **PENDING DEVICE** | Requires Android & iOS EAS preview build smoke run (`docs/DEVICE_SMOKE_TEST_NEW_FEATURES.md`) before App Store / Play Store submission. |

---

## Go / No-Go Checklist

- [x] All local P0 / P1 / P2 code, security, layout, accessibility, and i18n gaps resolved (`0` broken screens/features)
- [x] Production web export build (`npm run build`), TypeScript, ESLint, Jest (`791/791`), Supabase mocks (`198/198`), `expo-doctor` (`21/21`), and `npm run preflight` (`6/6`) passing
- [x] CI workflow (`.github/workflows/ci.yml`) runs typecheck, schema check, QA inventory check, Jest, Supabase mocks, and ESLint
- [x] Deployment runbook ready (`docs/PRODUCTION_DEPLOY_RUNBOOK.md`)
- [ ] Run Step 1–4 of `docs/PRODUCTION_DEPLOY_RUNBOOK.md` against hosted Supabase (`hqpaaswzpgpaqgttacam`)
- [ ] Provision EAS env secrets (`GOOGLE_MAPS_API_KEY`, `GOOGLE_MAPS_IOS_API_KEY`, Supabase/Cloudinary keys, APNs) & build preview binaries
- [ ] Complete Android + iOS physical device smoke pass (`docs/DEVICE_SMOKE_TEST_NEW_FEATURES.md`)
- [ ] Submit production builds to Google Play Store & Apple App Store

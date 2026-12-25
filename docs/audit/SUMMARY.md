# Nepal Sport League (NSL) — Global Audit Executive Summary

**Audit Date:** 2026-12-24 (Updated after **Phase 3 — Batch 5** local execution)  
**Mode:** **Phase 3 — Batches 1–5 + Final Local Release Readiness Completed Locally.** Remote DB (`hqpaaswzpgpaqgttacam`) and Edge Functions have **NOT** been modified or deployed (no CLI/cloud tokens in container; see `docs/PRODUCTION_DEPLOY_RUNBOOK.md`).  
**Verdict:** **100% OF LOCAL CODE, SECURITY, LOCALIZATION & BUILD GATES PASS (`0` BROKEN screens/features, `100%` of `src/app/` screens incl. `+not-found.tsx` bilingual EN/NE, `npm run build` web production bundle PASS, `npm run preflight` 6/6 PASS, `0` wildcard CORS headers, step-up re-auth enforced on export/delete, `0` ESLint errors/warnings, `21/21` `expo-doctor`, `0` `.select('*')`, `0` nested scroll/FlatList violations, `0` `Alert.alert` in `src/app/`, `19/19` Realtime tables covered, `791/791` Jest tests & `198/198` Supabase mock tests PASS)** — ready for operator execution of `docs/PRODUCTION_DEPLOY_RUNBOOK.md` (pushing the 8 local migrations, setting secrets & deploying Edge Functions, provisioning EAS Google Maps/APNs/WhatsApp/OAuth credentials, and completing the physical Android/iOS smoke pass `P0-06`).

---

## 1. Scoring Formulas & Math (Post–Batch 5 Local)

- **Screen Code % (Max 100):** Real Supabase data / no mock (`25`) + Every control calls correct RPC/table/nav (`25`) + Nav/params/back (`10`) + Loading/empty/error/permission states (`15`) + Keyboard/scroll/safe-area (`5`) + Validation & role checks (`10`) + No placeholders/TODO/stubs (`10`).
  - **98 Active Routed Screens (excl. DEFERRED):** `9,723 / 98 =` **99.2%** mean static code score (**92 COMPLETE, 2 PARTIAL, 0 BROKEN, 4 BLOCKED**).
  - **All 99 Routed Screens (incl. DEFERRED):** `9,811 / 99 =` **99.1%** mean static code score (+1 `DEFERRED`: `upgradeprofilescreen.tsx`).
- **Feature % (Max 100, skip N/A & renormalize):** UI (`20`) + DB objects in `supabase/migrations/` (`15`) + Backend RPC/Edge logic (`20`) + Client wiring (`15`) + Security & RLS (`10`) + Edge cases/states (`10`) + Realtime/Push (`5`) + Tests/Runtime (`5` — **strictly 0 for device runtime since no physical device run occurred**; `3/5` where passing Jest/mock suites cover the domain).
  - **Product Features (1–248) WITHOUT DEFERRED (230 active features):** `21,567 / 230 =` **93.8%**
  - **Product Features (1–248) WITH DEFERRED (all 248 features, incl. 214–231):** `(21,567 + 420) / 248 =` **88.7%**
  - **All 20 Sections Combined (248 Features + 12 Technical Capabilities = 260 items):** **93.4% without DEFERRED** (`242` items) | **88.6% with DEFERRED** (`260` items).

---

## 2. 20-Section Rollup Table

| # | Section | Items | Complete | Partial | Broken | Blocked | Deferred | NMV | Avg % |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Authentication & Onboarding | 16 | 13 | 0 | 0 | 3 | 0 | 0 | 90.8% |
| 2 | User Profile & Account | 16 | 15 | 1 | 0 | 0 | 0 | 0 | 93.8% |
| 3 | Home, Discover & Navigation Shell | 10 | 10 | 0 | 0 | 0 | 0 | 0 | 95.7% |
| 4 | Team Management | 25 | 25 | 0 | 0 | 0 | 0 | 0 | 95.8% |
| 5 | Player Management & Discovery | 13 | 13 | 0 | 0 | 0 | 0 | 0 | 96.0% |
| 6 | Challenges & Matches | 24 | 24 | 0 | 0 | 0 | 0 | 0 | 96.0% |
| 7 | Grounds, Venues & Hybrid Booking | 18 | 13 | 0 | 0 | 5 | 0 | 0 | 85.8% |
| 8 | Ratings, Reviews & Leaderboards | 12 | 12 | 0 | 0 | 0 | 0 | 0 | 96.0% |
| 9 | Tournaments & Leagues | 18 | 18 | 0 | 0 | 0 | 0 | 0 | 96.0% |
| 10 | Social & Community Feed | 14 | 14 | 0 | 0 | 0 | 0 | 0 | 96.0% |
| 11 | Messaging & Chat | 12 | 12 | 0 | 0 | 0 | 0 | 0 | 96.0% |
| 12 | Notifications & Push | 8 | 4 | 0 | 0 | 4 | 0 | 0 | 85.0% |
| 13 | Location & Maps | 8 | 5 | 0 | 0 | 3 | 0 | 0 | 82.5% |
| 14 | Privacy, Safety & Moderation | 7 | 7 | 0 | 0 | 0 | 0 | 0 | 96.0% |
| 15 | Settings & Preferences | 6 | 6 | 0 | 0 | 0 | 0 | 0 | 96.0% |
| 16 | Referrals, Invitations & Rewards | 6 | 0 | 6 | 0 | 0 | 0 | 0 | 93.0% |
| 17 | Admin Panel | 9 | 9 | 0 | 0 | 0 | 0 | 0 | 96.0% |
| 18 | Premium, Rewarded Ads & Themes (**DEFERRED**) | 18 | 0 | 0 | 0 | 0 | 18 | 0 | 23.3% |
| 19 | Media, Sharing & External Integrations | 8 | 8 | 0 | 0 | 0 | 0 | 0 | 95.0% |
| 20 | Technical Capabilities | 12 | 10 | 1 | 0 | 0 | 0 | 1 | 86.9% |
| **ALL (excl. DEFERRED)** | **19 active sections** | **242** | **218** | **8** | **0** | **15** | **0** | **1** | **93.4%** |
| **ALL (incl. DEFERRED)** | **All 20 sections** | **260** | **218** | **8** | **0** | **15** | **18** | **1** | **88.6%** |

---

## 3. Executed Checks & Remaining Gaps by Priority

- **Executed Commands (Final Local Gate):** `npx tsc --noEmit` (**PASS — 0 errors**), `npx eslint .` (**PASS — 0 errors, 0 warnings**), `npm run build` (`expo export -p web`, **PASS**), `npm run preflight` (**PASS — 6/6 local invariants**), `node scripts/check-schema.mjs` (**PASS — 145 RPCs, 35 tables**), `node scripts/check-qa-inventories.mjs` (**PASS — 99 routes, 97 targets**), `npx jest --watchAll=false` (**60/60 suites, 791/791 tests PASS**), `npm run test:supabase-mocks` (**198 pass, 0 fail, 1 skipped live PG**), `npx expo-doctor` (**21/21 PASS**).
- **Remaining Open Gaps Count:** **2 P0** (external/runtime: `P0-05`, `P0-06`) | **1 P1** (external ops: `P1-08`) | **0 P2** (**all 8 P2 items resolved**) | **2 P3 (Deferred)**.
- **Resolved Locally in Batch 1 (Pending Remote DB Push & Edge Deploy):** `P0-01`, `P0-02`, `P0-03`, `P0-04` (launch guard), `P1-09`, `P1-10` (with **50 pts = NPR 50** confirmed) (`supabase/migrations/20261225000001`–`20261225000006` + `verify-ground-payment`).
- **Resolved Locally in Batch 2 (Pending Remote DB Push & Edge Deploy):** `P1-01` (`20261226000001`), `P1-02` (`storage-permissions.ts` + `sign-cloudinary-upload`), `P1-03` (`20261226000002`), `P1-04` (`manageteamdetailsscreen.tsx`), `P1-05` (`rpc.ts` + `teamprofiledetailscreen.tsx`).
- **Resolved Locally in Batch 3 (Client-Only — 0 Migrations/Edge Functions Changed):** `P1-06` (19 nested FlatList/ScrollView screens fixed; 0 violations locked by `batch3-layout-theme-a11y-fixes.test.ts`), `P2-01` (`ThemedAppShell` inside `<ThemeProvider>` in `_layout.tsx`), `P2-03` (final `Alert.alert` replaced in `setnewpasswordscreen.tsx`), `P2-08` (a11y + `<SafeAreaView>` on `setupprofilescreen.tsx` & `auth/callback.tsx`).
- **Resolved Locally in Batch 4 (0 Migrations Added; 5 Edge Functions Hardened Locally):** `P1-07` (`_shared/security.ts` allowlist CORS + server-side step-up re-auth on `export-account-data` & `delete-account` + client `'export-reauth'` modal), `P2-02` (90-day `Asia/Kathmandu` ground booking date picker), `P2-04` (`expo-doctor` **21/21 PASS**), `P2-06` (0 `.select('*')`, `__DEV__`-guarded logs, **0 ESLint warnings**), `P2-07` (6 superseded drafts & 2 stray root files deleted, `adminauditlogscreen.tsx` copy updated).
- **Resolved Locally in Batch 5 + Final Release Readiness (Client/Ops Tooling — 0 Migrations/Edge Functions Changed):** `P2-05` (Nepali translations for all 10 English-only auth/recovery/referral screens + `+not-found.tsx` + 3 shared auth components + auth error helpers via `src/lib/i18n/auth.ts` & `strings.ts`, instant signed-out `setLanguage()` fix in `src/lib/i18n.tsx`, English fallback & `50 points = NPR 50` preserved, 17 net new Jest tests), CI workflow hardened (`.github/workflows/ci.yml`), `.env.example` synced, `scripts/deploy-preflight.mjs` & `docs/PRODUCTION_DEPLOY_RUNBOOK.md` added, and `docs/PRODUCTION_READINESS.md` refreshed.

---

## 4. Remaining Priority Blockers (External Operator / Device Only)

1. **Remote Deployment of Local Migrations & Hardened Edge Functions:** Run Steps 1–3 of `docs/PRODUCTION_DEPLOY_RUNBOOK.md` to push `20261225000001`–`20261226000002` (8 local migrations), set Edge Function secrets (`ALLOWED_ORIGINS`, `PAYMENTS_ENABLED=false`, etc.), and deploy all updated Edge Functions.
2. **`P0-05` Native Google Maps Keys in EAS Env (`app.config.js` already wired):** Supply `GOOGLE_MAPS_API_KEY` & `GOOGLE_MAPS_IOS_API_KEY` in EAS environment variables (Step 5 of runbook).
3. **`P0-06` On-Device iOS/Android Smoke Verification:** Run Android & iOS EAS preview builds through `docs/DEVICE_SMOKE_TEST_NEW_FEATURES.md` (Step 6 of runbook).
4. **`P1-08` External Credentials & Ops Setup:** Meta/Twilio WhatsApp OTP secrets, Google OAuth client IDs, Apple APNs certs (`google-services.json` already present), `PUSH_OUTBOX_CRON_SECRET` in GitHub Secrets, and `pg_cron` (`supabase/maintenance_cron.sql`).
5. **`P0-04` Future Payment Phase:** Paid ground booking is safely locked closed for free-only launch; eSewa/Khalti integration remains a future post-launch phase once merchant credentials are ready.

---

## 5. Confidence Statement & What Was Not Audited

- **High Confidence (Static + SQL + Bundle + Unit/Mock Automated):** 100% of `src/app/` (99 screens + `+not-found.tsx`), production web export (`npm run build`), 101 local migrations, 1 remaining `P3-02` draft, 11 edge functions, RLS/SECURITY DEFINER definitions, realtime publications (`19/19` client-subscribed tables), `21/21` `expo-doctor`, `6/6` `preflight`, `0` ESLint errors/warnings, and **989 automated unit/mock tests** (`791` Jest + `198` Supabase mock) were inspected and executed directly.
- **Not Audited / Blocked Externally (Honest Exclusions):**
  1. `docs/FEATURE_MASTER_LIST.md` — **does not exist in repository**.
  2. **Live hosted Supabase project (`hqpaaswzpgpaqgttacam`)** — no live DB push, live query, or remote Edge Function deploy was run (per Global Rule 7).
  3. **Physical Android / iOS native builds** — no emulator/device runtime test executed; runtime layer scored `0`.
  4. **Third-party live credentials** — WhatsApp OTP delivery, Google OAuth redirect on device, FCM/APNs push delivery, and eSewa/Khalti webhooks.

---

## 6. Confirmed Decisions & Next Approval Gate

1. **Confirmed — Referral Reward (`50 points = NPR 50`):** User confirmed keeping the active **50 points = NPR 50** reward configuration across DB migrations (`20261225000006`), UI (`send-invitation.tsx`, `src/lib/i18n/auth.ts`), backend logic, and tests (no reversion to NPR 5).
2. **Next Step Approval Needed:** All local Phase 3 code batches (Batches 1–5) are complete and verified. Reply with explicit authorization to proceed with remote deployment (pushing the 8 local migrations `20261225000001`–`20261226000002` and deploying the 6 updated Edge Functions) and/or Batch 6 external credential provisioning & physical-device runtime QA.

---

## 7. Files Created in This Audit

- `docs/audit/00_RECONCILIATION.md` — Phase 1 inventory reconciliation, draft SQL status & sports mismatch report
- `docs/audit/01_SCREENS.md` — Phase 2A screen-by-screen audit of all 99 routed screens with exact formulas & `file:line` evidence
- `docs/audit/02_FEATURES.md` — Phase 2B feature-by-feature audit across all 20 sections (with & without DEFERRED)
- `docs/audit/03_BACKEND_AND_QUALITY.md` — Phase 2C backend cross-check + real command outputs, Phase 2D all 10 special checks, Phase 2E UI/UX audit
- `docs/audit/04_GAP_LIST.md` — Phase 2F prioritized P0–P3 gap list & batched Phase 3 fix plan
- `docs/audit/SUMMARY.md` — Phase 2G executive summary (this document)

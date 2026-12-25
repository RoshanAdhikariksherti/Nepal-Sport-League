# Phase 1: Discovery & Inventory Reconciliation

**Audit Date:** 2026-12-24 (Updated after **Phase 3 — Batch 5** local execution)  
**Scope:** Full codebase, database migration, draft SQL, edge function, storage, realtime, and configuration audit of **Nepal Sport League (NSL)**.  
**Mode:** Phase 3 — Batch 1 (`P0-01`–`P0-04` launch guard, `P1-09`, `P1-10` with confirmed `50 pts = NPR 50` reward), Batch 2 (`P1-01`–`P1-05`), Batch 3 (`P1-06`, `P2-01`, `P2-03`, `P2-08`), Batch 4 (`P1-07`, `P2-02`, `P2-04`, `P2-06`, `P2-07`), and **Batch 5 (`P2-05`: Auth & Password Reset Nepali i18n)** Completed Locally. Remote production DB (`hqpaaswzpgpaqgttacam`) and Edge Functions have **NOT** been modified or deployed.

---

## 1. Critical Input Discrepancy: Missing `docs/FEATURE_MASTER_LIST.md`

- **Finding:** `docs/FEATURE_MASTER_LIST.md` **does not exist** anywhere in the repository (verified via recursive filesystem scan across workspace root).
- **Available inventory docs found instead:**
  - `docs/SCREEN_INVENTORY.md` (header claims 98 screens, table actually lists 99 rows: `SCR-001`–`SCR-098` plus `SCR-100`, skipping `SCR-099`).
  - `docs/FEATURE_INVENTORY.md` (maps 97 feature targets across domains).
  - `docs/FEATURE_BY_FEATURE_RESULTS.md`, `docs/SCREEN_BY_SCREEN_RESULTS.md`, `docs/NSL_QA_SUMMARY.md`, `docs/PROJECT_STATUS.md`.
  - Prior audit snapshot in `docs/audit/` dated `2026-12-22` (stale relative to 13 migrations landed `2026-12-23`–`2026-12-24`, `adminauditlogscreen.tsx`, `TermsAcceptanceGate.tsx`, and cover-photo edits).
- **Impact on Phase 2B:** Because `docs/FEATURE_MASTER_LIST.md` is absent, individual banner claims (`COMPLETE` / `NEED TO VERIFY` / `IMPLEMENT LATER`) could not be read verbatim from that file. Feature sections 1–20 and numbered items (including Features 214–231 Premium / Rewarded Ads / Themes marked `DEFERRED`) are reconstructed from `docs/FEATURE_INVENTORY.md`, user-supplied feature numbering from session context, and full code/SQL discovery, with every item verified directly against source code and `supabase/migrations/`.

---

## 2. True Reconciled Counts (Derived Directly from Code)

| Asset Category | Claimed in Existing Docs | True Count in Repo | Evidence / Reconciliation Notes |
| --- | --- | --- | --- |
| `.tsx` files in `src/app/` | 98 (`docs/SCREEN_INVENTORY.md` header) | **102** | 2 layouts (`src/app/_layout.tsx`, `src/app/(tabs)/_layout.tsx`) + 1 error route (`src/app/+not-found.tsx`) + **99 routed screens** (including `src/app/index.tsx` redirect and 5 tab routes under `src/app/(tabs)/`). |
| Routed Screens | 98 header / 99 rows (`SCR-001..098, 100`) | **99** | Verified via `src/app/` walk & `scripts/check-qa-inventories.mjs` (PASS). `SCR-099` is skipped; `SCR-100` is `src/app/adminauditlogscreen.tsx`. |
| Migrations (`supabase/migrations/`) | 80 (stale `2026-12-22` audit) | **101** | 93 baseline migrations + **6 Batch 1 migrations** (`20261225000001`–`20261225000006`) + **2 Batch 2 migrations** (`20261226000001_team_members_realtime.sql`, `20261226000002_fix_transfer_captain_unique_index.sql`, local — pending approved remote DB push). **0 SQL migrations modified or added in Batches 3, 4, or 5.** |
| Unapplied Draft SQL (`supabase/drafts/`) | N/A | **1** | **Batch 4 (P2-07):** Deleted all 6 superseded draft files; only the intentionally deferred `P3-02` optimization draft (`20261222000001_single_record_detail_rpcs.draft.sql`) remains. |
| Database Tables | ~56 (older docs) | **65** | **60 `public.*` tables** + **5 `private.*` tables** (`private.audit_logs`, `private.rate_limits`, `private.platform_admins`, `private.match_events_log` / helper tables). All 60 public tables have RLS enabled. |
| Indexes | — | **87** | Defined across `supabase/migrations/*.sql` (includes GiST exclusion, partial unique indexes, and Batch 1 `idx_referral_rewards_phone_norm` in `20261225000006`). |
| Public SQL Functions / RPCs | ~145 (`check-schema.mjs`) | **189** | Client references **164** unique RPC names (`cancel_join_request` wired in Batch 2 P1-05); all Batch 1 overloads (`save_profile`, `update_team`, `create_team`, `generate_league_fixtures`) and Batch 2 `transfer_captain` resolve cleanly to single canonical signatures in `supabase/migrations/`. |
| Edge Functions (`supabase/functions/`) | 11 | **11** (+ `_shared/whatsapp.ts`, `_shared/security.ts`) | **Batch 4 (P1-07):** Added `_shared/security.ts`; all 11 Edge Functions now enforce strict origin allowlist CORS (**0** wildcard `*` headers remain), and `delete-account` & `export-account-data` enforce server-side step-up re-authentication (recent sign-in window or password verification). Preserves Batch 1 `verify-ground-payment` fail-closed gate and Batch 2 `'coach'` `team-post` role in `sign-cloudinary-upload`. Pending approved Edge Function deploy. |
| Storage Buckets (Supabase SQL) | 3 | **3** (`public = false`) | `avatars` (2 MB), `team-logos` (2 MB), `post-images` (3 MB) in `20261020000010_documented_backend.sql:1763-1767`. |
| Cloudinary Media Buckets (Active Upload Path) | — | **5** | `avatars`, `profile-covers`, `team-logos`, `team-covers`, `post-images` in `src/lib/storage.ts:6` & `supabase/functions/sign-cloudinary-upload/index.ts:12`. Signed-by-default (`src/lib/storage.ts:24`), `nsl/` namespace, `f_auto,q_auto` delivery (`src/lib/storage.ts:248`). |
| Realtime Publication Tables (`supabase_realtime`) | — | **22** in migrations | Client subscribes to **19** distinct tables; **19/19 (100%)** are now in `supabase_realtime` in local `supabase/migrations/` (`team_members` added idempotently in Batch 2 `20261226000001_team_members_realtime.sql`, pending remote DB push). |
| Jest Unit / Integration Test Suites | — | **60 suites / 790 tests** | Executed `npx jest --watchAll=false`: **60/60 suites, 790/790 tests PASS** (includes 26 Batch 1, 16 Batch 2, 5 Batch 3, 17 Batch 4, and 16 net Batch 5 i18n regression tests across `src/lib/i18n.test.ts` & `src/lib/batch5-auth-i18n.test.tsx`). |
| Supabase Mock Logic Tests | — | **198 passed, 1 skipped** | Executed `npm run test:supabase-mocks`: **198 pass, 0 fail, 1 skipped** (live local Postgres reservation test skipped; includes 9 Batch 4 CORS allowlist & step-up re-auth tests across `delete_account`, `export_account`, `push_notification`, and `welcome_email`). |
| Stray Workspace Root Artifacts | 0 | **0** | **Batch 4 (P2-07):** Deleted stray 0-byte root files `({` and `{`. |

---

## 3. Unapplied Draft SQL Reconciliation (`supabase/drafts/`)

| Draft File | Status vs `supabase/migrations/` | Production Impact |
| --- | --- | --- |
| `supabase/drafts/20261224000001_team_cover_image.draft.sql` | **DELETED & REPLACED (Batch 1)** by `supabase/migrations/20261225000002_team_cover_image_canonical.sql` | **P0-02 RESOLVED LOCALLY:** Canonical 13-arg `update_team` drops all old overloads cleanly, adds `teams.cover_path`, exposes `cover_path` in `get_team_profile`, and adds clear-cover support in `manageteamdetailsscreen.tsx`. Pending remote DB push. |
| `supabase/drafts/20261224000002_profile_cover_image.draft.sql` | **DELETED & REPLACED (Batch 1)** by `supabase/migrations/20261225000001_profile_cover_image_canonical.sql` | **P0-01 RESOLVED LOCALLY:** Canonical 10-arg `save_profile` drops all old 7/8-arg overloads cleanly, adds `profiles.cover_path` + `cover_updated_at` + 90-day lock trigger + `get_player_profile` + `private.anonymize_user` cleanup. Pending remote DB push. |
| `supabase/drafts/20261222000003_block_paid_booking_launch.draft.sql` | **DELETED & REPLACED (Batch 1)** by `supabase/migrations/20261225000004_disable_paid_ground_booking_launch.sql` | **P0-04 LAUNCH GUARD RESOLVED LOCALLY:** Fail-closed server guards on `ground_bookings`, `ground_payment_transactions`, `verify_ground_booking_payment`, and `verify-ground-payment` Edge Function (`503 payments_disabled` unless `PAYMENTS_ENABLED=true`). Free/public bookings stay open; historical paid rows preserved. Pending remote DB push & Edge Function deploy. |
| `supabase/drafts/20261222000001_single_record_detail_rpcs.draft.sql` | **NOT IN MIGRATIONS (Kept — P3-02)** | P3-02 optional post-launch optimization draft (single-record fetch RPCs for challenge/match details). |
| `supabase/drafts/20261222000002_realtime_conversation_members.draft.sql` | **DELETED (Batch 4 P2-07)** — superseded by `20261223000003` | Cleaned from repo. |
| `supabase/drafts/20261224000001_list_my_followers.sql` | **DELETED (Batch 4 P2-07)** — superseded by `20261224000001_create_list_my_followers.sql` | Cleaned from repo. |
| `supabase/drafts/20261224000002_generate_fixtures_organizer.sql` | **DELETED (Batch 4 P2-07)** — superseded by `20261224000002_tournament_fixtures_organizer.sql` | Cleaned from repo. |
| `supabase/drafts/20261224000003_leave_league.sql` | **DELETED (Batch 4 P2-07)** — superseded by `20261224000003_tournament_leave_league.sql` | Cleaned from repo. |
| `supabase/drafts/20261224000004_update_challenge.draft.sql` | **DELETED (Batch 4 P2-07)** — superseded by `20261224000004_update_challenge.sql` | Cleaned from repo. |
| `supabase/drafts/20261224000005_total_unread_count.sql` | **DELETED (Batch 4 P2-07)** — superseded by `20261224000012_total_unread_count.sql` | Cleaned from repo. |

---

## 4. Sports Catalog Reconciliation (`P1-09` — Resolved Locally in Batch 1)

1. **Canonical 11 Main Launch Sports (`supabase/migrations/20261225000005_eleven_sports_catalog_and_sizes.sql`):**
   - Existing 5 seeded sports preserved untouched with their original IDs: `1=cricket` (5–15, def 11), `2=futsal` (3–8, def 5), `3=football` (5–15, def 11), `4=basketball` (3–8, def 5), `5=volleyball` (3–12, def 6).
   - 6 missing launch categories idempotently seeded (safely reconciling dangling sport ID 6 without deleting historical references): `6=badminton` (1–4, def 2), `7=athletics` (1–12, def 1), `8=table_tennis` (1–4, def 1), `9=tennis` (1–4, def 1), `10=esports` (1–10, def 5), `11=other_sports` (1–22, def 5).
2. **Configurable Team Sizes & Dynamic Fixtures:**
   - Widened `teams.team_size`, `challenges.players_per_side`, and `matches.players_per_side` CHECK constraints to `BETWEEN 1 AND 30` (supporting singles/solo sports and larger squads), matched in `src/lib/schemas.ts` (`min(1).max(30)`), `src/app/createteamscreen.tsx`, and `src/app/manageteamdetailsscreen.tsx`.
   - Replaced hardcoded `CASE` in `public.generate_league_fixtures(UUID)` with dynamic lookup against `public.sports.default_team_size` while preserving organizer-widen & bracket logic from `20261224000002`.
   - Future configurable sports (Kabaddi, Swimming, Hockey, Boxing) remain optional future DB rows rather than mandatory launch categories.

---

## 5. Architecture & Stack Verification Summary

- **Frontend:** React Native `0.83.x` + Expo SDK `57` (`expo-router` v57), TypeScript strict mode (`npx tsc --noEmit` PASS).
- **Backend:** Supabase (Auth, PostgreSQL with RLS + `SECURITY DEFINER` RPCs, Realtime, Storage, Deno Edge Functions).
- **Media:** Cloudinary signed uploads via `sign-cloudinary-upload` Edge Function (`src/lib/storage.ts`).
- **Push:** Expo Push Service via `notification_outbox` + `process-push-outbox` Edge Function drained every 2 minutes by `.github/workflows/push-outbox.yml` (requires `PUSH_OUTBOX_CRON_SECRET` in GitHub Secrets + FCM/APNs credentials in EAS build).
- **Maps / GPS:** `expo-location` + `react-native-maps` (`src/components/live-map.native.tsx`), web fallback via Leaflet/HTML (`live-map.web.tsx`). Native Google Maps SDK key is **not configured** in `app.json`.
- **Payments:** No eSewa / Khalti / Fonepay / Stripe adapter implemented; `verify-ground-payment` is a generic HMAC webhook scaffold (`supabase/functions/verify-ground-payment/index.ts:1-3`). Paid ground booking is feature-flagged off on client (`src/lib/launch-config.ts:14`).

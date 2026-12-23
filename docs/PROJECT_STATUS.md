# NSL — Master Project Status & Completion Plan

**Audit date:** 2026-12-21
**HEAD commit:** `69e1589` — "feat: admin ground-ownership claim review UI + admin_list_ground_ownership_claims RPC (deployed to prod)"
**Method:** Read-only full audit (code + migrations + edge functions + config) backed by reproducible verification gates. No production database, secrets, or live service was modified. No migration was deployed during this audit.

> This document is the single source of truth for current status. It supersedes the
> counts and "open issues" in the 2026-12-13 audit set (`docs/SECURITY_AUDIT.md`,
> `docs/DATABASE_AUDIT.md`, `docs/FEATURE_INVENTORY.md`, `docs/TESTING_MATRIX.md`,
> `docs/PRODUCTION_AUDIT.md`, `docs/PRODUCTION_READINESS.md`). Those files retain
> detailed, still-useful analysis but are dated at an older commit; each now carries a
> pointer banner here.

---

## 0. Verification evidence (commands actually run this turn)

| Gate | Command | Result |
|------|---------|--------|
| TypeScript | `npx tsc --noEmit` | **PASS** (exit 0) |
| Lint | `npx eslint .` | **PASS** — 0 errors, 67 warnings (all `react-hooks/exhaustive-deps` on the i18n `tx` fn; benign) |
| Unit tests | `npx jest --silent` | **PASS** — 37 suites, **459/459** tests |
| DB mock tests | `npm run test:supabase-mocks` | **PASS** — 188 pass, 1 skipped, 0 fail |
| Schema contract (static) | `node scripts/check-schema.mjs` | **PASS** — 144 RPCs + 32 tables referenced by `src/` exist in migrations |
| Schema contract (live) | `node scripts/check-schema.mjs --live` | **PASS** — src-referenced RPCs/tables resolve against the hosted project |
| QA inventory | `node scripts/check-qa-inventories.mjs` | **PASS after fix** — was failing (new `adminownershipclaimsscreen` unregistered); now 98 routes / 79 feature targets |
| Full CI | `npm run ci` | chain above; **green after the inventory fix** |

**What these gates prove:** the app type-checks, lints, unit + DB-logic tests pass, and every backend object the client calls exists in migrations **and** resolves against the live Supabase project.

**What they do NOT prove:** on-device runtime behaviour, real payment capture, deployed-table/index/`proconfig` state (see §6, §9). `remote-introspection.json` in the repo root is a **stale snapshot** (lists only ~36 tables / ~100 functions — predates the Dec-12→21 migrations) and must not be read as current prod state.

---

## 1. Overall completion

Two honest numbers, because "built" ≠ "verified in production":

- **Build / code-completeness: ~82%.** Core product surface (auth, teams, players, matches, challenges, tournaments/leagues, ground booking + ownership, social posts, chat, notifications, admin, points/premium, referrals) is implemented and wired to real Supabase RPCs/tables. Dead/mock UI: essentially none.
- **Verified production-readiness: ~45%.** Blocked by zero on-device runtime verification, no real payment gateway, partial sports coverage, no integration/E2E tests, and unconfirmed deployed DB constraint state. (Crash reporting is already implemented — see §3.)

The gap between the two is **verification + a few genuine feature gaps**, not missing core plumbing.

---

## 2. Completed features (code-complete + wired to real backend)

Status legend: **COMPLETED** = implemented and calls a real RPC/table, passes static gates. **NEEDS VERIFICATION** = not yet confirmed on device / live DB.

| Area | Feature | Status | Evidence |
|------|---------|--------|----------|
| Auth | Email signup + verify | COMPLETED / NEEDS VERIFICATION | `auth/signup`, `verify-email` |
| Auth | WhatsApp OTP (send/verify) | COMPLETED / NEEDS VERIFICATION | `send-whatsapp-otp`, `verify-whatsapp-otp` fns; `verify-whatsapp.tsx` |
| Auth | Google OAuth | PARTIAL — NEEDS VERIFICATION | `login.tsx` `signInWithOAuth`; domain/redirect config is dashboard-side |
| Auth | Password reset | COMPLETED | `forgot-password`, `reset-password` |
| Auth | Invitation/referral gate | COMPLETED | `enter-invitation-code`, `20261213000001` |
| Auth | Account deletion / GDPR export | COMPLETED | `delete-account`, `export-account-data` fns |
| Onboarding | profile / sports / location / roles wizard | COMPLETED | `complete_onboarding` via `locationselectscreen.tsx:206` |
| Teams | create/edit/delete, roles, captain transfer, invites, join requests, hire, follow | COMPLETED | `create_team`, `update_team`, `invite_*`, `decide_join_request`, `create_hire_request`, `list_my_following` |
| Players | directory, profile, recruitment/open-spots, ask-to-play, ratings | COMPLETED | `search_players`, `create_team_recruitment`, `request_spot`, `rate_player` |
| Matches | create, lineup, time proposals, result submit/confirm, ratings, live score | COMPLETED | `create_challenge`, `set_match_lineup`, `submit_result`, `set_live_score` |
| Challenges | create, browse, request, decide, cancel, delete, directed challenges | COMPLETED | `create_challenge`, `decide_challenge_request`, `20261218000004` |
| Tournaments/Leagues | create→fixtures→bracket→knockout→standings→results | COMPLETED | `create_tournament`, `generate_league_fixtures`, `advance_knockout_round` (`20261218000013`) |
| Ground booking | availability, atomic booking, duplicate protection | COMPLETED | `book_ground` (GiST exclusion + partial unique + `FOR SHARE`), `20261221000003` |
| Ground ownership | claim → admin review → assign | COMPLETED | `request_ground_ownership_claim`, `admin_review_ground_ownership_claim` (`20261221000004/5`) |
| Social | team posts, feed, likes, comments | COMPLETED | `create_team_post`, `toggle_post_like`, `20261212000002` |
| Messaging | direct + match + team chat, realtime, read receipts, typing, mute | COMPLETED | `start_direct_chat`, `mark_conversation_read`, realtime `messages` |
| Notifications | in-app + push outbox + device tokens | COMPLETED / NEEDS VERIFICATION (push needs dev build) | `register_device_token`, `process-push-outbox`, `send-push-notification` |
| Premium | points-based upgrade, badges, leaderboard | COMPLETED | `redeem_points_for_premium`, `20261214000001`, `20261218000002` |
| Referral rewards | invite → verify → reward → dashboard | COMPLETED | `20261119000001`, `get_referral_dashboard` |
| Admin | dashboard, reports, moderation, ownership claims | COMPLETED | `admin_*` RPCs (all call `require_admin()`) |
| Media | Cloudinary upload + client compression + **`nsl/` namespace isolation** | COMPLETED (namespace added 2026-12-21; signed path still operational — see §7) | `storage.ts` (FOLDER_PREFIX), `sign-cloudinary-upload` |
| Monitoring | crash reporting / error telemetry (global handlers + Sentry dispatch) | COMPLETED — activate via DSN | `src/lib/reporting.ts`, wired in `_layout.tsx:363`, `auth-session.tsx`, error boundaries |

---

## 3. Pending / not-implemented features

| Feature | Status | Detail |
|---------|--------|--------|
| **Real payment gateway** (eSewa / Khalti / Stripe) | **NOT IMPLEMENTED** | A hardened, provider-agnostic HMAC verification webhook exists (`verify-ground-payment` + `verify_ground_booking_payment` RPC), but only a `hmac_generic` adapter is wired. "Paid" today = owner decision + points; **no cash payment can be captured end-to-end.** |
| **Sports coverage beyond 5** | **NOT IMPLEMENTED** | Only Cricket, Futsal, Football, Basketball, Volleyball are seeded (`20260101000002_tables.sql:17-22`) with min/max/players logic. Badminton is a **dangling reference** (id 6 in a fixtures CASE, no row). Tennis, Table Tennis, Athletics, Esports, Kabaddi, Swimming, Hockey, Boxing are **entirely absent** (no data, logic, or UI). |
| **iOS runtime** | **NEEDS VERIFICATION** | `ios/` project exists (prebuild run); never built/run on a device or simulator this cycle. |
| **Android runtime** | **NEEDS VERIFICATION** | `android/` exists; prior device install blocked by `INSTALL_FAILED_NO_MATCHING_ABIS` (see `docs/qa/SCREEN_BY_SCREEN_RESULTS.md`). |
| **On-device E2E verification of 98 screens** | **NOT EXECUTED** | All screens are `NOT EXECUTED` in the QA tracker; 0 fully tested. |
| Crash reporting / monitoring | **COMPLETED — needs activation** | `src/lib/reporting.ts` is a full, privacy-aware service: global handlers (web `error`/`unhandledrejection` + RN `ErrorUtils.setGlobalHandler`), breadcrumbs, user context, and a **Sentry-compatible HTTP dispatcher** (no SDK). Wired at `_layout.tsx:363` (`reporting.init()`), `auth-session.tsx` (`setUserContext`), `GlobalErrorBoundary`/`ErrorBoundary`/`errors.ts` (`reportError`). **Only remaining step:** set a free-tier `EXPO_PUBLIC_SENTRY_DSN` (blank = local device log only). *Correction: the 2026-12-13 docs and my earlier §3/§11 draft wrongly listed this "NOT IMPLEMENTED" — it is implemented; verify the live DSN delivery.* |
| Load / performance baseline | **NOT TESTED** | No measurements. |
| CI/CD release pipeline | **PARTIAL** | `npm run ci` gate exists; no GitHub Actions build/deploy/release automation verified. |

---

## 4. Critical bugs & high-priority findings (verified this cycle)

No new crashing bug was reproduced (no runtime). The items below are **evidence-backed risks**, not speculation:

| # | Severity | Issue | Evidence |
|---|----------|-------|----------|
| 1 | **High** | Cloudinary upload ships as **UNSIGNED by default**; authorization relies on the console upload-preset (not in source) and the client preflight is bypassable by a modified client. | `src/lib/storage.ts:20` (`USE_SIGNED_UPLOAD` default false), `storage.ts:137-141`, `.env.example:22,26` |
| 2 | **High** | Shared Cloudinary account has **no NSL folder prefix** → namespace collision with Postgram/Merokitab. | `sign-cloudinary-upload/index.ts:97` (`folder = ownerId`), `storage.ts:212,233` |
| 3 | **High** | No real payment capture — bookings/premium cannot take money end-to-end. | `verify-ground-payment/index.ts:1-3,185-187` (generic HMAC only) |
| 4 | **Medium** | `export-account-data` returns a full PII bundle with only a session JWT — no step-up re-auth for a GDPR export. | `export-account-data/index.ts:46,54,75-87` |
| 5 | **Medium** | Blanket "GRANT EXECUTE on every public function to `authenticated`" snapshots = default-open posture; safety depends on each RPC's in-body guard. | `20260101000008:15-16`, `20261020000010:1729-1730` |
| 6 | **Medium** | Edge functions log raw error objects (may leak DB/provider detail or a referral code). | `verify-whatsapp-otp/index.ts:96`, `send-invitation-code/index.ts:112`, `send-referral-invitation/index.ts:100` |
| 7 | **Medium** | `verify_jwt=false` + CORS `*` on 5 functions (JWT still required, but inconsistent with the WhatsApp origin-allowlist hardening). | `sign-cloudinary-upload`, `send-push-notification`, `delete-account`, `export-account-data`, `welcome-email` |
| 8 | **Low** | `message_typing` SELECT `USING (true)` for all authenticated — presence/typing privacy leak. | `20261023000001:95-99` |
| 9 | **Low** | No Cloudinary delivery-time optimization (`f_auto`/`q_auto` absent) → heavier payloads on 2G. | `storage.ts:233` |
| 10 | **Low** | `get_booked_slots` / `get_ground_available_slots` granted to `anon` (public slot disclosure — likely intended). | `20261221000003:535,634` |

**Previously-flagged P0s (2026-12-13) now RESOLVED by later migrations:** leagues/league_teams RLS (`leagues.*`/`league_teams.*` policies present), RPC/schema drift (`check:schema --live` passes), phone-verification/`norm_phone`, `team_member_invites` ghost ref, destructive `mark_message_read(int,uuid)` dropped (`20261025000002:171`).

---

## 5. Security posture (DB layer) — verified findings

| Control | Verdict | Evidence |
|---------|---------|----------|
| RLS on every `public.*` table | **PASS** | `20260101000004_rls.sql` loop + explicit `ENABLE RLS` on all later tables |
| Booking race / double-booking | **SAFE** | GiST exclusion `ground_bookings_no_overlap` + partial unique `ground_bookings_active_slot_uq` + `FOR SHARE`; direct writes revoked (`20261216000002`) |
| Ownership verification | **SAFE** | Only `admin_review_ground_ownership_claim` assigns `owner_id`, gated by `require_admin()`; deterministic `FOR UPDATE` lock order (`20261221000004`) |
| Payment bypass | **SAFE (DB layer)** | `verify_ground_booking_payment` is `service_role`-only; server recomputes expected amount; no client path to `confirmed`+`paid` |
| Privilege self-elevation | **BLOCKED** | Admins only in `private.platform_admins` (RLS + revoke); no `add_admin` RPC; all `admin_*` call `require_admin()` |
| SQL injection in RPCs | **NONE** | All `EXECUTE format()` uses `%I`/introspection, never user input |
| `SECURITY DEFINER` search_path | **PASS in final schema** | 4 legacy unpinned defs all superseded/dropped; convention `search_path=''` honored |
| Secrets in repo | **NONE** | `.env` gitignored; only publishable key in `.env`; no `api_secret`/`api_key` in `src/` |

**Residual (needs live check):** confirm on prod that the GiST exclusion index + partial unique exist and are `VALID`, that no live SD function lacks `search_path`, that the `int` overload of `mark_message_read` is gone, and that `verify_ground_booking_payment` is not reachable by `anon`/`authenticated` roles.

---

## 6. Database status

- **78 migrations**, forward-only, ledger-tracked (`supabase/migration-ledger.json`).
- ~38+ public tables + `private.*` (platform_admins, audit_log, rate_events, user_home, phone_otp_ip_events).
- **144 RPCs** referenced by the client, all resolving static + live.
- Realtime publication covers messages, notifications, matches, match_results, challenge_requests (+ gaps closed in `20261218000012`).
- Performance indexes (`20261101000002`): trigram GIN search, notifications-unread partial, messaging/booking composites.
- **Deployment caution (known):** hosted project has an **out-of-order migration history** (a later version was applied before an earlier one). Do **not** run a blanket `supabase db push`. Apply single idempotent migrations via `supabase db query --remote --yes --file <m.sql>` and insert only that version's row into `supabase_migrations.schema_migrations`. Never run the full `sync_schema_migrations.sql`.

---

## 7. Cloudinary / media status

- **Namespace isolation: DONE (2026-12-21).** `src/lib/storage.ts` now uploads to folder `nsl/<ownerId>` and `getImageUrl` reconstructs `…/upload/nsl/<path>`, while the value stored in Supabase stays `<uuid>/<file>` (so the `avatar_path`/`logo_path`/`image_path` CHECK constraints are untouched — no migration). `sign-cloudinary-upload` uses the matching `CLOUDINARY_FOLDER_PREFIX` (default `nsl`). Covered by new tests in `storage.test.ts` (6/6).
- **Signed path exists** (`sign-cloudinary-upload`, JWT + owner/team-role checks, server-fixed folder, `allowed_formats`) but is **still off by default** (`EXPO_PUBLIC_CLOUDINARY_SIGNED_UPLOAD=false`).
- **Unsigned path** is what ships: client posts directly to Cloudinary with a preset. Security therefore depends on the console preset config, which is not in the repo. → **Remaining step: set `EXPO_PUBLIC_CLOUDINARY_SIGNED_UPLOAD=true` in the production build and deploy `sign-cloudinary-upload` with its secrets.** (Code already supports both; this is an ops/config change, not a code gap.)
- Client-side compression is real (`compressImage`, per-bucket max dims, quality 0.68), skipped on web.
- Delivery URLs still have no Cloudinary transform flags (no `f_auto`/`q_auto`).
- **Cannot verify statically:** actual preset restrictions, whether prod build sets `SIGNED_UPLOAD=true`, whether `sign-cloudinary-upload` is deployed with secrets, and whether the account is truly shared.

---

## 8. Android / iOS runtime status

- Project uses `expo-dev-client`, committed `android/` + `ios/` (prebuild done), `eas.json` with development/preview/production profiles → it is a **development-build / EAS workflow, not Expo Go**.
- **Expo Go limitations (confirmed from deps):** `react-native-maps` (live map) and **remote push notifications** do NOT work in Expo Go — they require a dev/EAS build. Reanimated 4 + worklets recommend a dev build too.
- **No device run this cycle.** Android install previously blocked by ABI mismatch; iOS never built. Treat all runtime behaviour as **NEEDS VERIFICATION**.

---

## 9. Production deployment status

- Supabase project is deployed and live (schema contract passes `--live`). Recent commits state admin ownership RPC + migrations were deployed to prod.
- Edge functions: 11 present; deployment of each to the hosted project was **not re-confirmed this cycle** (needs `supabase functions list` / dashboard).
- **No production database write, migration deploy, or secret change was made during this audit.**

---

## 10. Remaining tasks — priority order

**P0 — before any real users / launch**
1. Run `check:schema:live` + a live introspection to confirm booking exclusion index, ownership/payment constraints, SD `search_path`, and `mark_message_read(int)` removal are actually applied on prod. Regenerate `remote-introspection.json`.
2. Decide payment strategy: integrate a real gateway (eSewa/Khalti) behind the existing webhook, or explicitly ship "no cash payments" for launch and disable paid-slot UI.
3. On-device smoke test of core journeys on an Android dev build (auth → team → challenge → match → result → booking), then iOS.

**P1 — security hardening**
4. ~~Add `nsl/` folder prefix to Cloudinary~~ **DONE 2026-12-21** (code + tests). Remaining: set `EXPO_PUBLIC_CLOUDINARY_SIGNED_UPLOAD=true` in the prod build and deploy `sign-cloudinary-upload` with secrets (ops/config, not code).
5. Add step-up re-auth (or confirm requirement) for `export-account-data`.
6. Redact raw error logging in the 3 edge functions; align CORS to the origin-allowlist helper across all functions.
7. Close `message_typing` open read; review anon grants on slot-availability RPCs.

**P2 — completeness**
8. Seed the remaining sports (Badminton, Tennis, Table Tennis, Athletics, Esports, Kabaddi, Swimming, Hockey, Boxing) with per-sport min/max + scoring, or trim the marketing scope.
9. Add integration / RLS / E2E test coverage (currently unit + DB-mock only).

**P3 — release infra**
10. ~~Crash reporting (Sentry)~~ **ALREADY IMPLEMENTED** (`src/lib/reporting.ts`) — set a free-tier `EXPO_PUBLIC_SENTRY_DSN` to activate remote delivery.
11. Monitoring dashboards, CI build/deploy pipeline, store metadata, rollback procedure.

---

## 11. Final production-readiness assessment

**Verdict: NOT production-ready for public launch — but close on the code side.**

The architecture is genuinely strong and secure-by-default at the data layer (RLS everywhere, atomic booking, admin-gated ownership, service-role payment confirmation, no self-elevation, no injection, no committed secrets), and the build passes every static/DB-logic gate. What separates it from launch-ready is **verification and a small number of real gaps**:

- Zero on-device runtime verification (both platforms).
- No real payment capture (feature is partial).
- Sports coverage is 5/14 of the stated roadmap.
- Cloudinary ships unsigned by default (namespace isolation now **added**; signed is an ops/config flag).
- E2E tests absent and deployed edge-function/constraint state unconfirmed. (Crash reporting is **implemented** — only needs a DSN to send remotely.)

**Recommended path:** P0 items 1–3 first (live DB confirm + payment decision + one Android dev-build smoke pass). That alone moves verified-readiness materially and turns most "NEEDS VERIFICATION" rows into evidence.

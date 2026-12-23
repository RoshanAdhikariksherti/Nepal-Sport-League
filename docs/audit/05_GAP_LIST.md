# Phase 5 — Prioritized Gap List

P0 = crashes/security/core-flow-broken · P1 = missing core behavior · P2 = missing states/validation/polish · P3 = nice-to-have.

## P0 — must fix before real users

**Status legend:** ✅ FIXED (code, gates green) · ✅ APPLIED (DB write done + verified) · 🟦 DRAFTED (not pushed — needs approval) · ⛔ OPEN.

| ID | Title | Status | Evidence / what changed | Remaining |
|---|---|---|---|---|
| G-01 | Paid ground booking mislabels pending/unpaid as "Confirmed & in schedule" | ✅ FIXED | `bookgroundscreen.tsx`: `handleConfirmBooking` now branches on `is_paid` (RPC returns uuid only; branch is driven by `is_paid` per mig `20261221000003:420-489`); added `bookingOutcome()` + status pills; `loadMyBookings` includes `pending_owner_approval`/`awaiting_payment`. tsc 0 / touched-path jest 27 pass / eslint 0. | Runtime: device confirm pending vs confirmed messaging. Cash capture still G-02. |
| G-02 | No real payment gateway | ✅ FIXED (client) · 🟦 backend DRAFTED | Chose "disable paid UI for launch": `src/lib/launch-config.ts` `PAYMENTS_ENABLED` (default false) gates paid ground booking in `bookgroundscreen.tsx` (handler early-return + honest CTA label); free/public booking unaffected. Premium is points-only (`redeem_points_for_premium`) — no cash UI existed to disable. Backend reject **drafted** in `supabase/drafts/20261222000003_block_paid_booking_launch.draft.sql` (BEFORE INSERT guard on `ground_bookings`, **NOT executed**). tsc 0 / jest 32 pass / eslint 0. | Apply backend draft after approval (DB write); deploy `verify-ground-payment` reject or leave un-deployed. Device: paid ground → "Paid booking unavailable"; free still books. |
| G-03 | Live chat unread counts broken (realtime reverse-gap) | ✅ APPLIED | Idempotent DO-block from `supabase/drafts/20261222000002_realtime_conversation_members.draft.sql` run on remote project `hqpaaswzpgpaqgttacam` via SQL editor (2026-12-22). Verified: `pg_publication_tables` now returns `conversation_members` (1 row). No replica-identity/RLS change needed. | Runtime: 2-device live-unread test (read on device A → badge updates on device B without refresh). |
| G-04 | Map view non-functional without SDK key + dev build | ⛔ OPEN | `live-map.native.tsx:1`, `ground-location.ts` (URL helpers only) | Add Google Maps SDK key/config; verify in dev build. Effort M. |
| G-05 | Cloudinary ships unsigned; authz relies on console preset (bypassable) | ✅ FIXED | `storage.ts:20` flipped to secure-by-default (`USE_SIGNED_UPLOAD = env !== 'false'`); signed via `sign-cloudinary-upload` unless explicitly disabled. +2 tests. tsc 0 / storage jest 8 pass / eslint 0. | Ops: deploy `sign-cloudinary-upload` with secrets (folder prefix `nsl` match) for prod — tracked under G-09. Dev opt-out documented. |

**P0 remaining after this cycle:** **G-04** (map SDK key + dev build) is the only untouched P0. **G-02** is now ✅ client-disabled for launch (paid booking blocked in-app; premium is points-only) with a 🟦 backend guard **drafted, not executed**. G-03 ✅ APPLIED (verified). G-01/G-05 ✅ code-complete + gate-green. All still need one device pass to lift Final%.

## P1 — missing core behavior / config

| ID | Title | Affected | Evidence | Action | Effort |
|---|---|---|---|---|---|
| G-06 | WhatsApp OTP needs live provider creds + fn deploy | verify-whatsapp | send/verify-whatsapp-otp fns | Configure provider, deploy fns, device OTP round-trip | M |
| G-07 | Google OAuth needs Supabase provider config | login | auth.ts:153/168 | Enable Google provider + redirect domains; test | S |
| G-08 | Push notifications need dev build + APNs/google-services | notifications | push-notifications.ts:51 guards missing config | Provision push certs; confirm fn deploy | M |
| G-09 | Edge function deployment to prod unconfirmed | referral/delete/export/push | PROJECT_STATUS §9 | `supabase functions list` + redeploy as needed | S |
| G-10 | export-account-data: no step-up re-auth for PII | appsettings | export-account-data/index.ts:46 | Add re-auth or document accepted risk | M |
| G-11 | Admin screens read via raw table/count instead of admin_* RPC | admindashboard, manageplayers | admindashboardscreen.tsx:64, manageplayerscreen.tsx:111 | Move to require_admin()-guarded RPCs | M |

## P2 — states / validation / polish

| ID | Title | Affected | Evidence | Action |
|---|---|---|---|---|
| G-12 | 24 orphaned/dead public RPCs (unused scaffolding) | backend | see Phase 3 list | Delete or wire; user rule = no dead code |
| G-13 | Error states as toast/Alert only, no persistent ErrorState+retry | managematch, lineup, rateindividual, livescore | managematchscreen.tsx:118, lineupscreen.tsx:238, rateindividualplayerscreen.tsx:147, livescorescreen.tsx:217 | Add inline error + retry |
| G-14 | Missing client rate-limits on several write RPCs | teaminvite, hire, rating, owner portal | teaminvitescreen.tsx:540, hirerequestsscreen.tsx:108, matchratingscreen.tsx:161, groundownerportalscreen.tsx:307 | Add client guard (server has some) |
| G-15 | keyboardShouldPersistTaps missing on result score inputs | matchresultsubmit | matchresultsubmitscreen.tsx:333 | Add prop |
| G-16 | Bracket deep-round auto-fill heuristic mis-maps | bracketscreen | bracketscreen.tsx:218-237 | Fix round mapping |
| G-17 | `as any` route pushes / 94 any-casts | teammatches + global | teammatchesscreen.tsx:317 | Type route params |
| G-18 | Badminton dangling reference | fixtures SQL | 1 hit, mig 20260101000002 CASE | Remove or seed |
| G-19 | fetch deps omit `tx` → stale i18n messages | fixtures, results | fixturesscreen.tsx:149, resultsscreen.tsx:162 | Add dep |
| G-20 | Realtime tables published but unused (favorite_votes, ground_ownership_claims, ground_payment_transactions) | backend | Phase 3 | Remove from publication or subscribe |

## P3 — nice-to-have

| ID | Title | Action |
|---|---|---|
| G-21 | Seed remaining sports (Tennis, Table Tennis, Athletics, Esports, Kabaddi, Swimming, Hockey, Boxing) w/ min/max/scoring | add migrations + per-sport logic, or trim marketing scope |
| G-22 | Integration / RLS / E2E test coverage | add Supertest/Playwright suites |
| G-23 | Cloudinary delivery transforms (`f_auto`/`q_auto`) | add to getImageUrl |
| G-24 | Redact raw error logging in 3 edge fns; align CORS allowlist | verify-whatsapp-otp:96, send-invitation-code:112, send-referral-invitation:100 |
| G-25 | Sentry DSN activation for crash reporting | set EXPO_PUBLIC_SENTRY_DSN |
| G-26 | CI build/deploy/release pipeline + store metadata | add GitHub Actions |

# NSL Completion Audit — SUMMARY

**Date:** 2026-12-22 · **HEAD:** `69e1589` · Audit was **read-only** (no app code changed; only files under `docs/audit/` created). Gates re-run live this turn.

> **Post-audit remediation (same day):** four P0 gaps addressed — **G-01** (booking-state honesty) ✅ fixed, **G-05** (Cloudinary signed-by-default) ✅ fixed, **G-03** (chat realtime) ✅ **APPLIED** to the remote DB (`conversation_members` now in `supabase_realtime`, verified 1 row), **G-02** (payment gateway) ✅ **client-disabled for launch** (paid ground booking blocked in-app; premium is points-only) with a 🟦 backend guard **drafted, not executed**. Code changes re-gated (tsc exit 0, touched-path jest pass, eslint 0). Remaining P0: **G-04** (map SDK key). See `05_GAP_LIST.md` P0 table.

## 1. Overall completion

| Metric | Formula | Value |
|---|---|---|
| **Screens — avg Code%** | Σ(checks1-7)/90 across 98 screens | **97.2%** |
| **Screens — avg Final%** | Σ(checks1-8)/100; check8=0 for all | **87.5%** |
| **Features — avg** | layer-weighted across core+newer (21 newer + core) | **≈86%** |
| **Build / code-completeness** | — | **~82–90%** |
| **Verified production-readiness** | capped by 0 device runs + payment/OAuth/map/push gaps | **~45%** |

The 9.7-point screen gap (97.2 → 87.5) is **entirely** the missing runtime/screenshot evidence — the app was **never run on a device this cycle**. The code itself type-checks, lints clean, and passes 467 tests.

## 2. Per-category (screens)

| Category | Screens | Avg Code% | Avg Final% |
|---|---|---|---|
| Auth & Onboarding | 16 | 89.1 | 80.2 |
| Tabs / Profile / Settings / Notifications | 12 | 100 | 90 |
| Teams | 13 | 98.2 | 88.4 |
| Matches & Challenges | 17 | 98.1 | 88.3 |
| Tournaments & Leagues | 11 | 99.6 | 89.6 |
| Players & Grounds | 12 | 99.2 | 89.3 |
| Social / Admin / Other | 17 | 98.2 | 88.4 |
| **All** | **98** | **97.2** | **87.5** |

## 3. Counts by status

| Status | Screens | Features |
|---|---|---|
| ✅ DONE | 92 | ~4 (follow, core messaging-list, login, onboarding) |
| 🟡 PARTIAL | 5 | ~16 |
| 🟠 STARTED | 0 | 1 (map view) |
| ❌ MISSING | 0 | 0 |
| 🐞 BROKEN | 0 | 0 |
| 🔍 UNVERIFIED | 1 (mapview) | — (all runtime-unverified) |

## 4. Top-10 blockers

1. ~~No real payment gateway~~ — **G-02 ✅ client-disabled for launch** (paid booking blocked in-app via `launch-config`; premium points-only). 🟦 backend guard drafted, pending your approval.
2. ~~Paid booking UI lies~~ — **G-01 ✅ FIXED** (pending/unpaid/confirmed now shown honestly; device-confirm still pending).
3. **Zero device runtime verification** — caps every Final% and all launch GOs. ⛔ OPEN
4. ~~Live chat unread broken~~ — **G-03 ✅ APPLIED** (`conversation_members` added to realtime publication, verified). Device-confirm via 2-device live-unread test still pending.
5. **Map view non-functional** — needs Google Maps SDK key + dev build (G-04). ⛔ OPEN
6. ~~Cloudinary ships unsigned~~ — **G-05 ✅ FIXED** (signed by default; deploy `sign-cloudinary-upload` w/ secrets = G-09).
7. **WhatsApp OTP / Google OAuth / Push** — need provider creds + deploy + device test (G-06/07/08). ⛔ OPEN
8. **Edge fn prod deployment unconfirmed** (G-09). ⛔ OPEN
9. **24 dead/orphaned RPCs** — violates "no dead code" (G-12). ⛔ OPEN
10. **Only 5 sports** of the advertised roadmap; Badminton dangling (G-18/21). ⛔ OPEN

## 5. Completed vs remaining

**Completed (code + wired, gates green):** auth (email), onboarding wizard, full teams suite, players/recruitment, matches/challenges/results/ratings/lineup, tournaments/leagues/fixtures/standings/bracket, grounds booking+ownership+owner portal (logic), social posts/feed/likes/comments, messaging (core), notifications (in-app), points/premium (points-based), referrals, admin suite, block/report, privacy, account deletion/export (logic), media upload (namespace isolated).

**Remaining:** P0 — **G-01 ✅ fixed**, **G-05 ✅ fixed**, **G-03 ✅ applied to remote DB (verified)**, **G-02 ✅ client-disabled (backend guard 🟦 drafted)**; still OPEN: **G-04** (map SDK key). P1 (6): WhatsApp/OAuth/push config+deploy, fn deploy confirm, export re-auth, admin RPCs. P2 (9): dead RPCs, error states, client rate-limits, keyboard/bracket/i18n-deps/any-casts/badminton. P3 (6): more sports, E2E tests, CDN transforms, log redaction, Sentry DSN, CI/CD.

## 6. Confidence statement

- **~95% of screen scores are backed by code evidence** (file reads + gates + grep). 
- **~5% UNVERIFIED** (runtime behaviour, real-time firing, payment capture, map render).
- **0% runtime-verified** — a device/emulator pass + screenshots is required to convert any "PARTIAL/NEEDS VERIFICATION" into launch-confirmed DONE and to raise Final% above 90.

## 7. What to do next (one-page checklist, in order)

1. **Live DB confirm** — `check:schema:live` + introspection; verify booking exclusion index, ownership/payment constraints, SD search_path on prod; regenerate `remote-introspection.json`.
2. ~~Decide payments~~ **G-02 ✅ client-disabled for launch** (paid booking blocked in-app; premium points-only). Optional hardening: apply the 🟦 backend guard draft `supabase/drafts/20261222000003_block_paid_booking_launch.draft.sql` (needs DB approval). Real gateway (eSewa/Khalti) becomes a post-launch feature.
3. **One Android dev-build smoke pass** — auth → team → challenge → match → result → booking → chat → map.
4. ~~Apply chat-realtime draft~~ **G-03 ✅ APPLIED** on remote `hqpaaswzpgpaqgttacam` via SQL editor; verified `conversation_members` in `supabase_realtime`. Next: 2-device live-unread smoke test.
5. **Configure + deploy** WhatsApp, Google OAuth, push, signed Cloudinary; confirm all 11 edge fns live.
6. **Delete/wire the 24 dead RPCs** and fix P2 error states/rate-limits.
7. Then re-run this audit with screenshots to lift Final%.

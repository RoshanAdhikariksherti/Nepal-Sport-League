# NSL Production Readiness Assessment

**Last updated:** 2026-12-21 (was 2026-12-13)
**HEAD commit:** `69e1589`
**Authoritative detail:** see `docs/PROJECT_STATUS.md` (master completion plan). This file is the release-gate view.

> **What changed since 2026-12-13:** most P0 blockers listed in the previous version are
> now resolved by the Dec-13→21 migrations. Specifically: leagues / league_teams RLS
> policies exist; the RPC↔schema drift is gone (`check:schema --live` passes — 144 RPCs +
> 32 tables resolve against the live project); the destructive `mark_message_read(int,uuid)`
> was dropped (`20261025000002:171`); phone-verification / `norm_phone` and the
> `team_member_invites` ghost reference are no longer open. Hybrid ground booking,
> ownership claim→admin review, points/premium, community clubs, and expanded tournaments
> shipped.

---

## Release Gate Status (current)

| Gate | Status | Notes |
|------|--------|-------|
| **1: Repository / build** | ✅ PASS | tsc 0 errors; eslint 0 errors (67 benign warnings); jest 459/459; supabase-mocks 188 pass |
| **2: Application runtime** | ❌ NOT VERIFIED | 98 screens, 0 on-device tested; Android install previously ABI-blocked; iOS never built |
| **3: Backend integrity** | ⚠️ NEARLY PASS | Static + live schema contract green; **needs live introspection** to confirm booking exclusion index, ownership/payment constraints, SD `search_path`, edge-function deploy state |
| **4: Security (DB layer)** | ✅ STRONG | RLS everywhere, atomic booking, admin-gated ownership, service-role payment, no self-elevation, no injection, no committed secrets |
| **4b: Security (app/media)** | ⚠️ ISSUES | Cloudinary unsigned default + no namespace; no step-up on GDPR export; CORS `*`/raw-error logs on functions |
| **5: Quality** | ⚠️ PARTIAL | Unit + DB-logic tests strong; **no integration / RLS / E2E / component tests** |
| **6: Performance** | ❌ NOT TESTED | No measurements |
| **7: Release infra** | ❌ MISSING | No crash reporting / monitoring / verified CI deploy pipeline |

**Overall: NOT PRODUCTION-READY** — gated on runtime verification (§2), payment decision (§3), live DB confirmation, and release infra (§7). Core plumbing is complete and secure.

---

## Gate detail

### Gate 1 — build/quality (PASS)
Reproducible: `npx tsc --noEmit` / `npx eslint .` / `npx jest` / `npm run test:supabase-mocks` / `node scripts/check-schema.mjs --live` / `node scripts/check-qa-inventories.mjs` — all green after registering `adminownershipclaimsscreen` (98 routes).

### Gate 2 — runtime (the real blocker)
No screen has device evidence. Live map and remote push require a **development/EAS build** (not Expo Go). Needs: one Android dev-build smoke pass of auth → team → challenge → match → result → booking → ownership claim, then iOS.

### Gate 3 — backend (confirm on prod)
Source says booking/double-booking, ownership, and payment are safe. Confirm live:
- `ground_bookings_no_overlap` (GiST) + `ground_bookings_active_slot_uq` exist and are VALID.
- `verify_ground_booking_payment` not callable by `anon`/`authenticated`.
- No live SECURITY DEFINER function missing `search_path`.
- Regenerate the stale `remote-introspection.json`.

### Gate 4 — security
- **DB:** strong (see PROJECT_STATUS §5).
- **App/media fixes:** flip Cloudinary to signed + `nsl/` prefix; redact raw error logs; align CORS to the existing origin-allowlist helper; add step-up re-auth for `export-account-data`.

### Gate 5 — testing
Add integration/RLS/E2E coverage; today only unit + DB-mock exist.

### Gate 7 — release infra
Crash reporting (Sentry), monitoring, CI build/deploy, store metadata, documented rollback.

---

## Go/No-Go

**Minimum viable (soft launch) — remaining:**
- [x] Build gates green
- [x] DB-layer security verified in source
- [ ] Live DB constraint/function-state confirmation
- [ ] Payment decision (integrate gateway OR ship "no cash" and disable paid UI)
- [ ] Core journeys verified on an Android dev build
- [ ] Core journeys verified on iOS
- [ ] Cloudinary signed + namespaced
- [ ] Crash reporting configured

**Full production:** all above + E2E suite + load baseline + CI/CD + store approval + tested rollback.

---

## Recommendation

**DO NOT launch to the public yet.** The codebase is architecturally sound and the previous P0 list is resolved. The path to readiness is short and concrete: (1) confirm live DB state, (2) make the payment decision, (3) run one device smoke pass per platform, (4) harden Cloudinary. See `docs/PROJECT_STATUS.md` §10 for the prioritized task list.

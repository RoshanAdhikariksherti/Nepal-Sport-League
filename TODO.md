# NSL — TODO (prioritized, evidence-based)

**Updated:** 2026-12-21 · HEAD `69e1589` · source of truth: `docs/PROJECT_STATUS.md`

## P0 — before public launch
- [ ] **Live DB confirmation** — introspect prod to verify `ground_bookings_no_overlap` (GiST) + `ground_bookings_active_slot_uq` exist and are VALID; `verify_ground_booking_payment` not callable by `anon`/`authenticated`; no live SECURITY DEFINER function missing `search_path`; `mark_message_read(int,uuid)` overload gone. Regenerate the stale `remote-introspection.json`.
- [ ] **Payment decision** — integrate a real gateway (eSewa/Khalti) behind `verify-ground-payment`, OR explicitly ship "no cash payments" and disable paid-slot/premium-cash UI.
- [ ] **Android dev-build smoke test** — auth → team → challenge → match → result → booking → ownership claim (prior install blocked by `INSTALL_FAILED_NO_MATCHING_ABIS`).
- [ ] **iOS dev-build smoke test** — never built this cycle.

## P1 — security hardening
- [ ] Cloudinary: default to **signed** uploads (`EXPO_PUBLIC_CLOUDINARY_SIGNED_UPLOAD=true`) + add **`nsl/`** folder prefix (`storage.ts`, `sign-cloudinary-upload/index.ts`).
- [ ] Step-up re-auth (or documented requirement) for `export-account-data`.
- [ ] Redact raw error logging in `verify-whatsapp-otp:96`, `send-invitation-code:112`, `send-referral-invitation:100`.
- [ ] Align CORS to the existing origin-allowlist helper across all functions (5 currently `*`).
- [ ] Close `message_typing` open SELECT (`20261023000001:95-99`); review anon grants on slot-availability RPCs.

## P2 — completeness
- [ ] Seed remaining sports with per-sport min/max + scoring: Badminton, Tennis, Table Tennis, Athletics, Esports, Kabaddi, Swimming, Hockey, Boxing (or trim scope).
- [ ] Add integration / RLS / E2E / component test coverage (only unit + DB-mock exist today).
- [ ] Resolve the mislabeled sport comments in `generate_league_fixtures` CASE.

## P3 — release infrastructure
- [ ] Crash reporting (Sentry) + monitoring.
- [ ] CI build/deploy pipeline (`.github/` present but release automation unverified).
- [ ] Store metadata, signing, documented rollback procedure.

## Housekeeping
- [ ] Consolidate the 3 parallel doc sets (`docs/`, `docs/report/`, `docs/qa/`) to remove duplication — `docs/PROJECT_STATUS.md` is now canonical.
- [ ] Clean up the `audit/` scratch directory (one-off probe scripts, screenshots) or move under `docs/qa/`.

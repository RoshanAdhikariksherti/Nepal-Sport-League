# NSL Production Readiness Assessment

**Date:** 2026-12-26  
**Overall Verdict:** **CODE & WEB READY / PRODUCTION DEPLOYMENT BLOCKED ON EXTERNAL CREDENTIALS & DEVICE SMOKE TEST**

## Ready / Verified
- Full CI gate green (`npm run ci` exit 0: TypeScript, 804 Jest tests, 205 Edge Function tests, static schema, QA inventories, preflight).
- Live Supabase schema contract green (`npm run check:schema:live`: 144 RPCs + 35 tables).
- All 13 concrete themes + `system` complete with WCAG AA contrast verification and hardcoded-color cleanup across UI components.
- Zero dummy/mock production data; free-only ground booking launch guard active; signed Cloudinary uploads with `nsl/` namespace isolation active.
- Live Expo web runtime verified cleanly on `http://localhost:8081`.

## Remaining Blockers Before Public Launch (External / Ops)
1. **Provision `SUPABASE_ACCESS_TOKEN` & deploy Edge Functions:** Deploy `verify-ground-payment`, `export-account-data`, `send-push-notification` (currently `404` on prod) and redeploy `sign-cloudinary-upload`, `delete-account`, `welcome-email` (currently serving old `*` CORS on prod).
2. **Apply pending local SQL migrations (`20261226000003`–`000005`)** individually against `hqpaaswzpgpaqgttacam` via `supabase db query --remote --yes --file <file>` (never blanket `db push`).
3. **Provision EAS/store secrets:** `GOOGLE_MAPS_API_KEY`, `GOOGLE_MAPS_IOS_API_KEY`, `google-services.json`, `EXPO_TOKEN`, and optional `EXPO_PUBLIC_SENTRY_DSN`.
4. **Native device smoke tests:** Run end-to-end authenticated journeys on physical/emulated Android and iOS dev builds (`expo-dev-client`).

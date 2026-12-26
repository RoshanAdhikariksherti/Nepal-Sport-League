# NSL Testing Report

**Date:** 2026-12-26

## Executed Test & Verification Gates

| Command | Result | Details |
|---------|--------|---------|
| `npm run typecheck` | **PASS** | 0 TypeScript errors |
| `npm run lint` | **PASS** | 0 errors, 0 warnings across repository |
| `npx jest src/theme/theme-catalog.test.ts --watchAll=false` | **PASS** | 5/5 tests (all 13 theme palettes, WCAG AA contrast >= 4.5:1, non-navy leak checks, `applyLegacyTheme`, 7-day unlock expiry) |
| `npm test -- --watchAll=false` | **PASS** | 62/62 suites, 804/804 tests passing |
| `npm run test:supabase-mocks` | **PASS** | 205 pass, 1 skipped (requires local PG/Docker), 0 fail |
| `npm run check:schema` | **PASS** | 144 RPCs + 35 tables verified in migrations |
| `npm run check:schema:live` | **PASS** | 144 RPCs + 35 tables resolved against live `hqpaaswzpgpaqgttacam` |
| `npm run check:qa-inventories` | **PASS** | 99 routes, 97 unique feature targets |
| `npm run qa:ui-audit:check` | **PASS** | 5 wrapper N/A files verified |
| `npm run preflight` | **PASS (repo)** | 6/6 repo invariants pass |
| `npm run ci` | **PASS** | Full chain exited 0 after all edits |
| Live Browser Inspection (`http://localhost:8081`) | **PASS** | `/onboardingscreen`, `/auth/login`, `/auth/signup`, `/auth/forgot-password` loaded with 0 console errors and 0 failed app asset requests |
| Live Supabase Read-Only Probe | **PARTIAL** | Auth health `200`, RLS anon-deny `401`, live schema `PASS`; Edge Functions revealed 3 undeployed (`404`) + 3 stale CORS (`*`) on prod |

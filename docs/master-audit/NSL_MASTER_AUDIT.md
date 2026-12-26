# NSL Master Audit

**Date:** 2026-12-26  
**Repository:** `c:\xampp\htdocs\AI_Project\nepal-sport-league` (`RoshanAdhikariksherti/Nepal-Sport-League`)  
**Supabase Project:** `hqpaaswzpgpaqgttacam` (`https://hqpaaswzpgpaqgttacam.supabase.co`)  
**Scope:** Complete inspection, theme completion, hardcoded-color elimination, live backend verification, live Expo web runtime verification, and CI verification of the existing NSL application. No new features invented.

## Executive Summary

| Area | Status | Evidence |
|------|--------|----------|
| TypeScript (`npm run typecheck`) | **PASS** | 0 errors |
| ESLint (`npm run lint`) | **PASS** | 0 errors, 0 warnings |
| Jest Unit & Contract Tests (`npm test`) | **PASS** | 62 suites, 804 tests passing |
| Supabase Edge Function Tests (`npm run test:supabase-mocks`) | **PASS** | 205 pass, 1 skipped (live PG), 0 fail |
| Static & Live Schema Contract (`check:schema:live`) | **PASS** | 144 RPCs + 35 tables resolve against `hqpaaswzpgpaqgttacam` |
| QA Inventories & UI Audit (`check:qa-inventories`, `qa:ui-audit:check`) | **PASS** | 99 routes, 97 unique feature targets, 5 wrapper N/A |
| Deployment Preflight (`npm run preflight`) | **PASS (repo)** | 6/6 repo invariants pass; 7 external env/credentials remain for EAS/Supabase deploy |
| Live Web Runtime (`http://localhost:8081`) | **VERIFIED** | Metro web bundle loads cleanly; `/onboardingscreen`, `/auth/login`, `/auth/signup`, `/auth/forgot-password` verified with 0 console/network errors |
| Theme System (13 concrete themes + `system`) | **FIXED & VERIFIED** | All 13 palettes completed with WCAG AA contrast (`>= 4.5:1`); hardcoded hex colors removed from theme picker, rewarded modal, error boundary, shimmer, rate limit, map, and invite screens |
| Live Edge Function Deployment | **BLOCKED (needs `SUPABASE_ACCESS_TOKEN`)** | 3 functions return `404` on prod (`verify-ground-payment`, `export-account-data`, `send-push-notification`); 3 deployed functions still serve older `*` CORS (`sign-cloudinary-upload`, `delete-account`, `welcome-email`) |
| Native Android/iOS Device Smoke Test | **BLOCKED (no device attached)** | `adb devices` shows 0 connected devices; iOS simulator unavailable on Windows |

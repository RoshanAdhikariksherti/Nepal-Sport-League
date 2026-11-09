# Technical Debt Registry — nepal-sport-league

## Summary Statistics
| Priority | Open | In Progress | Fixed | Blocked |
|----------|------|-------------|-------|---------|
| P0       | 0    | 0           | 0     | 0       |
| P1       | 0    | 0           | 1     | 0       |
| P2       | 1    | 0           | 0     | 0       |
| P3       | 0    | 0           | 0     | 0       |

## Dependency & Toolchain Health
| Check | Status |
|-------|--------|
| expo-doctor | PASS (21/21) |
| expo install --check | PASS (up to date) |
| tsc --noEmit | PASS |
| eslint . | PASS |
| jest | PASS (7 suites, 37 tests) |
| check:schema | not run in baseline |

## Issues

### TD-P1-001 — Missing Expo Router `+not-found.tsx`
- **File:** src/app/+not-found.tsx
- **Priority:** P1
- **Status:** FIXED
- **Evidence:** Previously missing; added fallback screen with link to home.
- **Resolution:** Created `src/app/+not-found.tsx`. tsc and eslint pass. Residual risk: styling uses default colors; could adopt theme tokens later.
- **Verification:** `npx tsc --noEmit` && `npx eslint .` (PASS)

### TD-P2-001 — Widespread `any` casts in data layer and navigation helpers
- **Files:** src/lib/nearby.ts, src/lib/navigation.ts, src/lib/auth.ts, src/app/(tabs)/home.tsx, src/app/(tabs)/explore.tsx
- **Priority:** P2
- **Status:** OPEN
- **Evidence:** grep found ~72 `any` occurrences; typed casts bypass strict typing.
- **Proposed fix:** Introduce typed interfaces for Supabase rows and use typed router; incremental.
- **Verification:** `npx tsc --noEmit`
- **Note:** Architectural-ish; defer to human for scope. Marked for future.

## Trends
Baseline: all gates green.

## Debt Score
Low (1 P1, 1 P2).

## Next Actions
1. Fix TD-P1-001.
2. Re-run full gate.

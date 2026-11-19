# NSL Project Audit — 09 Testing Plan

## 1. Current state (verified 2026-11-15)

- **19 suites / 95 tests — all passing** (`npx jest`, ~5 s). TypeScript clean (`tsc --noEmit`). Static schema contract passes (`scripts/check-schema.mjs`).
- **All tests are pure-logic, node-environment tests** (`jest.config.js` `testEnvironment: 'node'`; `jest.setup.js:6` states "unit tests only cover pure logic modules"). **Zero component, screen, hook-render, or E2E tests.**
- Notable weakness: `src/lib/features.test.ts` passes but **imports nothing** — it re-implements round-robin generation, ground-slot validation, and account-export shape *inside the test file*, so it tests copies, not app code (`features.ts` does not even exist).

| Suite | Covers |
|---|---|
| `lib/query-cache.test.ts` | TTL/invalidation |
| `lib/network-resilience-2g.test.ts` | cache under 2G latency/loss |
| `lib/nearby.test.ts` | distance/format helpers |
| `lib/sanitization.test.ts` | stripHtml/escapeHtml |
| `lib/csrf.test.ts` | CSRF token helpers |
| `lib/rpc.test.ts` | RPC wrapper |
| `lib/errors.test.ts` | friendlyError mapping |
| `lib/pagination.test.ts` | mergeUnique/replaceUnique |
| `lib/reporting.test.ts` | ReportingService |
| `lib/session-caches.test.ts` | cache reset registry |
| `lib/team-category.test.ts`, `team-roles.test.ts`, `auth-links.test.ts`, `debounce.test.ts` | helpers |
| `hooks/use-app-navigation.test.ts` | route table integrity |
| `hooks/use-rate-limit.test.ts`, `use-platform-admin.test.ts`, `use-unread-counts.test.ts` | hook logic |
| `lib/features.test.ts` | self-contained copies (no app-code coverage) |

- **Backend test assets exist but were not executed here** (need local postgres; execution was out of scope for read-only audit): `supabase/tests/00_stubs.sql`, `run_migrations.sh` (rebuilds `nsl_test` on port 54329), `test_security.py` (psycopg2 RLS/permission suite).
- **CI:** `npm run ci` = typecheck + static schema check + jest. `.github/` workflows present. Nothing validates the **hosted** schema.

## 2. Gaps (ranked)

1. **No hosted-schema contract gate in CI** — the C1 drift (04 §10) went unnoticed because nothing probes the hosted project.
2. **No RPC unit tests on a real database** — two migrations shipped referencing nonexistent columns (C2) because `check-schema.mjs` parses names, not columns.
3. **No component/screen tests** — 101 screens with complex role-based logic (matchdetailsscreen alone has 15 handlers) untested.
4. **No E2E flows** — auth, booking, chat, results chains untested end-to-end (`docs/project-complete-status.md` already admitted this).
5. **`features.test.ts` tests copies, not code.**
6. **Backend Python suite not wired into CI** and only covers early migrations' behaviours.

## 3. Plan

### P0 — Stop the drift (1 day, no app changes)

1. **Live schema gate.** Add `node scripts/check-schema.mjs --live` to CI (its `--live` mode POSTs null-param RPC probes — before enabling, adjust it to the GET-only probe pattern documented in 04 §10 to keep it strictly read-only). Fails CI when a client-called RPC is missing from the hosted schema cache.
2. **Column-level SQL check.** Extend the static checker (or a small script) to parse `CREATE TABLE` columns and flag any `alias.column` reference inside RPC bodies that isn't a known column — this catches C2-class bugs before deploy.
3. **Regenerate ledger in CI**: `npm run db:ledger` diff must be empty, else fail (prevents H1).

### P1 — Backend correctness (2–3 days)

4. Wire `supabase/tests/run_migrations.sh` + `test_security.py` into CI (local postgres service container): every migration must apply cleanly on the stubbed DB; RLS denial suite must pass. Add cases for the 2026-11 migrations (ground_bookings read policy, bracket picks ownership, OTP atomic limits).
5. Per-RPC smoke tests on `nsl_test`: call each public RPC as anon/authenticated/owner roles and assert PTxxx error codes; specifically cover `get_match_lineup` and `export_my_account_data` output shapes **after** C2 fix.
6. Realtime: assert publication membership for all 11 tables in a migration test.

### P2 — Client unit/render tests (3–5 days)

7. Switch jest to `jest-expo` preset (jsdom + RN mocks) while keeping node tests passing; mock `@/lib/supabase`.
8. Hook render tests: `use-unread-counts` (badge math + channel cleanup), `use-rate-limit` (cooldown expiry), `use-paginated-list` (out-of-order pages), `use-live-map-challenges` (poll + channel teardown).
9. Delete `features.test.ts`'s copies and test the real generators once they live in a real module (or delete the file if the logic is dead).
10. Screen smoke tests (React Native Testing Library) for the 6 screens with broken/partial status: `bookgroundscreen` (PGRST202 path + fallback), `bracketscreen` (AsyncStorage fallback), `teaminvitescreen` (RPC failure state), `matchdetailsscreen` (role-based actions), `createtournamentscreen` (forbidden path), `appsettingsscreen` (export fallback).

### P3 — E2E (1 week, optional but recommended)

11. Maestro or Detox flows on the dev build against local Supabase (`supabase start`): signup→onboarding→create team→invite→challenge→match→result→rating; booking happy path; chat send/receive with two sessions.
12. Assert offline-gate behaviour and deep-link auth (`nepalsportleague://auth/callback`).

### P4 — Continuous hygiene

13. Keep `npm run ci` as the merge gate; add the P0 gates first — they would have caught C1 and C2.
14. Add a tiny contract test that fails if `git status --porcelain` contains untracked files under `src/` or `supabase/` (would have caught C3).
15. Track coverage of `src/lib` (currently strong) and `src/app` (currently 0) separately; do not chase a global number.

## 4. Suggested CI pipeline shape

```
install (single lockfile) → typecheck → static schema → jest (unit)
  → [optional, nightly] live schema probe → backend suite on postgres container
  → build (expo export web / eas preview)
```

Nothing in this plan requires changing application code except deleting/replacing the self-contained `features.test.ts` copies when the underlying logic is relocated.

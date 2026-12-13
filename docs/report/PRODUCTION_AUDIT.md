# NSL Production Audit Checkpoint

**Audit date:** 2026-12-15  
**Repository:** existing Expo / React Native app using Supabase/PostgreSQL  
**Scope:** repository-only static review and local automated checks. No hosted Supabase, Cloudinary, messaging, or Expo push service was accessed.

## Verified repository inventory

- 94 Expo Router route files (excluding layouts and `+not-found`).
- 79 tracked feature targets in `docs/qa/FEATURE_INVENTORY.md`.
- 51 SQL migration files on disk; the latest ledger now contains all 51.
- 9 Supabase Edge Function handlers.
- Client schema-contract scanner currently finds 105 RPC names and 32 queried tables referenced by `src/`.
- 27 Jest suites / 376 tests.
- Edge Function VM tests: 169 cases total after the final worker change (including 8 outbox worker cases); 168 passed, zero failed, and one PostgreSQL test was explicitly skipped.
- No locally listening PostgreSQL test server at `127.0.0.1:54329` during this audit.

## Baseline evidence

- `npm run ci` passed before this repair: strict TypeScript, static schema check, QA inventory check, Jest (27 suites / 376 tests), and existing Edge Function mocks (160 passed, one skipped).
- `npm run lint` passed with 26 warnings and zero errors.
- Final focused outbox handler tests: 8/8 passed, including rejection of a row whose claim token changed after reclamation.
- Final `npm run ci` passed after the last ownership change: typecheck, schema contract, QA inventory, Jest (27 suites / 376 tests), and Edge Function mocks (168 passed / 1 skipped). The strict Edge TypeScript harness included the outbox worker.
- Native Android/iOS builds and runtime journeys are not verified in this checkpoint. Existing QA records identify prior platform and device blockers; see `docs/qa/REGRESSION_RESULTS.md` and `docs/qa/NSL_QA_SUMMARY.md`.

## Findings and repair

- **NSL-PUSH-001 (P1, fixed locally / regression-tested):** outbox worker queried nonexistent `push_tokens` although the client and schema use `device_tokens`; the worker could skip all push notifications. Worker reads and prunes `device_tokens`; 8 VM regression tests cover that contract, authorization, retry states, preferences, stale claim fencing and failures.
- **NSL-PUSH-002 (P1, code fixed; deployment blocked/unverified):** worker had no atomic row claim and had no explicit Edge Function JWT configuration. Added a service-role-only claim RPC migration with `SKIP LOCKED`, a five-minute lease, and a fresh per-claim UUID token. The worker checks that token before delivery and conditionally persists outcomes, preventing a stale worker from sending rows reclaimed before its read or overwriting another claim. Configured `verify_jwt=false` with in-handler secret/service-key authentication. The migration has not been applied remotely; cron scheduling and secret configuration are not confirmed.
- **NSL-DB-001 (P1, fixed in tooling; DB execution blocked):** migration test runner selected only Git-tracked SQL, omitting untracked migrations, and unconditionally dropped its target DB. It now enumerates SQL files on disk and refuses reset unless `NSL_ALLOW_TEST_DB_RESET=1`, with DB-name validation. No local database was available to execute migrations.
- **NSL-DEP-001 (P1, unresolved):** `npm audit --omit=dev --audit-level=high --ignore-scripts` exited nonzero, reporting critical `cross-spawn` and high `node-forge` advisories (plus moderate transitive glob/minimatch advisories). Remediation requires dependency-path review and SDK-compatible testing; no force-upgrade was attempted.

## Scope limitations

- `git status` at audit start showed many pre-existing staged, unstaged, and untracked user changes; these were preserved. No commits were created.
- The migration runner was not executed because its configured local PostgreSQL endpoint was unavailable; its old behavior was destructive. The new safety gate is not an invitation to point it at production.
- Hosted schema/migration reconciliation cannot be established by repository contents, the local ledger, or publishable-key client checks. No live query was made.
- Expo push delivery is at-least-once, not exactly-once: a provider may accept a message before the worker loses its lease or receives an ambiguous timeout. Duplicate delivery remains possible; no provider idempotency guarantee is assumed.
- The requested eight root-level engineering trackers were created as checkpoint documents. Detailed static screens/features and runtime-status records remain in `docs/qa/`.

## Overall assessment

**NOT VERIFIED PRODUCTION-READY.** Core static gates pass, and a concrete outbox delivery defect was repaired with local regression coverage. Hosted migration deployment, scheduler/secret wiring, device credentials, all 94 screen journeys, Android/iOS native builds and runtime behavior, and production security/performance gates remain unresolved or externally blocked.

See `BUG_TRACKER.md`, `SECURITY_AUDIT.md`, `DATABASE_AUDIT.md`, `TESTING_MATRIX.md`, and `PRODUCTION_READINESS.md` for current state and next actions.
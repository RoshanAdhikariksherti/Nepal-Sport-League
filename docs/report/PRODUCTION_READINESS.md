# NSL Production Readiness Gate

**Assessment: NOT PRODUCTION-READY / NOT VERIFIED.** Post-migration catalog verification (`docs/qa/POST_MIGRATION_VERIFICATION.md`) found 2 RPC argument mismatches and 4 missing Edge Functions. This is a checkpoint, not a release approval.

| Gate | Result | Evidence / blocker |
|---|---|---|
| Repository state | OPEN | Existing user changes span staged, unstaged and untracked files; preserved. No clean release baseline/commit established. |
| Typecheck/schema/inventory | PASS | `npm run typecheck`, schema (105 RPC / 32 table refs), QA inventory (94 routes / 79 features). |
| Tests/lint/dependencies | PARTIAL / RISK OPEN | `npm run ci` passes: typecheck, schema (105 RPC / 32 tables), QA inventory (94 routes / 79 features), Jest 28 suites / 387 tests, Edge mocks 168 passed / 1 skipped. `npm run lint` passes with 0 errors and 17 warnings (0 in `src/app/`). `npm audit --omit=dev --audit-level=high --ignore-scripts` exits nonzero (critical `cross-spawn`, high `node-forge`/`ws`/`zod`, plus moderate transitive advisories). |
| App behavior/screens | FAIL / NOT EXECUTED | Existing trackers: 0 fully tested screens, 93 not executed, 1 blocked. |
| Database migrations | PASS (catalog) | 52 local and 52 remote applied (`supabase migration list --linked`), zero duplicates. Live catalog matches migration expectations for tables, columns, functions, triggers, indexes, policies, and FKs (`docs/qa/POST_MIGRATION_VERIFICATION.md`). Runtime behaviour not executed. |
| RLS/backend authorization | PARTIAL | RLS enabled on all 57 public tables; `referral_badge_definitions` policy verified. Live RPC contract: 2 FAILs (`block_user`/`unblock_user` send `p_target_id`, server expects `p_user_id`). `get_match_lineup` is anon-executable and returns player data (owner decision, BLK-008). Runtime authorization not tested. |
| Edge Functions | FAIL | Production has 5 of 9 source functions. Missing: `export-account-data` (called by app), `send-push-notification` (called by app), `process-push-outbox`, `send-referral-invitation`. |
| Push delivery | CODE REPAIR TESTED; DEPLOYMENT BLOCKED | Worker table mismatch and stale-claim ownership fixed locally with claim UUID fencing. Delivery remains at-least-once; ambiguous provider outcomes may duplicate. Scheduler, `PUSH_OUTBOX_CRON_SECRET`, Edge Function deploy, native push credentials and real delivery unverified. |
| Storage/media | PARTIAL | Cloudinary helper/preflight tests exist; provider preset and real uploads unverified. |
| Android | NOT VERIFIED | Native build/runtime not performed this session; prior documented toolchain/process blocker. |
| iOS | NOT VERIFIED | No native build/runtime verification. |
| Security | PARTIAL | Source/mocks only; hosted RLS, secrets, provider settings and Cloudinary controls not audited live. |
| Performance/scaling | NOT EXECUTED | No authorized staging load test or real measurements. |
| Release/rollback/monitoring | OPEN | Production settings, deployment procedure, observability and rollback evidence incomplete. |

Critical remaining actions: remediate dependency advisories through a reviewed SDK-compatible plan; rerun full CI after the final worker change; review and deploy additive migration in the authorized environment; verify cron worker and secrets in staging; execute SQL/RLS suite against a disposable local or staging DB; run Android/iOS native build and actual screen journeys; verify provider credentials and storage policy; complete realistic performance and release gates. No release should be approved until applicable failed/unknown gates are closed.
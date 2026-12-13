# NSL Testing Matrix

| Layer / target | Static / automated check | Latest local evidence | Status / gap |
|---|---|---|---|
| TypeScript | `npm run typecheck` | Pass after worker/migration/config changes | PASS |
| Schema contract | `npm run check:schema` | 105 RPC names / 32 table names resolved | PASS (static contract only) |
| Route/feature inventory | `npm run check:qa-inventories` | 94 routes, 79 targets reconcile | PASS (not behavior) |
| App unit/hooks | `npm test` | 28 suites, 387 tests pass (includes `notification-routing.test.ts` 11/11) | PASS |
| Edge Function mocks | `npm run test:supabase-mocks` (includes worker tests) | Final complete CI: 168 passed, 1 PostgreSQL integration skipped, 0 failed; focused worker suite: 8/8 | PASS (local mocks; PostgreSQL integration remains skipped) |
| SQL migration apply | `supabase/tests/run_migrations.sh` | Not run; localhost PostgreSQL unavailable; script guarded against accidental destructive run | BLOCKED |
| RLS/database suite | `supabase/tests/test_security.py` | Previous checkpoint 147 pass on scratch PostgreSQL with Supabase stubs | NOT RE-RUN; hosted parity not asserted |
| Edge Function strict types | Existing mock harness | Final complete CI passed; strict TypeScript contract includes focused functions and outbox worker | PASS (local compile only) |
| Realtime | source/migration static scan | Selected subscriptions found; no live subscription test | NOT EXECUTED |
| Push/outbox | `node --test supabase/tests/process_push_outbox.test.cjs` | 8/8 pass: auth, claim error, device token table, retry, preferences, invalid token, reclaimed-claim stale worker, DB read fail | PASS LOCALLY; hosted schedule/delivery not tested |
| Authentication/user journeys | QA trackers | No end-to-end auth flow in this session | NOT EXECUTED |
| Android native build/device | Prior QA record | Prior debug build failed in native C++ process creation; no new build/device test | BLOCKED / NOT VERIFIED |
| iOS native build/device | Prior QA record | No native iOS build/runtime evidence in current session | NOT EXECUTED |
| Production configuration | Expo/Supabase config source | Source inspected only; provider dashboard/secrets unavailable | BLOCKED |
| Performance/load | No staging load run | No real measurements recorded | NOT EXECUTED |

Do not count a static check, mocked provider, or JS bundle export as a successful production integration or native end-to-end test.
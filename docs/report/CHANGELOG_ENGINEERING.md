# NSL Engineering Changelog

## 2026-12-13 — Production hardening continuation (NSL-PUSH-003, NSL-DB-002, NSL-UI-001, NSL-QA-002)

- **NSL-PUSH-003:** Added shared `resolveNotificationRoute()` (`src/lib/notification-routing.ts`) + `subscribeToNotificationResponses()` (`src/lib/push-notifications.ts`), wired OS push-notification tap routing in `DeepLinkHandler` (`src/app/_layout.tsx`), reused `resolveNotificationRoute()` in `src/app/appnotificationscreen.tsx`, and updated `supabase/functions/process-push-outbox/index.ts` to include `kind: row.kind` in the Expo `data` payload. Added `src/lib/notification-routing.test.ts` (11/11 Red→Green).
- **NSL-DB-002:** Added `supabase/migrations/20261216000001_enable_rls_referral_badge_definitions.sql` to enable RLS and add a `SELECT` policy on `public.referral_badge_definitions`, and regenerated `supabase/migration-ledger.json` (52 migrations). Confirmed via `npx supabase migration list --remote` that 41 migrations are applied remotely and 11 (`20261210000001`–`20261216000001`) are pending remote apply.
- **NSL-UI-001:** Fixed stale `listHeader` `useMemo` dependencies (`myTeams`, `recruitments.length`) in `src/components/community/CommunityFeedScreen.tsx`.
- **NSL-QA-002:** Guarded 0-byte division in `src/lib/storage.ts`, wired `deleteAccountMessage` for `delete-otp` in `src/app/appsettingsscreen.tsx`, and cleaned unused/hook-dep lint warnings (`npm run lint` reduced from 26 to 17 warnings, 0 errors).
- **Verification:** `npm run ci` (typecheck, schema contract, QA inventory, Jest 28/28 suites / 387/387 tests, Edge mocks 168 pass / 1 skipped) and `npm run lint` (0 errors, 17 warnings). Updated `BLOCKED_REGISTER.md` with external blockers (BLK-001..BLK-006).

## 2026-12-15 — Repository audit and push outbox repair

- Completed repository/Git baseline and architecture discovery; preserved all pre-existing staged, unstaged and untracked work.
- Recorded 94 routed screens, 79 feature targets, 51 SQL migrations, 9 Edge Functions and local validation evidence in root audit trackers.
- Repaired `supabase/functions/process-push-outbox/index.ts` to use actual `device_tokens` table, claim bounded batches, respect notification category preferences, validate Expo tickets, retry failures, clear leases only on successful conditional persistence, prune unregistered tokens, and check query errors. Added a 15-second provider timeout and claim-token fencing so an older invocation cannot send or overwrite a row after another invocation reclaims it. Delivery is still at-least-once if provider acceptance is ambiguous.
- Added service-role-only `claim_notification_outbox(integer)` migration with `SKIP LOCKED`, bounded batch count, expiring lease and a unique per-claim UUID token.
- Configured `process-push-outbox` for secret-authenticated invocation with platform JWT verification disabled; the handler still rejects requests without the configured cron secret or service-role key.
- Added 8 VM regression tests in `supabase/tests/process_push_outbox.test.cjs`, including a reclaimed-claim stale-worker case, and included them in `npm run test:supabase-mocks`.
- Hardened `supabase/tests/run_migrations.sh` to include all SQL files on disk and require explicit opt-in before dropping a database; validates DB name.
- Regenerated local migration ledger and SQL ledger-sync file with `npm run db:ledger` (51 entries). This does not apply any migration to a database.
- Test evidence: final focused worker tests 8/8; prior complete CI after adding the worker's strict TypeScript check: Jest 376/376 and Edge mocks 168 pass / 1 skipped. Full CI rerun after the final claim-token change is pending. `npm audit --omit=dev --audit-level=high --ignore-scripts` remains nonzero due to critical/high advisories; no force-upgrade attempted.
- Limitation: local PostgreSQL unavailable; migration execution, hosted migration state, cron schedule/secret, provider delivery, mobile native builds and user journeys remain unverified.

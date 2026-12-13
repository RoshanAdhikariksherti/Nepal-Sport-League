# NSL Database Audit Checkpoint

## Local-source inventory

- 52 migration files present on disk, including 9 untracked migrations at the current checkpoint.
- `supabase/migration-ledger.json` and generated `supabase/sync_schema_migrations.sql` now record 52 local migration versions after `npm run db:ledger`.
- Remote drift check (`npx supabase migration list --remote`): 41 migrations up to `20261123000002` are applied on `hqpaaswzpgpaqgttacam` (production); 11 local migrations (`20261210000001` through `20261216000001`) are not applied remotely.
- Added `supabase/migrations/20261216000001_enable_rls_referral_badge_definitions.sql` (NSL-DB-002): enables RLS on `public.referral_badge_definitions` and adds `referral_badge_definitions_read` policy (`FOR SELECT TO anon, authenticated USING (true)`). Static RLS scan across all 52 migrations confirms zero remaining unguarded public tables.
- Current app source static checker: 105 RPC names and 32 queried table names found in `src/` and matched to migration definitions.
- Existing full schema snapshot and previous scratch SQL results are in `docs/NSL_COMPLETE_SCHEMA.sql`, `remote-introspection.json` and `docs/qa/SECURITY_TEST_RESULTS.md`; none verifies present hosted schema state.

## New migration: push outbox claim

`supabase/migrations/20261215000001_claim_notification_outbox.sql`:

- Adds nullable `claimed_at` lease column and a partial index for pending rows.
- Defines a bounded (1–100) SQL `claim_notification_outbox(integer)` function with pinned empty search path, `FOR UPDATE SKIP LOCKED`, atomic lease acquisition, and 5-minute reclaim.
- Revokes function execution from PUBLIC/anon/authenticated and grants only service_role.
- Intended to make concurrent cron invocations avoid duplicate sends and recover a crashed invocation.

## Safe migration QA change

`supabase/tests/run_migrations.sh` previously selected migrations with `git ls-files` and immediately dropped/recreated its database. It now enumerates every `.sql` migration currently on disk and exits unless `NSL_ALLOW_TEST_DB_RESET=1` is set; database name is restricted to alphanumeric/underscore. It remains intentionally destructive after explicit opt-in and must only target a disposable local database.

## Reconciliation result and blockers

- Static disk-to-ledger reconciliation: 51/51 files present in the ledger after regeneration.
- Git-tracked migration count is lower because user changes have pending/untracked migrations; preserve them and include them in review/deployment only through normal change review.
- Local Postgres at configured host/port was not listening. Migration apply/security suite could not be rerun.
- No hosted Supabase introspection or migration apply was performed. Hosted migration state remains **BLOCKED / UNKNOWN** pending approved read-only access or project-owner verification.
- Never run `supabase db push` or ledger synchronization against production from this audit context.
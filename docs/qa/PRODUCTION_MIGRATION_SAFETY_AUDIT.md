# Production SQL Migration Safety Audit — Nepal Sport League

**Audit date:** 2026-12-13  
**Project path:** `C:\xampp\htdocs\AI_Project\nepal-sport-league`  
**Target Supabase project:** `hqpaaswzpgpaqgttacam` (Nepal Sport League · production)  
**Dry-run command executed:** `npx supabase db push --remote --dry-run` (read-only; no migrations applied)

---

## Executive Summary

`npx supabase db push --remote --dry-run` identified **11 pending migrations** (`20261210000001` through `20261216000001`).

- **Destructive SQL (`DROP TABLE`, `DROP COLUMN`, `TRUNCATE`, `DELETE`):**
  - **0** `DROP TABLE`, **0** `DROP COLUMN`, **0** `TRUNCATE`, **0** `DELETE` statements across all 11 pending migrations.
  - **1** `DROP TRIGGER IF EXISTS` (`on_auth_user_verified` on `auth.users`, immediately recreated in `20261210000001`).
  - **1** `DROP FUNCTION IF EXISTS` (`public.search_teams(text, smallint, text, numeric, numeric, numeric, text, int, int)`, immediately recreated with an added `p_entity_type` parameter in `20261212000001`).
  - **2** `DROP CONSTRAINT IF EXISTS` on `public.referral_rewards` (`referral_rewards_invitation_unique`, `referral_rewards_referred_unique` in `20261213000001`) and **1** `DROP CONSTRAINT IF EXISTS` on `public.team_members` (`team_members_role_check` in `20261212000001`, replaced with a superset check including `'coach'`).
- **Overall Safety Verdict:** **SAFE TO APPLY AS A COMPLETE ORDERED BATCH AFTER PRECONDITIONS**, with **4 migrations marked `NEEDS REVIEW`** individually due to constraint/backfill checks, missing explicit `BEGIN/COMMIT` wrappers, or a security gap in `20261214000001` that is closed by `20261216000001` in the same batch.
- **Recommended Preconditions Before `supabase db push`:**
  1. Take a fresh database backup / point-in-time snapshot on `hqpaaswzpgpaqgttacam`.
  2. Run read-only preflight queries on production to confirm no legacy `referral_rewards` duplicate `(referred_user_id, beneficiary_role)` or unexpected `team_members.role` values exist.
  3. Apply all 11 migrations together in order (specifically never apply `20261214000001` without `20261216000001`, and never apply `20261215000001` without `20261212000002`).
  4. Deploy updated Edge Functions (`process-push-outbox`, `send-invitation-code`, `send-referral-invitation`) alongside the migration push so function signatures and `claim_notification_outbox` / `delivery_claim_token` match.

---

## Pending Migration Execution Order

| # | Migration Filename | Verdict |
|---|---|---|
| 1 | `20261210000001_fix_on_auth_user_verified_trigger.sql` | **SAFE** |
| 2 | `20261210000002_fix_get_match_lineup.sql` | **SAFE** |
| 3 | `20261211000001_harden_typing_indicator_search_path.sql` | **SAFE** |
| 4 | `20261211000002_claim_invitation_delivery.sql` | **SAFE** |
| 5 | `20261211000003_durable_invitation_delivery_quota.sql` | **SAFE** |
| 6 | `20261212000001_community_clubs_coach_recruitment_tournaments.sql` | **NEEDS REVIEW** |
| 7 | `20261212000002_follow_comments_push_outbox.sql` | **NEEDS REVIEW** |
| 8 | `20261213000001_referral_onboarding_gate_and_invitee_rewards.sql` | **NEEDS REVIEW** |
| 9 | `20261214000001_points_system_and_referral_badges.sql` | **NEEDS REVIEW** |
| 10 | `20261215000001_claim_notification_outbox.sql` | **SAFE** |
| 11 | `20261216000001_enable_rls_referral_badge_definitions.sql` | **SAFE** |

---

## Individual Migration Audits

### 1. `20261210000001_fix_on_auth_user_verified_trigger.sql`

- **Purpose:** Recreates the `on_auth_user_verified` trigger on `auth.users` so it fires on `AFTER UPDATE OF email, phone, email_confirmed_at, phone_confirmed_at` (matching all columns read by `private.sync_verification()`).
- **Objects affected:** Trigger `on_auth_user_verified` on `auth.users` (calls `private.sync_verification()`).
- **Data-loss risk:** None. `DROP TRIGGER IF EXISTS` + `CREATE TRIGGER` only replaces trigger metadata.
- **Security risk:** Low. Calls existing `private.sync_verification()` (`SECURITY DEFINER`, `REVOKE ALL FROM public, anon, authenticated` verified in `20261116000006_whatsapp_auth_hardening.sql`).
- **Execution risk:** Low. Acquires a brief `SHARE ROW EXCLUSIVE` lock on `auth.users` while swapping the trigger. File lacks explicit `BEGIN; ... COMMIT;`, though `supabase db push` executes each migration in a transaction.
- **Dependencies:** `private.sync_verification()` (present in `20260101000003` and `20261116000006`).
- **Required preconditions:** None beyond existing `private.sync_verification()`.
- **Final verdict:** **SAFE**

---

### 2. `20261210000002_fix_get_match_lineup.sql`

- **Purpose:** Fixes `public.get_match_lineup(UUID)` referencing non-existent `profiles.avatar_url` and `profiles.position` columns (SQLSTATE `42703`), updating it to read `p.avatar_path AS avatar_url` and `mp.position`.
- **Objects affected:** Function `public.get_match_lineup(UUID)`.
- **Data-loss risk:** None. `CREATE OR REPLACE FUNCTION` preserves return column names/types.
- **Security risk:** Low. `SECURITY DEFINER`, `SET search_path = ''`, explicit `REVOKE ALL ... FROM public`, `GRANT EXECUTE ... TO authenticated, anon`. Only returns lineup data for existing `public.matches`.
- **Execution risk:** Low. Immediate function replacement; ends with `NOTIFY pgrst, 'reload schema'`.
- **Dependencies:** Tables `public.matches`, `public.match_players`, `public.teams`, `public.team_members`, `public.profiles`.
- **Required preconditions:** None.
- **Final verdict:** **SAFE**

---

### 3. `20261211000001_harden_typing_indicator_search_path.sql`

- **Purpose:** Hardens `public.update_typing_indicator()` trigger function by pinning `SET search_path = ''` and schema-qualifying `public.message_typing` and `pg_catalog.now()`.
- **Objects affected:** Function `public.update_typing_indicator()`.
- **Data-loss risk:** None.
- **Security risk:** Positive security fix (closes `SEC-STATIC-004` search-path hijacking vector on a `SECURITY DEFINER` trigger).
- **Execution risk:** Low. Wrapped in `BEGIN; ... COMMIT;`.
- **Dependencies:** Table `public.message_typing`.
- **Required preconditions:** None.
- **Final verdict:** **SAFE**

---

### 4. `20261211000002_claim_invitation_delivery.sql`

- **Purpose:** Adds nullable `delivery_claim_token uuid` to `public.invitation_codes` for atomic delivery claiming by Edge Functions and revokes direct client `UPDATE` on `public.invitation_codes`.
- **Objects affected:** Table `public.invitation_codes` (new nullable column + `REVOKE UPDATE ... FROM PUBLIC, anon, authenticated`).
- **Data-loss risk:** None. Additive nullable column.
- **Security risk:** Positive security fix (prevents clients from mutating delivery state).
- **Execution risk:** Low. Wrapped in `BEGIN; ... COMMIT;`; `ADD COLUMN` without default is metadata-only (brief `ACCESS EXCLUSIVE` lock). Verify no client code performs direct `UPDATE` on `invitation_codes` (confirmed by `SEC-STATIC-008` fix).
- **Dependencies:** Table `public.invitation_codes`.
- **Required preconditions:** None.
- **Final verdict:** **SAFE**

---

### 5. `20261211000003_durable_invitation_delivery_quota.sql`

- **Purpose:** Creates `public.claim_invitation_delivery_quota()` RPC to enforce a durable 10/hour per-user rate limit on invitation delivery across Edge Function isolates.
- **Objects affected:** Function `public.claim_invitation_delivery_quota()`.
- **Data-loss risk:** None.
- **Security risk:** Low. `SECURITY DEFINER`, `SET search_path = ''`, `REVOKE ALL ... FROM PUBLIC, anon, authenticated`, `GRANT EXECUTE ... TO authenticated`. Action and quota (`'invitation_delivery'`, `10`, `'1 hour'`) are hardcoded server-side.
- **Execution risk:** Low.
- **Dependencies:** `private.rate_limit(text, integer, interval)`.
- **Required preconditions:** Deploy updated `send-invitation-code` and `send-referral-invitation` Edge Functions if they call this RPC.
- **Final verdict:** **SAFE**

---

### 6. `20261212000001_community_clubs_coach_recruitment_tournaments.sql`

- **Purpose:** Adds `'coach'` role to `team_members`, adds official club columns (`entity_type`, `is_official`, `founded_year`, `website`) to `teams`, updates `search_teams()` with `p_entity_type`, adds `public.team_recruitments` + RPCs, adds `leagues.invite_code` + `public.league_team_invites` + tournament organizer RPCs.
- **Objects affected:**
  - Tables altered: `public.team_members` (`team_members_role_check`), `public.teams` (4 new columns), `public.leagues` (`invite_code text UNIQUE`).
  - Tables created: `public.team_recruitments` (RLS enabled, `team_recruitments_read`), `public.league_team_invites` (RLS enabled, `league_team_invites_read`).
  - Functions: `private.is_team_admin`, `private.notify_team_admins`, `public.set_member_role`, `public.get_team_squad`, `public.set_team_club_profile`, `public.get_team_profile`, `public.search_teams` (dropped 9-arg signature, created 10-arg signature), `public.create_team_recruitment`, `public.close_team_recruitment`, `public.apply_to_recruitment`, `public.create_tournament`, `public.get_or_create_league_invite_code`, `public.invite_team_to_league`, `public.respond_league_invite`, `public.join_league_by_code`.
- **Data-loss risk:** Low, but **requires check**:
  - `DROP CONSTRAINT IF EXISTS team_members_role_check` + `ADD CONSTRAINT ... CHECK (role IN ('admin', 'captain', 'vice_captain', 'coach', 'player'))` will fail if any existing row in `team_members` has a different role.
  - `DROP FUNCTION IF EXISTS public.search_teams(...)` removes the 9-arg overload; existing callers using named or fewer args still match the new 10-arg signature because `p_entity_type DEFAULT null`.
- **Security risk:** Low-Medium.
  - All `SECURITY DEFINER` functions set `SET search_path = ''`.
  - Both new tables (`team_recruitments`, `league_team_invites`) have RLS enabled and scoped `SELECT` policies; writes go through `SECURITY DEFINER` RPCs.
  - Note: `get_team_squad` and `get_team_profile` omit explicit `REVOKE ALL FROM PUBLIC` in this file (inheriting existing grants), and new RPCs rely on `private.require_user(true)` rather than explicit `REVOKE ALL FROM PUBLIC` before `GRANT EXECUTE TO authenticated`.
- **Execution risk:** Medium.
  - File does **not** have explicit `BEGIN; ... COMMIT;` (relies on Supabase CLI transaction wrapping).
  - `ALTER TABLE public.team_members ... ADD CONSTRAINT` and `ALTER TABLE public.teams ... ADD COLUMN` take `ACCESS EXCLUSIVE` locks.
  - `apply_to_recruitment` uses `ON CONFLICT (team_id, user_id) WHERE status = 'pending' DO NOTHING`, which depends on `join_request_one_pending` (`20260101000002_tables.sql:178` — verified present).
  - `respond_league_invite` and `join_league_by_code` use `INSERT INTO public.league_teams ... ON CONFLICT DO NOTHING`, which depends on `league_teams` PK `(league_id, team_id)` (`20261020000010_documented_backend.sql:22` — verified present).
- **Dependencies:** `public.team_members`, `public.teams`, `public.leagues`, `public.league_teams`, `public.team_join_requests` (`join_request_one_pending`), `public.sports`, `private.*` helpers.
- **Required preconditions:** Confirm `SELECT DISTINCT role FROM public.team_members;` only contains `('admin', 'captain', 'vice_captain', 'player')`.
- **Final verdict:** **NEEDS REVIEW**

---

### 7. `20261212000002_follow_comments_push_outbox.sql`

- **Purpose:** Implements user follow/unfollow (`user_follows`), post comments (`team_post_comments`), and the push notification outbox (`notification_outbox` + trigger `trg_enqueue_push_on_notification` on `public.notifications`).
- **Objects affected:**
  - Tables created: `public.user_follows` (RLS enabled, `user_follows_read`), `public.team_post_comments` (RLS enabled, `team_post_comments_read`), `public.notification_outbox` (RLS enabled, no client policies = default-deny).
  - Trigger: `trg_enqueue_push_on_notification` on `public.notifications` calling `private.enqueue_notification_push()`.
  - Functions: `public.follow_user`, `public.unfollow_user`, `public.get_follow_stats`, `public.list_post_comments`, `public.add_post_comment`, `public.delete_post_comment`, `private.enqueue_notification_push`.
- **Data-loss risk:** None. All additive.
- **Security risk:** Low-Medium.
  - All `SECURITY DEFINER` functions set `SET search_path = ''`.
  - `notification_outbox` has RLS enabled with no `anon`/`authenticated` policies (default-deny; `service_role` bypasses RLS).
  - New functions use `GRANT EXECUTE ... TO authenticated` (or `authenticated, anon`) without `REVOKE ALL ... FROM PUBLIC` first; `private.require_user()` still enforces auth inside mutating RPCs.
- **Execution risk:** Medium.
  - File lacks explicit `BEGIN; ... COMMIT;`.
  - `trg_enqueue_push_on_notification` acquires `SHARE ROW EXCLUSIVE` lock on `public.notifications` during creation.
  - Because `notification_outbox.user_id` has `REFERENCES public.profiles(id)`, any insert into `public.notifications` for a user without a `profiles` row would fail.
  - `notification_outbox` lacks `claimed_at` / `claim_token` and `claim_notification_outbox()` until migration #10 (`20261215000001`).
- **Dependencies:** `public.profiles`, `public.team_posts`, `public.blocks`, `public.notifications`, `private.*` helpers.
- **Post-audit push failure & fix (2026-12-13):** Initial `supabase db push` failed at statement 22 (`SQLSTATE 42804`) because `public.notifications.id` is `bigint` (`20260101000002_tables.sql:408`) while `notification_outbox.notification_id` was declared `uuid`. Updated `notification_outbox.notification_id` to `bigint` in `20261212000002_follow_comments_push_outbox.sql:256`. All remaining FKs in `20261212000002`–`20261216000001` were re-checked and match their target PK types.
- **Required preconditions:** Apply together with `20261215000001_claim_notification_outbox.sql`. Confirm no `notifications` rows are inserted for users lacking a `public.profiles` row.
- **Final verdict:** **NEEDS REVIEW**

---

### 8. `20261213000001_referral_onboarding_gate_and_invitee_rewards.sql`

- **Purpose:** Introduces stable per-user referral codes (`user_referral_codes`), server-side onboarding gate (`user_onboarding_status`, `complete_onboarding()`), referral attribution tracking (`referral_attributions`), and dual-sided rewards (`inviter` + `invitee` NPR 5.00) in `referral_rewards`.
- **Objects affected:**
  - Tables created: `public.user_referral_codes` (RLS enabled), `public.user_onboarding_status` (RLS enabled), `public.referral_attributions` (RLS enabled).
  - Table altered: `public.referral_rewards` (adds `beneficiary_id`, `beneficiary_role`, backfills legacy rows, sets `NOT NULL`, drops `referral_rewards_invitation_unique` and `referral_rewards_referred_unique`, adds `CHECK` constraints and `UNIQUE (referred_user_id, beneficiary_role)`).
  - Data backfill: `DO $$` block generates a `user_referral_codes` row for every existing `public.profiles` row; `INSERT INTO public.referral_attributions` backfills credited attributions from legacy `referral_rewards`.
  - Functions: `private.generate_referral_code`, `private.ensure_user_referral_code`, `private.apply_reward_balance`, `private.try_credit_referral`, `private.redeem_invitation_code_on_signup`, `private.process_referral_reward`, `public.complete_onboarding`, `public.verify_referral_code`, `public.get_referral_dashboard`.
- **Data-loss risk:** Low, but **constraint risk on existing data**:
  - Dropping `referral_rewards_invitation_unique` and `referral_rewards_referred_unique` is intentional to allow both `inviter` and `invitee` rows per referral.
  - `ALTER TABLE public.referral_rewards` + `UNIQUE (referred_user_id, beneficiary_role)` will fail if legacy `referral_rewards` contains duplicate `referred_user_id` rows or `inviter_id`/`referred_user_id` rows referencing deleted `profiles`.
- **Security risk:** Low.
  - Wrapped in `BEGIN; ... COMMIT;`.
  - All new tables have RLS enabled, `REVOKE ALL FROM PUBLIC, anon, authenticated`, `GRANT SELECT TO authenticated`, and scoped `USING` policies.
  - All `SECURITY DEFINER` functions set `SET search_path = ''` and have explicit `REVOKE ALL` / `GRANT EXECUTE`.
  - `get_referral_dashboard()` returns `inviter_phone` from `auth.users`, strictly scoped to `v_uid := private.require_user()`.
- **Execution risk:** Medium.
  - The `DO $$` backfill iterates over all `public.profiles` with an advisory lock and `gen_random_bytes` per row; on a very large table this holds locks for the duration of the transaction.
  - `ALTER TABLE public.referral_rewards` acquires an `ACCESS EXCLUSIVE` lock during backfill and constraint creation.
- **Dependencies:** `public.profiles`, `public.invitation_codes`, `public.referral_rewards`, `public.user_reward_balances`, `public.notifications`, `auth.users`, `extensions.gen_random_bytes`, `private.norm_phone`.
- **Required preconditions:**
  - Check production `referral_rewards` before push:
    - `SELECT referred_user_id, count(*) FROM public.referral_rewards GROUP BY 1 HAVING count(*) > 1;` (expect 0 rows).
    - `SELECT count(*) FROM public.referral_rewards rr LEFT JOIN public.profiles p ON p.id = rr.inviter_id WHERE p.id IS NULL;` (expect 0 rows).
- **Final verdict:** **NEEDS REVIEW**

---

### 9. `20261214000001_points_system_and_referral_badges.sql`

- **Purpose:** Upgrades referral rewards to a 1:1 points system (50 points / NPR 50 both sides), adds `balance_points`/`total_earned_points` to `user_reward_balances` and `amount_points` to `referral_rewards`, and introduces referral milestone badges (`referral_badge_definitions`, `user_badges`, `featured_profile_eligibility`, `evaluate_my_badges()`, `set_featured_profile()`, `get_my_badges()`).
- **Objects affected:**
  - Tables altered: `public.user_reward_balances` (2 new columns + backfill), `public.referral_rewards` (1 new column + backfill).
  - Tables created: `public.referral_badge_definitions` (seeded with 4 badge definitions), `public.user_badges` (RLS enabled), `public.featured_profile_eligibility` (RLS enabled).
  - Functions: `private.award_badge`, `public.evaluate_my_badges`, `public.set_featured_profile`, `public.get_my_badges`, `private.try_credit_referral`, `public.get_referral_dashboard`.
- **Data-loss risk:** None. Additive columns with `DEFAULT 0` and 1:1 backfill from `*_npr`.
- **Security risk:** **HIGH if applied alone; mitigated by #11 (`20261216000001`):**
  1. `public.referral_badge_definitions` is created at line 64 and granted `SELECT TO anon, authenticated` at line 134 **without `ENABLE ROW LEVEL SECURITY`**. Migration #11 (`20261216000001_enable_rls_referral_badge_definitions.sql`) resolves this by enabling RLS and adding a `SELECT` policy.
  2. `public.get_my_badges()` (lines 364–368) runs `REVOKE ALL ... FROM PUBLIC, anon` and then `GRANT EXECUTE ... TO anon, authenticated`. Although `private.require_user()` rejects `anon` at runtime, `anon` should not have `EXECUTE` granted.
  3. Inside `private.try_credit_referral()` (lines 643–647), `PERFORM public.evaluate_my_badges();` is wrapped in `EXCEPTION WHEN OTHERS THEN NULL;` because `auth.uid()` is `NULL` when invoked from the `auth.users` trigger (inviter badges `referrals_3` / `referrals_5` are still awarded directly on lines 650–665).
- **Execution risk:** Low-Medium. Wrapped in `BEGIN; ... COMMIT;`. `UPDATE` backfills on `user_reward_balances` and `referral_rewards` lock those tables briefly.
- **Dependencies:** `20261213000001_referral_onboarding_gate_and_invitee_rewards.sql`.
- **Required preconditions:** **Must be pushed together with `20261216000001_enable_rls_referral_badge_definitions.sql`** so `referral_badge_definitions` never exists without RLS.
- **Final verdict:** **NEEDS REVIEW**

---

### 10. `20261215000001_claim_notification_outbox.sql`

- **Purpose:** Adds atomic lease-claiming (`claimed_at`, `claim_token`, partial index `notification_outbox_lease_idx`, and `public.claim_notification_outbox(integer)` using `FOR UPDATE SKIP LOCKED`) to `public.notification_outbox`.
- **Objects affected:** Table `public.notification_outbox`, index `notification_outbox_lease_idx`, function `public.claim_notification_outbox(integer)`.
- **Data-loss risk:** None. Additive nullable columns and index.
- **Security risk:** Low. `SECURITY DEFINER`, `SET search_path = ''`, `REVOKE ALL ... FROM PUBLIC, anon, authenticated`, `GRANT EXECUTE ... TO service_role`.
- **Execution risk:** Low. Wrapped in `BEGIN; ... COMMIT;`.
- **Dependencies:** `20261212000002_follow_comments_push_outbox.sql` (`public.notification_outbox`).
- **Required preconditions:** Deploy updated `supabase/functions/process-push-outbox/index.ts` and configure `PUSH_OUTBOX_CRON_SECRET` + cron scheduler.
- **Final verdict:** **SAFE**

---

### 11. `20261216000001_enable_rls_referral_badge_definitions.sql`

- **Purpose:** Enables Row Level Security on `public.referral_badge_definitions` and creates the `referral_badge_definitions_read` `SELECT` policy for `anon, authenticated`.
- **Objects affected:** Table `public.referral_badge_definitions` (RLS enabled + policy `referral_badge_definitions_read`).
- **Data-loss risk:** None.
- **Security risk:** Positive security fix (closes missing RLS on `referral_badge_definitions` introduced in `20261214000001`).
- **Execution risk:** Low. Wrapped in `BEGIN; ... COMMIT;`, idempotent (`DROP POLICY IF EXISTS`), ends with `NOTIFY pgrst, 'reload schema'`.
- **Dependencies:** `20261214000001_points_system_and_referral_badges.sql`.
- **Required preconditions:** None beyond #9.
- **Final verdict:** **SAFE**

---

## Summary of Actionable Pre-Push Checklist

1. **Backup:** Create a manual snapshot/backup of `hqpaaswzpgpaqgttacam` before pushing.
2. **Read-only preflight queries on production:**
   - `SELECT DISTINCT role FROM public.team_members;` (must be subset of `'admin', 'captain', 'vice_captain', 'coach', 'player'`).
   - `SELECT referred_user_id, count(*) FROM public.referral_rewards GROUP BY 1 HAVING count(*) > 1;` (must return 0 rows).
   - `SELECT count(*) FROM public.referral_rewards rr LEFT JOIN public.profiles p ON p.id = rr.inviter_id WHERE p.id IS NULL;` (must return 0 rows).
3. **Atomic batch push:** Push all 11 migrations together (especially keeping `20261212000002` + `20261215000001`, and `20261214000001` + `20261216000001` in the same push).
4. **Edge Function alignment:** Deploy `process-push-outbox`, `send-invitation-code`, and `send-referral-invitation` immediately after pushing.

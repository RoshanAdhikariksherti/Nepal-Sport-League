# NSL Invitation & Referral System — Full-Stack Audit & Remediation

**Project:** Nepal Sport League (NSL)  
**Supabase Project:** `hqpaaswzpgpaqgttacam`  
**Audit Date:** 2026-12-13  
**Status:** **Locally Verified** (161/161 DB security checks passing; awaiting explicit approval to push local migrations to production)

---

## 1. Discovered Invitation & Referral Flows

### A. Referral & Signup Invitation Codes (`invitation_codes`, `user_referral_codes`, `referral_attributions`, `referral_rewards`)
- **Database Objects:**
  - Tables: `public.invitation_codes`, `public.user_referral_codes`, `public.user_onboarding_status`, `public.referral_attributions`, `public.referral_rewards`, `public.user_reward_balances`, `public.referral_badge_definitions`, `public.user_badges`, `public.featured_profile_eligibility`
  - RPCs: `create_referral_invitation(text, text)`, `get_referral_dashboard()`, `verify_referral_code(text)`, `verify_invitation_code(text)`, `complete_onboarding()`, `evaluate_my_badges()`, `get_my_badges()`, `set_featured_profile(boolean)`, `claim_invitation_delivery_quota()`, `mark_invitation_code_as_used(varchar, uuid)` *(legacy)*, `cleanup_expired_invitation_codes()` *(legacy)*
  - Triggers: `on_auth_user_redeem_invitation_code` → `private.redeem_invitation_code_on_signup()`, `on_phone_verified_process_referral` → `private.process_referral_reward()`, `on_auth_user_verified` → `private.sync_verification()`
  - Migrations: `20250101000000`, `20261025000002`, `20261116000002`, `20261116000003`, `20261119000001`, `20261210000001`, `20261211000002`, `20261211000003`, `20261213000001`, `20261214000001`, `20261216000001`
  - Edge Functions: `supabase/functions/send-invitation-code/index.ts`, `supabase/functions/send-referral-invitation/index.ts`, `supabase/functions/delete-account/index.ts`
  - Frontend: `src/app/auth/enter-invitation-code.tsx`, `src/app/auth/send-invitation.tsx`, `src/app/auth/signup.tsx`, `src/lib/auth.ts`, `src/lib/rpc.ts`, `src/lib/edge-dispatch.ts`

### B. Shareable Team Invite Codes (`team_invites`)
- **Database Objects:** `public.team_invites`
- **RPCs:** `create_team_invite(uuid, int, int)`, `revoke_team_invite(uuid)`, `accept_team_invite(text)`, `list_team_invites(uuid)`
- **Frontend:** `src/app/teaminvitescreen.tsx`, `src/lib/rpc.ts`, `src/lib/share-links.ts`

### C. Direct Player / Phone Team Invitations (`team_member_invites`)
- **Database Objects:** `public.team_member_invites`
- **RPCs:** `invite_player(uuid, uuid)`, `invite_by_phone(uuid, text)`, `cancel_team_member_invite(uuid)`, `list_team_member_invites(uuid)`, `list_my_team_invites()`, `respond_team_member_invite(uuid, boolean)`
- **Frontend:** `src/app/teaminvitescreen.tsx` (currently only calls `invite_by_phone`; missing `list_my_team_invites`, `respond_team_member_invite`, `list_team_member_invites`, `cancel_team_member_invite`)

### D. Tournament / League Team Invitations (`league_team_invites`)
- **Database Objects:** `public.league_team_invites`, `public.leagues.invite_code`
- **RPCs:** `invite_team_to_league(uuid, uuid)`, `respond_league_invite(uuid, uuid, boolean)`, `get_or_create_league_invite_code(uuid)`, `join_league_by_code(text, uuid)`
- **Frontend:** `src/app/tournamentdetailsscreen.tsx` (calls `invite_team_to_league`, `get_or_create_league_invite_code`; missing UI for team admins to accept/decline `respond_league_invite`)

---

## 2. Production Migration Status (Read-Only Check)
- Command: `supabase migration list --remote` against `hqpaaswzpgpaqgttacam` (Nepal Sport League production).
- Result: All migrations through `20261216000001` (`20261216000001_enable_rls_referral_badge_definitions.sql`) are applied on production. `20261216000002` is local-only.
- Previously identified risks rechecked against production migrations:
  - `invitation_codes` `UPDATE` privileges: **Already revoked** from `PUBLIC, anon, authenticated` in `20261211000002`. (Stale RLS `invitation_codes_update` policy remains and will be dropped.)
  - `ON DELETE RESTRICT` on `referral_rewards` / `user_reward_balances` / `referral_attributions`: **Still present** — blocks `delete-account` for users with referral history.
  - Database-level immutability trigger on `referral_rewards`: **Missing** — needs `BEFORE UPDATE OR DELETE` trigger.
  - Invitation consumed before phone-match validation: `try_credit_referral` in `20261213000001`/`20261214000001` already releases targeted invitations on `recipient_phone_mismatch`; `redeem_invitation_code_on_signup()` still needs active-inviter validation.

---

## 3. Confirmed Findings & Remediation Checklist

| ID | Severity | Area | Finding | Status |
|---|---|---|---|---|
| INV-01 | Critical | Frontend (`teaminvitescreen.tsx`) | `accept_team_invite` returns `NULL` (not error) for invalid/expired/revoked codes, causing UI to show "Invite Accepted" success! | **Fixed** |
| INV-02 | Critical | DB (`mark_invitation_code_as_used`) | Still executable by `authenticated`; allows self-redemption and bypasses `referral_attributions`. | **Fixed** (`20261217000001`) |
| INV-03 | High | DB (`ON DELETE RESTRICT`) | `referral_rewards`, `user_reward_balances`, `referral_attributions` block `delete-account` (`auth.admin.deleteUser`). | **Fixed** (`20261217000001`) |
| INV-04 | High | DB (`referral_rewards`) | Missing `BEFORE UPDATE OR DELETE` immutability trigger on reward ledger. | **Fixed** (`20261217000001`) |
| INV-05 | High | DB (`cleanup_expired_invitation_codes`) | Publicly executable, missing `SET search_path = ''`, and deletes used rows (FK conflict). | **Fixed** (`20261217000001`) |
| INV-06 | High | Frontend (`teaminvitescreen.tsx`) | No UI for `list_my_team_invites`, `respond_team_member_invite`, `list_team_member_invites`, `cancel_team_member_invite`. | **Fixed** |
| INV-07 | High | Frontend + DB (`league_team_invites`) | No RPC/UI for team admins to list and accept/decline pending `league_team_invites` (`respond_league_invite`). | **Fixed** (`20261217000001` + `teaminvitescreen.tsx`) |
| INV-08 | Medium | DB (`verify_referral_code` / `verify_invitation_code`) | No rate limit for `authenticated`; `verify_invitation_code` exposes `recipient_name` to `anon` and omits `user_referral_codes`. | **Fixed** (`20261217000001`) |
| INV-09 | Medium | DB (`redeem_invitation_code_on_signup`) | Does not verify inviter profile `status = 'active'` before attributing referral. | **Fixed** (`20261217000001`) |
| INV-10 | Medium | DB (`get_my_badges`) | Granted to `anon` even though it calls `private.require_user()`. | **Fixed** (`20261217000001`) |
| INV-11 | Medium | Edge/Client (`edge-dispatch.ts`, `send-invitation.tsx`) | `sendReferralInvitationViaEdge` reads `body?.code` instead of `body?.referralCode`; `send-invitation.tsx` retries fallback after `429`. | **Fixed** |
| INV-12 | Medium | Routing (`notification-routing.ts`) | `team_invite` notification routes to `TeamProfileDetail` instead of `TeamInvite`. | **Fixed** |

---

## 4. Verification Log
- `npm run typecheck` (`tsc --noEmit`): **Passed** (exit code `0`).
- `npm test -- --runInBand`: **Passed** (`32 passed, 32 total` suites; `419 passed, 419 total` tests).
- `npm run lint` (`eslint .`): **Passed** (`0 errors`, `17` pre-existing warnings in unrelated files).
- `git diff --check`: **Passed** (exit code `0`).
- `supabase/tests/run_migrations.sh nsl_test` (on isolated PostgreSQL 18.3 instance on port `54329`): **Passed** (all 50 migrations including `20261217000001` and `20261217000002` applied cleanly).
- `supabase/tests/test_security.py` against `nsl_test`: **PASSED 161, FAILED 0**:
  - **Public RPC & Anon Table Grant Audit:**
    - `get_booked_slots(uuid, date)`: Intentionally public (returns only `time_slot` strings for ground availability). Added to `allowed_anon_rpcs`.
    - `get_follow_stats(uuid)`: Intentionally public (returns aggregate `followers_count`/`following_count` integers only). Added to `allowed_anon_rpcs`.
    - `list_post_comments(uuid, int, int)`: Intentionally public (enforces `private.can_view_team(tp.team_id)` and `deleted_at IS NULL`). Added to `allowed_anon_rpcs`.
    - `public.referral_badge_definitions`: Unnecessary `anon` table `SELECT` grant revoked via `20261217000002_revoke_anon_table_grant_referral_badge_definitions.sql` (clients read badges via `authenticated`-only `get_my_badges()`). Verified `anon has zero table grants` and `anon` `SELECT` returns `42501`.
  - **All invitation/referral/security checks passed**: v3 referral lifecycle (`complete_onboarding` + 50 points for inviter & invitee, idempotency), `referral_rewards` immutability trigger (`UPDATE`/`DELETE` blocked with `42501`), `delete_my_account` + `auth.users` deletion + direct `profiles` deletion (`ON DELETE SET NULL` preserves ledger & attribution with `NULL` `inviter_id`, `user_reward_balances` cascades), `cleanup_expired_invitation_codes` (deletes unused expired codes, preserves referenced codes), `mark_invitation_code_as_used` revoked, `get_my_badges` / `list_my_league_invites` revoked from `anon`, `verify_invitation_code` `recipient_name` masked for `anon`.
- **Pending Approval / Deployment:**
  - `supabase/migrations/20261216000002_restrict_ground_booking_direct_writes.sql` (local-only prior to this audit)
  - `supabase/migrations/20261217000001_harden_invitation_and_referral_system.sql` (created in this audit; not pushed to production)
  - `supabase/migrations/20261217000002_revoke_anon_table_grant_referral_badge_definitions.sql` (created in this audit; not pushed to production)

---

## 5. Next Phase Prepared
- **Next Phase:** Comprehensive RLS and Database Permissions Audit across all tables, views, RPCs, and storage policies in `supabase/migrations/` (not started in this task).

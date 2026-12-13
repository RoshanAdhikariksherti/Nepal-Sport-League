# Post-Migration Verification: Production Supabase

- **Target:** Nepal Sport League production, project `hqpaaswzpgpaqgttacam` (ACTIVE_HEALTHY)
- **Mode:** Read-only. No migrations run, no data written, no objects dropped or recreated, no RPCs executed.
- **Method:** `supabase db query --remote --read-only` catalog reads (`pg_class`, `pg_proc`, `pg_policies`, `pg_constraint`, `pg_indexes`, `pg_trigger`, `cron.job`), `supabase migration list --linked`, `supabase functions list`, and a static scan of `src/` and `supabase/migrations/`. Expected objects were derived from the migration files.
- **Limits:** Catalog presence and definitions are verified. Runtime behaviour is not. `scripts/check-schema.mjs --live` was **not** run, because it POSTs to every RPC and could mutate production.

## Summary

| # | Area | Verdict |
|---|---|---|
| 1 | Tables / columns | PASS |
| 2 | RPC contracts (105) | FAIL (2 mismatches) |
| 3 | 32 queried tables | PASS |
| 4 | RLS enablement | PASS |
| 5 | `referral_badge_definitions` policy | PASS |
| 6 | Referral / onboarding triggers | PASS (catalog); runtime BLOCKED |
| 7 | Points / badge functions | PASS (catalog); runtime BLOCKED |
| 8 | Notification outbox claim | PASS (claim function); delivery chain FAIL |
| 9 | Invitation quota / claim | PASS (catalog); runtime BLOCKED |
| 10 | Community / clubs / recruitment / tournaments | PASS (catalog); runtime BLOCKED |
| 11 | FKs / indexes / triggers | PASS |
| 12 | Migration history | PASS |
| 13 | Data integrity | PASS (limited: `referral_rewards` is empty) |
| 14 | Edge Function deployments | FAIL (4 of 9 missing) |

**Overall: NOT VERIFIED FOR RELEASE.** Two RPC argument mismatches and four missing Edge Functions are confirmed failures. Functional behaviour is unverified.

---

## 1. Tables / columns: PASS
- Evidence: all 57 public base tables exist live. 447 expected columns from migrations are all present (live total 487, including extras). `messages_with_sender` is a view.

## 2. RPC contracts: FAIL
- Evidence: all 105 client-referenced RPCs exist live with `secdef = true`. Argument keys were compared with each `.rpc(name, {...})` call in `src/`.
- **FAIL `block_user`** (`src/lib/rpc.ts:375`): sends `{ p_target_id }`. Live and `supabase/migrations/20260101000007_rpc_part3.sql:233` define `p_user_id`. Calls fail at runtime with a missing-argument error.
- **FAIL `unblock_user`** (`src/lib/rpc.ts:386`): same mismatch (`20260101000007_rpc_part3.sql:252`). Two callers in `src/`, one of them a test. The wrappers `blockUserRpc`/`unblockUserRpc` are exported but no UI screen calls them.
- Remaining 103 RPCs: argument keys are a subset of the live signature.

## 3. 32 queried tables: PASS
- Evidence: `node scripts/check-schema.mjs` passes (32 tables, 105 RPCs). All 32 names are among the 57 live base tables.

## 4. RLS enablement: PASS
- Evidence: `pg_class.relrowsecurity` is true for all 57 public base tables; none are off. Expected tables without RLS: none.
- Note (owner decision): `get_match_lineup` is granted to `anon` by explicit grant (`20261110000003_missing_features_rpcs.sql:182`, reaffirmed in `20261210000002_fix_get_match_lineup.sql:50`). It returns player display names, avatars, and captain flags for any match UUID, with no auth check. Confirm this is intended, since the match detail screen (`src/app/matchdetailsscreen.tsx:108`) is the only caller.
- Note: `verify_referral_code` is anon-callable by design (signup code lookup). It returns the inviter's display name and code validity only.

## 5. `referral_badge_definitions` policy: PASS
- Evidence: RLS on. One policy, `referral_badge_definitions_read`, PERMISSIVE, SELECT, roles `anon, authenticated`, `qual = true`. This matches `20261216000001_enable_rls_referral_badge_definitions.sql`.

## 6. Referral / onboarding triggers: PASS (catalog)
- Evidence: enabled (`O`) on `auth.users`: `on_auth_user_created` (`handle_new_user`), `on_auth_user_redeem_invitation_code` (`redeem_invitation_code_on_signup`), `on_phone_verified_process_referral` (`process_referral_reward`). Live functions `complete_onboarding`, `create_referral_invitation`, `try_credit_referral` (`FOR UPDATE`) and `ensure_user_referral_code` exist.
- **BLOCKED (runtime):** credit and onboarding behaviour not executed.

## 7. Points / badge functions: PASS (catalog)
- Evidence: `award_badge(p_user uuid, p_badge text)`, `evaluate_my_badges()`, `get_my_badges()` exist live. `get_my_badges` calls `private.require_user()`, which rejects anon with 401, so its `anon` EXECUTE grant is not an exposure.
- **BLOCKED (runtime):** badge awarding and points not executed.

## 8. Notification outbox claim: PASS (claim function); delivery chain FAIL
- Evidence: live `claim_notification_outbox(p_limit int)` uses `FOR UPDATE SKIP LOCKED`, a 5-minute stale-claim window, and `claim_token` fencing. It is `secdef`, `search_path=""`, granted to `service_role` only (`anon = false`, `auth = false`). The live body matches `20261215000001_claim_notification_outbox.sql`. Trigger `trg_enqueue_push_on_notification` is enabled.
- **FAIL (delivery):** nothing in production invokes the push worker. The `process-push-outbox` Edge Function is not deployed (section 14), and the only `cron.job` is `nsl-maintenance` (`select public.run_maintenance()`, `*/15`). The pg_net dispatch migration (`20261209000001_push_dispatch_via_pg_net.sql`) exists only in a `.claude/worktrees` copy, not in `supabase/migrations/`.

## 9. Invitation quota / claim: PASS (catalog)
- Evidence: live `claim_invitation_delivery_quota()` calls `private.rate_limit('invitation_delivery', 10, interval '1 hour')`, `secdef`, granted to `authenticated` and `service_role`, not `anon`. Matches `20261211000003_durable_invitation_delivery_quota.sql`.
- **BLOCKED (runtime):** quota enforcement and `send-invitation-code` delivery not executed.

## 10. Community / clubs / recruitment / tournaments: PASS (catalog)
- Evidence: tables `team_recruitments`, `league_team_invites`, `team_post_comments`, `user_follows` exist with RLS. Policies `team_recruitments_read`, `league_team_invites_read`, `team_post_comments_read`, `user_follows_read` exist. Required RPCs are live.
- **BLOCKED (runtime):** no functional tests executed.

## 11. FKs / indexes / triggers: PASS
- FKs: 115 live, none unvalidated.
- Indexes: all expected indexes present. This includes the private-schema set (`rate_events_lookup`, `audit_log_actor`, `phone_otp_ip_events_lookup_idx`, `phone_otp_ip_events_expiry_idx`, and PKs). An earlier parser report of these as missing was a filter artifact.
- Triggers: 24 expected present. None disabled.

## 12. Migration history: PASS
- Evidence: `supabase migration list --linked` shows 52 local and 52 remote, all matched. Remote versions include `20261210000001` through `20261216000001`, so all 11 migrations listed as pending in the BLK-001 record are now applied. Max applied `20261216000001`. Zero duplicates.

## 13. Data integrity: PASS (limited)
- `referral_rewards` duplicate `referred_user_id`: none. Note: the table has 0 rows, so this check is vacuous.
- Orphan `referral_attributions.inviter_id` (no matching `auth.users` row): 0.
- `team_members.role` values: `captain` 16, `vice_captain` 12, `player` 28. The `team_members_role_check` constraint allows `admin, captain, vice_captain, coach, player`.

## 14. Edge Function deployments: FAIL
- Production (5 ACTIVE): `welcome-email`, `send-whatsapp-otp`, `send-invitation-code`, `verify-whatsapp-otp`, `delete-account`. Their `verify_jwt` matches `supabase/config.toml`.
- Source has 9 functions. **Missing from production (4):**
  - **FAIL `export-account-data`:** called by `src/app/appsettingsscreen.tsx:417`. Account export is broken at runtime.
  - **FAIL `send-push-notification`:** called by `src/lib/push-notifications.ts:147`. Push send is broken at runtime.
  - **FAIL `process-push-outbox`:** no cron or caller in production (see section 8).
  - **FAIL `send-referral-invitation`:** no caller in `src/`. Deployment drift; lower severity.

---

## Findings to fix (no action taken; read-only run)
1. `src/lib/rpc.ts:375,386`: change `block_user` / `unblock_user` to send `{ p_user_id }`, or change the RPC. Decide which side is canonical.
2. Deploy `export-account-data`, `send-push-notification`, and `process-push-outbox`, then schedule the worker. Deploy `send-referral-invitation` or remove its source.
3. Owner decision: confirm anon access to `get_match_lineup`.

## Not verified
Runtime behaviour of every RPC, trigger, and Edge Function; RLS policy behaviour under real JWTs; push, OTP, email, and Cloudinary delivery.

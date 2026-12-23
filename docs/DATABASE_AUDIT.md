# NSL Database Audit

> **RECONCILED 2026-12-21 (commit `69e1589`):** now **78 migrations** (was 45), **144**
> client-referenced RPCs (all resolve static + live), 38+ public tables. Booking/ownership/
> payment flows re-audited and SAFE at the DB layer (see `docs/PROJECT_STATUS.md` §5–§6).
> **Deployment caution:** hosted project has an out-of-order migration history — never run a
> blanket `supabase db push`; apply single idempotent migrations via
> `supabase db query --remote --yes --file`. Regenerate the stale `remote-introspection.json`.

**Generated:** 2026-12-13
**Branch:** claude/focused-spence-2cc828
**Migrations:** 45 files in `supabase/migrations/`
**Schema Reference:** `docs/NSL_COMPLETE_SCHEMA.sql`

---

## Migration History Analysis

### Migration Files (Chronological)

| # | File | Date | Description | Lines |
|---|------|------|-------------|-------|
| 1 | 20250101000000_create_invitation_codes_table.sql | 2025-01-01 | Legacy invitation codes | 89 |
| 2 | 20260101000001_foundation.sql | 2026-01-01 | Schema, helpers, rate limiting, audit | 218 |
| 3 | 20260101000002_tables.sql | 2026-01-01 | Core tables (34) | 449 |
| 4 | 20260101000003_helpers_triggers.sql | 2026-01-01 | Access helpers, triggers | 573 |
| 5 | 20260101000004_rls.sql | 2026-01-01 | RLS policies + grants | 197 |
| 6 | 20260101000005_rpc_part1.sql | 2026-01-01 | Profile, teams, join requests, invites | 509 |
| 7 | 20260101000006_rpc_part2.sql | 2026-01-01 | Challenges, matches, results, ratings | 551 |
| 8 | 20260101000007_rpc_part3.sql | 2026-01-01 | Spots, posts, chat, safety, devices, search | 453 |
| 9 | 20260101000008_hardening.sql | 2026-01-01 | Function privileges, storage, realtime | 75 |
| 10 | 20261020000009_realtime_publication.sql | 2026-10-20 | Realtime publication config | 34 |
| 11 | 20261020000010_documented_backend.sql | 2026-10-20 | Additional backend functions | 1350 |
| 12 | 20261021000001_verified_phone_registry.sql | 2026-10-21 | user_verified_phones table | 89 |
| 13 | 20261021000002_verified_phone_required_for_invites.sql | 2026-10-21 | Phone verification for invites | 45 |
| 14 | 20261021000011_direct_chats.sql | 2026-10-21 | Direct chat support | 38 |
| 15 | 20261021000012_team_member_cap_15.sql | 2026-10-21 | Team member limit | 32 |
| 16 | 20261021000013_app_wiring.sql | 2026-10-21 | App integration wiring | 125 |
| 17 | 20261022000014_auth_profile_names.sql | 2026-10-22 | Auth profile name sync | 42 |
| 18 | 20261023000001_advanced_messaging.sql | 2026-10-23 | Messaging enhancements | 145 |
| 19 | 20261025000001_phone_otp_codes.sql | 2026-10-25 | Phone OTP infrastructure | 128 |
| 20 | 20261025000002_security_and_fixes.sql | 2026-10-25 | Security fixes | 310 |
| 21 | 20261027000001_guest_browsing.sql | 2026-10-27 | Guest browsing support | 255 |
| 22 | 20261027000002_admin_team_edit.sql | 2026-10-27 | Admin team editing | 102 |
| 23 | 20261027000003_team_admin_role.sql | 2026-10-27 | Team admin role | 89 |
| 24 | 20261027000004_picture_change_lock.sql | 2026-10-27 | Avatar change restrictions | 68 |
| 25 | 20261027000005_default_settings_on.sql | 2026-10-27 | Default settings | 28 |
| 26 | 20261101000001_platform_admin_probe.sql | 2026-11-01 | Platform admin probe | 32 |
| 27 | 20261101000002_performance_indexes.sql | 2026-11-01 | Performance indexes | 130 |
| 28 | 20261110000001_honour_notification_preferences.sql | 2026-11-10 | Notification prefs in notify | 48 |
| 29 | 20261110000002_list_team_invites.sql | 2026-11-10 | List team invites RPC | 52 |
| 30 | 20261110000003_missing_features_rpcs.sql | 2026-11-10 | Missing RPCs | 620 |
| 31 | 20261114000001_restrict_ground_bookings_and_bracket_picks.sql | 2026-11-14 | Ground/bracket restrictions | 82 |
| 32 | 20261115000001_atomic_phone_otp_limits.sql | 2026-11-15 | Atomic phone OTP limits | 72 |
| 33 | 20261116000001_team_admin_match_visibility.sql | 2026-11-16 | Team admin match visibility | 45 |
| 34 | 20261116000002_redeem_invitation_codes_on_signup.sql | 2026-11-16 | Invitation code redemption | 58 |
| 34 | 20261116000003_grant_invitation_code_insert.sql | 2026-11-16 | Grant invitation insert | 32 |
| 35 | 20261116000004_consume_phone_otp_atomically.sql | 2026-11-16 | Atomic OTP consumption | 68 |
| 36 | 20261116000005_harden_whatsapp_otp_delivery.sql | 2026-11-16 | WhatsApp OTP hardening | 120 |
| 37 | 20261116000006_whatsapp_auth_hardening.sql | 2026-11-16 | WhatsApp auth hardening | 150 |
| 38 | 20261119000001_referral_rewards_system.sql | 2026-11-19 | Referral rewards | 980 |
| 39 | 20261119000002_allow_team_leaders_to_join_leagues.sql | 2026-11-19 | Team leaders join leagues | 38 |
| 40 | 20261123000002_premium_access.sql | 2026-11-23 | Premium access | 52 |
| 41 | 20261210000001_fix_on_auth_user_verified_trigger.sql | 2026-12-10 | Fix verified trigger | 42 |
| 42 | 20261210000002_fix_get_match_lineup.sql | 2026-12-10 | Fix match lineup | 38 |

### Observations
- **45 migrations** over ~1 year (Jan 2025 - Dec 2026)
- **8 "fix" migrations** indicate iterative corrections
- **Multiple migrations on same day** (e.g., 2026-11-16 has 5)
- **Schema evolution:** Columns added post-initial (skill, home_ground, lat/lng on spots, etc.)
- **RPC drift:** Early RPCs don't match later schema additions

---

## Schema vs Migration Reconciliation

### Tables in Complete Schema (37 public)
| Table | Created In | Columns Added Later |
|-------|------------|---------------------|
| sports | 0002 | - |
| profiles | 0002 | setup_completed, terms_accepted_at, terms_version (0040) |
| user_verified_phones | 0012 | - |
| profile_areas | 0002 | - |
| user_settings | 0002 | - |
| player_sports | 0002 | position (0002 complete schema) |
| player_stats | 0002 | - |
| grounds | 0002 | - |
| teams | 0002 | skill, home_ground, slug (0002 complete schema) |
| team_members | 0002 | - |
| team_stats | 0002 | no_shows, sportsmanship_sum, punctuality_sum, skill_sum (0002 complete) |
| team_join_requests | 0002 | - |
| team_invites | 0002 | - |
| leagues | 0010/0002 complete | - |
| league_teams | 0010/0002 complete | - |
| challenges | 0002 | format, league_id (0002 complete schema) |
| challenge_requests | 0002 | - |
| matches | 0002 | lat, lng, format, league_id, reminder_sent_at (0002 complete) |
| match_players | 0002 | - |
| match_time_proposals | 0002 | - |
| spot_posts | 0002 | lat, lng, players_per_side, min_skill (0002 complete) |
| spot_requests | 0002 | - |
| match_results | 0002 | - |
| player_ratings | 0002 | - |
| team_ratings | 0002 | sportsmanship, punctuality, skill, arrival, level_match (0002 complete) |
| team_posts | 0002 | image_path (0002 complete) |
| team_post_likes | 0002 | - |
| conversations | 0002 | - |
| conversation_members | 0002 | - |
| messages | 0002 | - |
| notifications | 0002 | - |
| device_tokens | 0002 | - |
| blocks | 0002 | - |
| reports | 0002 | target_type: match, ground (0002 complete) |
| invitation_codes | 0000 | referral_code (0038) |
| referral_rewards | 0038 | - |
| user_reward_balances | 0038 | - |

### Private Schema Tables
| Table | Created In | Purpose |
|-------|------------|---------|
| rate_events | 0001 | Rate limiting |
| audit_log | 0001 | Audit trail |
| platform_admins | 0001 | Admin users |
| user_home | 0002 | Precise location (not exposed) |

### Ghost References
| Reference | In | Issue |
|-----------|-----|-------|
| team_member_invites | anonymize_user trigger (0003/0003 complete) | Table doesn't exist |
| private.norm_phone | record_verified_phone, process_referral_reward | Function doesn't exist |

---

## RPC Function Drift Analysis

### Early RPCs (0005, 0006, 0007) vs Complete Schema

| RPC | Early Version | Complete Schema | Drift |
|-----|---------------|-----------------|-------|
| create_team | No p_skill, p_home_ground | Has skill, home_ground columns | Missing params |
| update_team | No p_skill, p_home_ground | Has skill, home_ground columns | Missing params |
| decide_challenge_request | Basic match insert | Match has format, league_id, lat, lng | Missing columns |
| create_spot_post | Basic insert | Spot has lat, lng, players_per_side, min_skill | Missing columns |
| rate_team | Only stars | Has sportsmanship, punctuality, skill, arrival, level_match | Missing dimensions |

### Missing RPCs (Referenced but not in early migrations)
| RPC | Referenced By | Added In |
|-----|---------------|----------|
| resolve_whatsapp_account | verify-whatsapp-otp Edge Function | 0010/0030 |
| list_my_matches | home.tsx | 0010/0030 |
| list_leagues | home.tsx | 0010/0030 |
| admin_list_* | admindashboardscreen | 0010/0030 |
| get_match_lineup | 0042 fix migration | 0042 |

---

## Index Analysis

### From Migration 0027 (performance_indexes.sql) + Schema
| Table | Index | Purpose |
|-------|-------|---------|
| sports | PK (id), unique (slug) | Lookup |
| profiles | PK (id), trigger updated_at | User lookup |
| profiles | avatar_path check constraint | Storage path validation |
| profile_areas | PK (user_id) | User area |
| user_settings | PK (user_id) | User settings |
| player_sports | PK (user_id, sport_id) | User sports |
| player_stats | PK (user_id) | User stats |
| grounds | PK (id), geo (lat, lng) | Nearby search |
| teams | PK (id), unique name (active), sport (active) | Team lookup |
| team_members | PK (team_id, user_id), unique captain/vice, user_idx | Membership |
| team_stats | PK (team_id) | Team stats |
| team_join_requests | PK (id), unique pending, team_idx | Requests |
| team_invites | PK (id), unique code_hash | Invites |
| leagues | PK (id), unique name+sport | Leagues |
| league_teams | PK (league_id, team_id), team_idx | League teams |
| challenges | PK (id), open (starts_at), geo (lat,lng), team | Challenge discovery |
| challenge_requests | PK (id), unique challenge+team, team_idx | Requests |
| matches | PK (id), unique challenge_id, team_a, team_b | Matches |
| match_players | PK (match_id, user_id), user_idx | Lineups |
| match_time_proposals | PK (id), unique pending | Time proposals |
| spot_posts | PK (id), unique open per match+team, open (starts_at) | Spots |
| spot_requests | PK (id), unique spot+user | Spot requests |
| match_results | PK (match_id) | Results |
| player_ratings | PK (id), unique match+rater+ratee, ratee_idx | Ratings |
| team_ratings | PK (id), unique match+rater+team, team_idx | Team ratings |
| team_posts | PK (id), team+created_at (active) | Posts |
| team_post_likes | PK (post_id, user_id) | Likes |
| conversations | PK (id), unique match_id, unique team_id | Conversations |
| conversation_members | PK (conv_id, user_id), user_idx | Members |
| messages | PK (id), conv+id desc | Chat |
| notifications | PK (id), user+id desc | Notifications |
| device_tokens | PK (id), unique token, user_idx | Devices |
| blocks | PK (blocker, blocked), blocked_idx | Blocks |
| reports | PK (id), unique open per reporter+target | Reports |
| invitation_codes | PK (id), unique referral_code, code | Invitations |
| referral_rewards | PK (id), unique invitation, unique referred, inviter_idx | Rewards |
| user_reward_balances | PK (user_id) | Balances |

### Missing Indexes (Potential)
| Table | Missing Index | Query Pattern |
|-------|---------------|---------------|
| matches | league_id + status | League fixtures |
| challenges | league_id + status | League challenges |
| player_ratings | match_id + rater_id | Match ratings lookup |
| team_ratings | match_id + rater_id | Match team ratings |
| messages | sender_id | User sent messages |

---

## Constraint Analysis

### Check Constraints (from schema)
| Table | Constraint | Validation |
|-------|------------|------------|
| sports | min_team_size <= default <= max | Team size bounds |
| profiles | display_name length 2-40, clean text | Name quality |
| profiles | avatar_path format + ownership | Storage security |
| profiles | status in (active, suspended, deleted) | State machine |
| profile_areas | area_label length 2-60 | Area quality |
| user_settings | language in (en, ne) | Localization |
| player_sports | skill in (beginner, intermediate, pro) | Skill levels |
| player_stats | all counts >= 0 | Non-negative |
| grounds | lat/lng bounds | Geo validity |
| teams | name length 3-40, clean | Name quality |
| teams | logo_path format + ownership | Storage security |
| teams | team_size 2-30 | Team size |
| teams | status in (active, deleted) | State machine |
| team_members | role in (captain, vice_captain, player) | Roles |
| team_stats | all counts >= 0 | Non-negative |
| team_join_requests | status in (pending, accepted, declined, cancelled) | State machine |
| team_invites | max_uses 1-50, uses >= 0 | Invite limits |
| leagues | ends_on >= starts_on | Date validity |
| challenges | players_per_side 2-22 | Match size |
| challenges | skill in (beginner, intermediate, pro) | Skill levels |
| challenges | status in (open, confirmed, cancelled, expired) | State machine |
| challenge_requests | status in (pending, accepted, declined, withdrawn) | State machine |
| matches | team_a <> team_b | Different teams |
| matches | players_per_side 2-22 | Match size |
| matches | status in (scheduled, awaiting_result, completed, cancelled, disputed) | State machine |
| match_players | source in (team, spot) | Source type |
| match_time_proposals | status in (pending, accepted, declined, withdrawn) | State machine |
| spot_posts | positions <= 8, spots 0-11 | Spot limits |
| spot_posts | status in (open, filled, closed) | State machine |
| spot_requests | status in (pending, accepted, declined, withdrawn) | State machine |
| match_results | scores in range, winner enum | Score validity |
| match_results | status in (pending, confirmed, disputed) | State machine |
| match_results | attempts 1-3 | Retry limit |
| player_ratings | all ratings 1-5 | Rating scale |
| player_ratings | rater <> ratee | No self-rate |
| team_ratings | stars 1-5, sub-ratings 1-5 | Rating scale |
| team_ratings | arrival in (on_time, late, no_show) | Arrival enum |
| team_ratings | level_match in (weaker, about_right, stronger) | Level enum |
| team_posts | body length 1-1000, clean | Content quality |
| team_posts | image_path format + team ownership | Storage security |
| conversations | kind + match_id/team_id xor | Type safety |
| messages | body length 1-2000, clean | Content quality |
| notifications | kind format, title/body length | Notification quality |
| notifications | data <= 1KB | Payload size |
| device_tokens | token length 20-300, no control chars | Token validity |
| device_tokens | platform in (ios, android, web) | Platform enum |
| blocks | blocker <> blocked | No self-block |
| reports | target_type enum, reason enum | Report types |
| reports | target_id length 1-64, alphanumeric | Target format |
| invitation_codes | referral_code format (when present) | Code format |
| referral_rewards | amount > 0, inviter <> referred | Reward validity |
| user_reward_balances | balance >= 0, earned >= 0, referrals >= 0 | Non-negative |

### Foreign Keys
All FKs use `ON DELETE CASCADE` or `SET NULL` appropriately:
- Profiles → auth.users (implicit, same UUID)
- Team members → teams + profiles (CASCADE)
- Match players → matches + profiles + teams (CASCADE/RESTRICT)
- Messages → conversations + profiles (CASCADE)
- Notifications → profiles (CASCADE)
- etc.

---

## Trigger Analysis

### Active Triggers
| Trigger | Table | Timing | Function | Purpose |
|---------|-------|--------|----------|---------|
| profiles_touch | profiles | BEFORE UPDATE | touch_updated_at | Updated timestamp |
| user_settings_touch | user_settings | BEFORE UPDATE | touch_updated_at | Updated timestamp |
| teams_touch | teams | BEFORE UPDATE | touch_updated_at | Updated timestamp |
| challenges_touch | challenges | BEFORE UPDATE | touch_updated_at | Updated timestamp |
| matches_touch | matches | BEFORE UPDATE | touch_updated_at | Updated timestamp |
| match_results_touch | match_results | BEFORE UPDATE | touch_updated_at | Updated timestamp |
| on_auth_user_created | auth.users | AFTER INSERT | handle_new_user | Profile creation |
| on_auth_user_verified | auth.users | AFTER UPDATE | sync_verification | Email/phone sync |
| record_verified_auth_phone | auth.users | AFTER INSERT/UPDATE | record_verified_phone | Verified phone registry |
| on_auth_user_deleted | auth.users | AFTER DELETE | handle_deleted_user | Anonymization |
| release_deleted_auth_user_phones | auth.users | AFTER DELETE | release_deleted_user_phones | Phone release |
| team_member_change | team_members | AFTER INSERT/UPDATE/DELETE | on_team_member_change | Chat sync |
| messages_before_insert | messages | BEFORE INSERT | before_message_insert | Validation + rate limit |
| grounds_before_insert | grounds | BEFORE INSERT | before_ground_insert | Validation + rate limit |
| blocks_before_insert | blocks | BEFORE INSERT | before_block_insert | Rate limit |
| reports_before_insert | reports | BEFORE INSERT | before_report_insert | Rate limit |

### Trigger Issues
1. **record_verified_auth_phone** → calls missing `private.norm_phone`
2. **on_auth_user_verified** fixed in 0041 but may have duplicate
3. **handle_new_user** missing new profile columns (setup_completed, etc.)

---

## RLS Policy Completeness

### Policy Count by Table
| Table | Policies | Coverage |
|-------|----------|----------|
| sports | 1 (read) | ✅ |
| profiles | 2 (read, update) | ✅ |
| user_verified_phones | 1 (read own) | ✅ |
| profile_areas | 4 (CRUD) | ✅ |
| user_settings | 2 (read, update) | ✅ |
| player_sports | 4 (CRUD) | ✅ |
| player_stats | 1 (read) | ✅ |
| grounds | 2 (read, insert) | ✅ |
| teams | 1 (read) | ✅ |
| team_members | 1 (read) | ✅ |
| team_stats | 1 (read) | ✅ |
| team_join_requests | 1 (read) | ✅ |
| team_invites | 1 (read) | ✅ |
| leagues | 0 | ⚠️ No policies! |
| league_teams | 0 | ⚠️ No policies! |
| challenges | 1 (read) | ✅ |
| challenge_requests | 1 (read) | ✅ |
| matches | 1 (read) | ✅ |
| match_players | 1 (read) | ✅ |
| match_time_proposals | 1 (read) | ✅ |
| spot_posts | 1 (read) | ✅ |
| spot_requests | 1 (read) | ✅ |
| match_results | 1 (read) | ✅ |
| player_ratings | 1 (read) | ✅ |
| team_ratings | 1 (read) | ✅ |
| team_posts | 1 (read) | ✅ |
| team_post_likes | 1 (read) | ✅ |
| conversations | 1 (read) | ✅ |
| conversation_members | 1 (read) | ✅ |
| messages | 2 (read, insert) | ✅ |
| notifications | 3 (read, update, delete) | ✅ |
| device_tokens | 0 | ✅ (RPC only) |
| blocks | 3 (read, insert, delete) | ✅ |
| reports | 2 (read, insert) | ✅ |
| invitation_codes | 1 (read) | ✅ |
| referral_rewards | 1 (read) | ✅ |
| user_reward_balances | 1 (read) | ✅ |

### Critical Gap: Leagues Tables — RESOLVED (false discovery)

> **Verification note (2026-12-13):** This "gap" was a false discovery. The leagues RLS
> policies exist in `20261020000010_documented_backend.sql` (policies `leagues_read` and
> `league_teams_read`) and were further hardened with `active_accounts_only` restrictive
> policies in `20261025000002_security_and_fixes.sql`. No action needed.
**leagues** and **league_teams** have **NO RLS POLICIES** but RLS is enabled (migration 0004 runs `ALTER TABLE ... ENABLE RLS` on all tables). This means:
- `authenticated` users cannot SELECT from leagues (default deny)
- Application will fail to read leagues data

---

## Function Privileges (Migration 0008)

### Grant Matrix
| Function Category | Public | Anon | Authenticated | Service Role |
|-------------------|--------|------|---------------|--------------|
| All public functions | REVOKED | REVOKED | GRANT (except maintenance, public cards) | GRANT |
| run_maintenance | REVOKED | REVOKED | REVOKED | GRANT |
| public_team_card | REVOKED | GRANT | GRANT | GRANT |
| public_player_card | REVOKED | GRANT | GRANT | GRANT |
| Private helpers (is_clean_text, etc.) | REVOKED | REVOKED | GRANT | GRANT |

### Helper Function Grants (from 0003)
20 helper functions granted to `authenticated, service_role`:
- Text validation, UUID casting, LIKE escaping
- User guards, relationship helpers
- Visibility helpers, admin check
- Rate limiting, audit, notifications

---

## Storage Configuration

### Buckets (Migration 0008)
| Bucket | Public | Size Limit | MIME Types | Policies |
|--------|--------|------------|------------|----------|
| avatars | false | 2MB | jpeg, png, webp | 4 (read, insert, update, delete) |
| team-logos | false | 2MB | jpeg, png, webp | 4 (read, insert, update, delete) |

### Storage Policies
**Avatars:**
- Read: `can_see_profile(folder_owner)`
- Insert: `folder = auth.uid()` + path format
- Update/Delete: `folder = auth.uid()`

**Team Logos:**
- Read: `can_view_team(folder_owner)`
- Insert/Update/Delete: `is_team_captain(folder_owner, auth.uid())` + path format

---

## Realtime Publication

### Tables in supabase_realtime (Migration 0008, 0009)
1. messages
2. notifications
3. matches
4. match_results
5. challenge_requests

### Assessment
- ✅ Core realtime features covered
- ✅ RLS filters events (policies apply to realtime)
- ⚠️ No `leagues` or `team_posts` for live updates

---

## Maintenance & Cleanup

### run_maintenance RPC (0007)
Actions:
- Expire open challenges (status → expired)
- Decline challenge requests on expired/cancelled challenges
- Close spot posts past start time
- Decline spot requests on closed posts
- Withdraw time proposals on past matches
- Auto-confirm results after 48h (apply_result)
- Cancel unreported matches after 14 days
- Delete notifications > 90 days
- Delete expired team invites > 7 days
- Delete inactive device tokens > 180 days
- Cleanup rate events > 3 days

### Scheduling
**NOT CONFIGURED** - No pg_cron job visible in migrations or config.toml

---

## Seed Data

### Supabase/seed.sql (27KB)
Contains:
- Sports (5)
- Sample profiles, teams, matches
- Grounds
- Challenges
- Notifications
- Device tokens (test)
- Referral test data

---

## Database Audit Status

| Area | Status | Issues |
|------|--------|--------|
| Migration ordering | ✅ Sequential | 45 migrations, some same-day |
| Schema completeness | ⚠️ Drift | RPCs don't match final schema |
| Ghost references | ❌ 2 found | norm_phone, team_member_invites |
| RLS coverage | ❌ Critical | leagues, league_teams missing policies |
| Indexes | ✅ Good | Comprehensive, few missing |
| Constraints | ✅ Good | Thorough validation |
| Triggers | ⚠️ Issues | 2 triggers call missing function |
| Function privileges | ✅ Correct | Least privilege applied |
| Storage | ✅ Configured | Private buckets, path validation |
| Realtime | ✅ Configured | 5 tables published |
| Maintenance | ⚠️ Not scheduled | run_maintenance not automated |
| Seed data | ✅ Present | Development data available |

---

## Reconciliation Required

### Before Production Deploy
1. **Fix missing `private.norm_phone` function** - blocks phone verification
2. **Remove `team_member_invites` reference** from anonymize_user
3. **Align all RPCs** with final schema columns
4. **Add RLS policies** for leagues and league_teams
5. **Schedule `run_maintenance`** via pg_cron
6. **Consolidate migrations** for clean deployment
7. **Verify remote schema** matches local migrations

### Migration Squash Recommendation
Group into logical phases:
1. Foundation (0001-0004) - Schema, RLS, helpers
2. Core RPCs (0005-0007) - All mutation functions
3. Hardening (0008) - Privileges, storage, realtime
4. Features (0009-0042) - Incremental features
5. Fixes (0041-0042) - Critical corrections
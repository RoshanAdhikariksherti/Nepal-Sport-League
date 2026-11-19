# NSL Project Audit — 04 Supabase Backend Inventory

Read-only audit, 2026-11-15. Sources: all 32 migrations in `supabase/migrations/`, `config.toml`, `seed.sql`, `maintenance_cron.sql`, `migration-ledger.json`, all 7 Edge Functions, client integration files in `src/lib/`, plus a **live read-only probe** of the hosted project (§10).

## 1. Client integration (`src/lib/supabase.ts`)

- `createClient` with `auth: { storage: secureStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false, storageKey: 'auth-token' }`; env validation with placeholder fallback client; explicit comment "no service-role client in app".
- Global fetch monkey-patch: 22s/60s timeouts, 3-attempt retry with backoff for idempotent methods and read-only RPC name patterns (`get_/list_/search_/admin_list_/am_i_/leaderboard/verify_invitation_code/export_my_account_data`), in-flight dedupe, CSRF headers (`X-CSRF-Token`, `X-Requested-With`) on mutating requests (line 91).
- `secureStorage.ts`: SecureStore `AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`, chunked at 1800 chars, AsyncStorage fallback, memory cache, session-cache reset hooks.
- `auth-session.tsx`: `onAuthStateChange` → session context + `reporting.setUserContext` + push registration on SIGNED_IN/TOKEN_REFRESHED/INITIAL_SESSION; bootstrap `getSession()` with event-version guard; unsubscribes on unmount.
- `sign-out.ts`: unregister device tokens → `signOut({scope:'local'})` → remove storage key → `clearSessionCaches()` → redirect.

## 2. Project config (`supabase/config.toml`)

- `project_id = "nsl"`; signup enabled; **anonymous sign-ins disabled**; min password 10 (lower+upper+digit); `jwt_expiry = 3600`; refresh-token rotation (reuse_interval 10); email confirmations on; site_url `nepalsportleague://auth/callback` + deep-link redirects.
- Auth rate limits: email 4/hour-ish, sms 5, sign-in/up 30, token verification 30.
- Per-function `verify_jwt`: `delete-account`, `welcome-email`, `send-push-notification`, `send-invitation-code` = true; `send-whatsapp-otp`, `verify-whatsapp-otp` = **false** (intentional pre-auth flow; security rests on server-side `reserve_phone_otp`/`record_phone_otp_failure` rate limiting and peppered SHA-256 hashing; `_shared/whatsapp.ts` throws if `OTP_HASH_SECRET` unset).

## 3. Tables (38 public + 4 private)

Created across `20260101000001_foundation.sql`, `20260101000002_tables.sql`, `20261020000010_documented_backend.sql`, and later migrations:

**Identity/profile:** `profiles` (id = auth.users.id, **deliberately no FK** so anonymized rows survive deletion; `avatar_path`, `status` active/suspended/deleted), `profile_areas`, `private.user_home`, `user_settings`, `player_sports`, `player_stats` (generated average columns), `user_verified_phones` (phone_e164 pk — one account per number, trigger-maintained)
**Teams:** `teams` (unique `lower(name)`, slug, skill, home_ground, 90-day logo lock columns), `team_members` (unique captain/vice partial indexes, 15-member cap from 20261021000012), `team_stats`, `team_join_requests`, `team_invites` (SHA-256 `code_hash`), `team_member_invites` (by user_id or phone_hash)
**Challenges/matches:** `challenges` (geo, format, league_id), `challenge_requests`, `matches` (unique `challenge_id`, nullable since 20261110000003), `match_players`, `match_time_proposals`, `match_results`, `match_live`
**Open spots:** `spot_posts`, `spot_requests`
**Social:** `team_posts`, `team_post_likes`, `player_ratings` (cols: `skill, teamwork, punctuality, sportsmanship` + comment + hidden), `team_ratings`, `blocks`, `reports` (admin_note/resolved_by/resolved_at)
**Messaging:** `conversations` (kind match/team CHECK), `conversation_members`, `messages` (bigint, read_by/edited_at/attachments), `message_typing`, `direct_conversation_pairs` (RLS on, no grants — RPC-only)
**Leagues:** `leagues`, `league_teams`, `tournament_bracket_picks` (unique user+league, 20261114000001)
**Venue/booking:** `grounds` (geo, verified flag; insert rate-limit trigger 5/day), `ground_bookings` (unique venue/date/slot)
**System:** `notifications`, `device_tokens` (RPC-only), `invitation_codes`, `calendar_events` (20261025000002), `phone_otp_codes` (20261025000001; RLS on, **zero policies** → service-role only), `sports` (seeded 1–5), `invitation_codes`; `private.rate_events`, `private.audit_log`, `private.platform_admins`

## 4. RLS & permissions

- **Every public table has RLS enabled.** Base policies in `20260101000004_rls.sql` via `private.*` guard functions (`can_see_profile`, `is_team_member/admin/captain`, `in_match`, `can_view_challenge/team`, `is_conv_member`, `can_post_in`, `shares_team/match/conversation`, `is_blocked_between`, `is_platform_admin` …).
- `20261020000010` adds a **RESTRICTIVE `active_accounts_only` FOR ALL policy on every RLS-enabled public table and on `storage.objects`** using `(select private.is_active_user())` — suspended/deleted accounts lose all access.
- Lockouts by design: `phone_otp_codes` (no policies), `direct_conversation_pairs` (no grants), `device_tokens` (RPC-only).
- Later tightenings: invitation_codes (replaced weak legacy read-all/update-all from 20250101000000), messages/typing rescoped to conversation members, `ground_bookings_read` narrowed to owner/ground-creator/platform-admin (20261114000001), bracket picks owner-only.
- Lockdown grants: `20260101000001` revokes default privileges; `search_*` RPCs converted to SECURITY DEFINER with an anon branch (20261027000001); anon EXECUTE granted on 7 public-card/list RPCs.
- Admin model: row in `private.platform_admins`, service-role managed; client probe `am_i_platform_admin()` (authenticated-only grant — verified live: anon gets 42501).

## 5. RPCs / SQL functions (115 distinct public names)

All state-changing logic is `SECURITY DEFINER` with pinned `search_path = ''`, stable `PTxxx` error codes via `private.fail`, and `private.rate_limit` (advisory-lock sliding window on `private.rate_events`). Groups:

- **Helpers (private):** require_user/is_active_user/is_verified_user, team role checks, can_see_profile/can_view_team/challenge, is_conv_member/can_post_in, notify (honours user_settings since 20261110000001), notify_team_admins, norm_phone, user_distance_km, require_admin, apply_result, drop_from_upcoming_lineups, require_verified_phone, record_verified_phone, anonymize_user/handle_new_user/handle_deleted_user (auth triggers), rate_limit, audit, fail.
- **Teams:** create/update/delete_team, transfer_captain, set_vice_captain, set_member_position/role, remove_member, leave_team, public_team_card(_by_slug), get_team_profile, get_team_squad, search_teams.
- **Join/invites:** request_to_join_team, cancel_join_request, decide_join_request, list_join_requests, create/list/revoke/accept_team_invite, invite_player, invite_by_phone, respond_team_member_invite, list_team_member_invites, list_my_team_invites, **list_team_invites** (20261110000002 — *not deployed remotely*).
- **Challenges:** create/cancel_challenge, request_challenge, withdraw_challenge_request, decide_challenge_request (creates match + conversation + lineups), search_challenges.
- **Matches:** set_match_lineup, cancel_match, leave_match, propose/respond_match_time, **get_match_lineup** + **get_match_time_proposals** (20261110000003 — *not deployed remotely; get_match_lineup also defective, see §9*), list_my_matches, set_live_score, list_live_matches.
- **Results/ratings:** submit_result (server-computed winner), respond_result, list_rating_tasks, rate_player, rate_team.
- **Spots:** create_spot_post, close_spot_post, search_spots, request_spot, withdraw_spot_request, decide_spot_request, list_spot_requests.
- **Messaging:** start_direct_chat (advisory lock), delete_message, mark_conversation_read, mark_message_read, set_conversation_muted, get_unread_count (defined; unused by client).
- **Social:** block_user, unblock_user, list_my_blocks, report_content.
- **Leagues:** admin_create_league, admin_set_league_status, list_leagues, join/leave_league, league_standings, generate_league_fixtures (round-robin, Asia/Kathmandu), player_leaderboard, team_leaderboard, get_bracket_picks, save_bracket_picks.
- **Booking:** get_booked_slots, book_ground, cancel_booking (20261110000003 — *not deployed remotely*).
- **Profile/system:** save_profile, accept_terms, set_home_location, get_my_home, set_user_settings, verify_invitation_code, register/unregister_device_token, delete_my_device_tokens, am_i_platform_admin, delete_my_account, export_my_account_data (*defective, see §9; not deployed remotely*), run_maintenance (service-role/pg_cron only), reserve_phone_otp, record_phone_otp_failure (service_role grants only, 20261115000001).

## 6. Triggers

- **Auth:** on_auth_user_created → handle_new_user; on_auth_user_verified → sync_verification; on_auth_user_deleted → anonymize_user; record_verified_auth_phone / release_deleted_auth_user_phones (20261021000001).
- **Data integrity:** touch_updated_at across tables; teams_set_slug; sync_match_conv; team_member_change; matches_status_live; typing_trigger; `lock_avatar_change`/logo lock (90-day, PT409).
- **Rate-limit guards (BEFORE INSERT):** messages 30/min + 1500/day; grounds 5/day (+ stamps created_by, verified=false); blocks 50/day; reports 10/day.

## 7. Indexes

~25 FK/lookup/partial indexes from 20260101000002 (geo indexes, open-challenge partials, unique captain/vice, lower(name) unique, report_one_open, spot_one_open). `20261101000002_performance_indexes.sql` adds pg_trgm (best-effort) + trigram GIN on teams/profiles/grounds names + `challenges_ground_name`; `messages_conv_created` desc; partial `notifications_unread`; invitation_codes by created_by + undelivered; plus calendar ×2, ground_bookings active-slot unique partial, bracket picks (20261110000003/20261114000001).

## 8. Storage

- Buckets: **`avatars`** and **`team-logos`** (private, 2 MB, jpeg/png/webp) in 20260101000008; **`post-images`** (3 MB) in 20261020000010. Path regex `^[0-9a-f-]{36}/...` enforced; logos captain-only; RESTRICTIVE `active_accounts_only` on `storage.objects`.
- Client (`src/lib/storage.ts`): expo-image-manipulator compression (avatars/logos 400px, posts 1080px, q 0.68, threshold 120 KB), path `${ownerId}/${Date.now()}-suffix.ext`, upsert, signed URLs ≤ 3600 s, cache cleared on sign-out. Leftover debug log on every upload (`storage.ts:119-123`).

## 9. Migration ledger — stale + two defective RPCs (verified)

- `migration-ledger.json` and `sync_schema_migrations.sql` both record **30 entries ending at 20261110000003**. Migrations `20261114000001` and `20261115000001` are **absent from both**.
- `20261110000003_missing_features_rpcs.sql` defines two RPCs that reference **columns that do not exist**:
  - `get_match_lineup` → `p.avatar_url` (line 165). Real column: `profiles.avatar_path` (20260101000002:26). Will fail at runtime when deployed.
  - `export_my_account_data` → `player_ratings.skill_rating / punctuality_rating / sportsmanship_rating` (lines 492, 499). Real columns: `skill / punctuality / sportsmanship` (20260101000002:334-337).
- Legacy `mark_message_read(INT,uuid)` with DDL-in-function (20261023000001) was replaced by the safe `mark_message_read(bigint,uuid)` in 20261025000002 — the client uses the safe one.

## 10. Hosted project vs local migrations — live probe (2026-11-15, read-only GETs with publishable key)

Method: `GET /rest/v1/<table>?select=*&limit=1` and `GET /rest/v1/rpc/<fn>?<read-only args>` with the publishable key from `.env` (matches the documented approach in `scripts/check-schema.mjs --live`, but GET-only to guarantee no writes).

| Probe | Result | Meaning |
|---|---|---|
| `message_typing`, `calendar_events`, `ground_bookings`, `phone_otp_codes`, `user_verified_phones`, `invitation_codes`, `team_invites`, `device_tokens` | HTTP 401 `42501 permission denied for anon` | **Table exists** (deployed) — anon correctly blocked |
| `tournament_bracket_picks` | HTTP 404 `PGRST205` | **Missing** — migration 20261114000001 NOT deployed |
| `verify_invitation_code(p_code='000000')` | HTTP 200 `[]` | Deployed + working |
| `list_leagues()` | HTTP 200 — returns real rows (`Himalayan Cricket Trophy`, sport_id 1) | Deployed; **hosted project contains real user data** (not seed data — "Himalayan" does not appear in `seed.sql`) |
| `am_i_platform_admin` | HTTP 401 `42501 permission denied for function` | **Function exists**, authenticated-only grant intact (20261101000001 deployed) |
| `get_booked_slots(p_venue_id, p_date)` | HTTP 404 `PGRST202` | **Missing** — 20261110000003 NOT deployed |
| `get_match_lineup(p_match_id)` | HTTP 404 `PGRST202` | **Missing** |
| `get_match_time_proposals(p_match_id)` | HTTP 404 `PGRST202` | **Missing** |
| `list_team_invites` (with and without params) | HTTP 404 `PGRST202` | **Missing** — 20261110000002 NOT deployed |
| `export_my_account_data` (no params) | HTTP 404 `PGRST202` | **Missing** |

**Conclusion:** hosted schema is deployed through **20261101000002** (platform-admin probe + performance indexes present); migrations **20261110000001/2/3, 20261114000001, 20261115000001 are not deployed** (20261110000001 unverifiable by probe — no safe read-only surface; its `private.notify` change is invisible externally). The git-tracked snapshot `remote-introspection.json` (36 tables, 92 functions) matches the earlier state and predates `message_typing`.

**Client impact on the hosted project today:** ground booking write fails (`book_ground` PGRST202), bracket picks fail (`get/save_bracket_picks` PGRST202 — AsyncStorage fallback in `bracketscreen.tsx` keeps local-only picks), invite-code listing fails (`list_team_invites` PGRST202), match-detail lineup tab and time-proposal modal fail (`get_match_lineup`/`get_match_time_proposals` PGRST202), account export works only via the Edge Function's direct-read fallback.

## 11. Realtime

- Publication `supabase_realtime`: messages, notifications, matches, match_results, challenge_requests (20260101000008); challenges, spot_posts, team_posts (20261020000009); match_live, team_member_invites (20261020000010); message_typing (20261025000002) — **11 tables**.
- Client channels (12, all with `removeChannel` cleanup — no leaks found): `home-highlights`* (orphaned hook), `live-map-challenges`, `unread_counters_global`, `notifications:${userId}`, `my-chat-list`, `typing:${conversationId}`, `home-live-scores`, `challenge-feed`, `open-spot-feed`, `live-score-screen`, `messages:${id}`, `my-matches`. Debounced refetches 600–900 ms.
- (\*) `use-home-highlights.ts` is orphaned — no importer.

## 12. Cron / maintenance

`supabase/maintenance_cron.sql:2` — the only scheduling artifact: `cron.schedule('nsl-maintenance', '*/15 * * * *', $$ select public.run_maintenance(); $$)`. `run_maintenance` (20260101000007) expires challenges, auto-confirms results after 48 h, closes stale matches 14 d, prunes notifications 90 d / invites 7 d / tokens 180 d. **pg_cron enablement and the schedule itself are manual out-of-band steps** — UNVERIFIED whether they are active on the hosted project.

## 13. Edge Functions (`supabase/functions/`)

| Function | Auth | External service | Client invocation |
|---|---|---|---|
| `send-whatsapp-otp` | none (verify_jwt=false) | Meta WhatsApp Cloud API via `_shared/whatsapp.ts` (E.164 normalize 977, SHA-256 OTP hash w/ `OTP_HASH_SECRET` pepper ≥32 chars enforced, `MOCK_WHATSAPP` dev path returns devOtp) | `src/lib/auth.ts:271` raw fetch |
| `verify-whatsapp-otp` | none | none | 5-attempt cap via `record_phone_otp_failure`; consumes code atomically; provisions account (`admin.auth.admin.createUser`, synthetic `{digits}@nsl.phone` email feeding `user_verified_phones` trigger); returns temp_password → `src/lib/auth.ts:307` |
| `send-invitation-code` | verify_jwt + `auth.getUser()` re-resolution | Meta WhatsApp | `src/lib/auth.ts:432`; in-memory 10/hour Map rate limit; ownership via `created_by` or legacy sender_phone; single generic invalid response (anti-probing) |
| `send-push-notification` | user JWT; service-key bearer explicitly rejected | Expo Push Service (batches of 100) | **Never invoked by the app** (`sendPushNotificationAsync` has 0 callers) |
| `export-account-data` | caller JWT via `auth.getUser()` | none | `appsettingsscreen.tsx:379`; calls `export_my_account_data` RPC → **RPC missing remotely → falls back to direct profiles/player_sports reads** |
| `delete-account` | caller JWT | none | `appsettingsscreen.tsx:433`; calls `delete_my_account` RPC then service-role `admin.deleteUser` |
| `welcome-email` | verify_jwt + caller JWT + email_confirmed_at required | Resend | **Never invoked anywhere in `src/`** |

## 14. Seed data (`supabase/seed.sql`)

Explicitly demo ("production starts empty"): conditional seeding when <10 profiles — 10 Nepali-named players, 6 teams, 8 challenges, 12 matches with results/ratings, spot posts, 1 live match. Creates no `auth.users` rows (profiles.id has no FK). The hosted project is NOT seeded with this (live league rows do not match seed names) but does contain real data.

## 15. Test infrastructure (`supabase/tests/`)

- `00_stubs.sql` — local stand-ins: anon/authenticated/service_role roles, minimal `auth.users` + `auth.uid()` from `request.jwt.claim.sub`, minimal storage schema, empty publication. Not deployed.
- `run_migrations.sh` — recreates `nsl_test` DB on local postgres (54329), applies stubs + all migrations in order.
- `test_security.py` — psycopg2 integration suite: anon denial across ~11 tables, private-schema isolation, unverified-account limits, direct DML blocked, profile tampering, team lifecycle. **Not executed during this audit** (needs local postgres; would not modify app state).
- `scripts/check-schema.mjs` — static contract (client ↔ migrations) + optional live probe (`--live` mode POSTs RPCs — not used here to keep the audit strictly read-only).

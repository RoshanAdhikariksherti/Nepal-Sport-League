# NSL Project Audit — 03 Module Inventory

14 functional modules. For each: screens, shared code, backend surface, and status.

## M1 — Authentication & session

- **Screens:** `auth/login`, `auth/signup`, `auth/enter-invitation-code`, `auth/verify-email`, `auth/verify-whatsapp`, `auth/send-invitation`, `auth/forgot-password`, `auth/callback`, `auth/reset-password` (shim), `setnewpasswordscreen`, `verifyaccountscreen`, `smsverifyscreen`, `verificationcodescreen`
- **Shared:** `src/lib/auth.ts` (all methods incl. WhatsApp OTP via raw fetch to Edge Functions `auth.ts:271-325`), `auth-session.tsx` (AuthSessionProvider, push registration on SIGNED_IN/TOKEN_REFRESHED/INITIAL_SESSION :35-41), `secureStorage.ts` (chunked SecureStore), `auth-errors.ts`, `auth-links.ts`, `auth-profile.ts` (placeholder-name repair :37-49), `sign-out.ts`, `use-post-auth-redirect.ts`
- **Backend:** `auth.users` triggers (`handle_new_user`, `sync_verification`, `anonymize_user`, `record_verified_auth_phone`), `user_verified_phones` (20261021000001), Edge Functions send/verify-whatsapp-otp, send-invitation-code, delete-account, export-account-data
- **Status:** COMPLETE (WhatsApp runtime delivery UNVERIFIED — needs server-side `WHATSAPP_*` + `OTP_HASH_SECRET` secrets)

## M2 — Onboarding & profile

- **Screens:** `splashscreen`, `onboardingscreen`, `sportsselectscreen`, `rolesselectscreen` (shim), `locationselectscreen`, `setupprofilescreen` (orphan), `userprofilescreen`, `edituserprofilescreen`, `playerprofilescreen`, `singleplayerprofilescreen`, `achievementsscreen`, `reviewsscreen`
- **Shared:** `hooks/onboarding-state.ts`, `lib/auth-profile.ts`, storage.ts (avatar upload), `ui/Avatar`
- **Backend:** `profiles`, `player_sports`, `player_stats` (generated avg cols), `profile_areas`, `sports`, `private.user_home`, RPCs `save_profile`, `get_player_profile`, `set_home_location`/`get_my_home`; avatar 90-day change lock trigger (20261027000004)
- **Status:** COMPLETE (badges are client-computed rules — documented)

## M3 — Teams

- **Screens:** `(tabs)/team` → `teammanagementscreen`, `createteamscreen`, `myteamsscreen`, `teamdirectoryscreen`, `teamprofiledetailscreen`, `manageteamdetailsscreen`, `teamplayerscreen`, `teamstatsscreen`, `teammatchesscreen`, `teamdetailedratingscreen`, `shareteamsheetscreen`
- **Shared:** `lib/team-category.ts`, `lib/team-roles.ts`, `lib/storage.ts` (team-logos bucket, 400px compression)
- **Backend:** `teams`, `team_members`, `team_stats`, triggers (slug, touch, member-change sync), RPCs `create_team`, `update_team`, `delete_team`, `transfer_captain`, `set_vice_captain`, `set_member_position`, `set_member_role`, `remove_member`, `leave_team`, `get_team_profile`, `get_team_squad`, `search_teams`, `public_team_card(_by_slug)`
- **Status:** COMPLETE

## M4 — Team joining, invites & recruitment

- **Screens:** `joinrequestsscreen`, `teaminvitescreen`, `playersneededscreen`, `asktoplayscreen`, `postopenspotsscreen`, `recruitmentscreen` (deprecated shim)
- **Backend:** `team_join_requests`, `team_invites` (SHA-256 code_hash), `team_member_invites` (user or phone_hash, 20261020000010), `spot_posts`, `spot_requests`; RPCs `request_to_join_team`, `decide_join_request`, `create_team_invite` (TTL 72h/10 uses), `list_team_invites`, `revoke_team_invite`, `accept_team_invite` (rate-limited), `invite_player`, `invite_by_phone`, `create_spot_post`, `search_spots`, `request_spot`, `decide_spot_request`
- **Status:** **BROKEN (live)** for the invite-codes listing panel — RPC `list_team_invites` (migration 20261110000002) is not deployed on the hosted project (live probe PGRST202). All other flows deployed. `require_verified_phone` gate (20261021000002) applies to invite creation.

## M5 — Challenges & open matches

- **Screens:** `findmatch`, `newchallengescreen`, `openchallengesscreen`, `challengedetailscreen`, `creatematchscreen`, `mapviewscreen`
- **Shared:** `realtime-service.ts` (`addChallenge` → RPC `create_challenge` with current signature; `useRealtimeChallenges`), `hooks/use-live-map-challenges.ts`, `components/live-map.{native,web}.tsx`, `lib/schemas.ts` (`challengeSchema`, `groundSchema`), `lib/nearby.ts`
- **Backend:** `challenges`, `challenge_requests`, RPCs `create_challenge`, `cancel_challenge`, `request_challenge`, `withdraw_challenge_request`, `decide_challenge_request` (creates match + conversation + lineups), `search_challenges` (SECURITY DEFINER w/ anon branch, 20261027000001)
- **Status:** COMPLETE

## M6 — Matches, lineups, scheduling

- **Screens:** `mymatcheslistscreen`, `fixturesscreen`, `resultsscreen`, `matchhistoryscreen`, `managematchscreen`, `matchdetailsscreen`, `lineupscreen`
- **Backend:** `matches`, `match_players`, `match_time_proposals`, `match_live`; RPCs `list_my_matches` (p_tab upcoming/played), `cancel_match`, `set_match_lineup`, `propose_match_time`, `respond_match_time`, `get_match_time_proposals`, `get_match_lineup`, `set_live_score`, `list_live_matches`, `leave_match`; triggers `matches_status_live`, `sync_match_conv`
- **Status:** PARTIALLY IMPLEMENTED — `list_my_matches`/`cancel_match`/`set_match_lineup`/time proposals RPCs deployed (in remote snapshot) **except `get_match_lineup` + `get_match_time_proposals`** (20261110000003, not deployed; and `get_match_lineup` is defective locally — references nonexistent `profiles.avatar_url`). So: lineup management via `lineupscreen` COMPLETE; the lineup *tab* and time-proposal modal inside `matchdetailscreen` fail on the hosted project.

## M7 — Results & ratings

- **Screens:** `matchresultsubmitscreen`, `matchratingscreen`, `rateindividualplayerscreen`, `teamdetailedratingscreen`
- **Backend:** `match_results`, `player_ratings`, `team_ratings` (+ `private.rate_events`); RPCs `submit_result` (server-computed winner), `respond_result` (48h auto-confirm via `run_maintenance`), `rate_team`, `rate_player`, `list_rating_tasks`; RPC rate-limit guard triggers
- **Status:** COMPLETE (note: `export_my_account_data` RPC, which *reads* ratings, is defective locally — wrong column names — but that belongs to M12)

## M8 — Tournaments & leagues

- **Screens:** `findtournscreen`, `leaguescreen`, `createtournamentscreen`, `tournamentdetailsscreen`, `tournamentdashboardscreen`, `leaguestandingsscreen`, `leaguetablescreen` (shim), `leaderboardviewscreen` (shim), `bracketscreen`
- **Backend:** `leagues`, `league_teams`, `tournament_bracket_picks`; RPCs `admin_create_league`, `admin_set_league_status`, `list_leagues`, `join_league`, `leave_league`, `league_standings`, `generate_league_fixtures` (round-robin, Asia/Kathmandu), `get_bracket_picks`/`save_bracket_picks`; leaderboards `player_leaderboard`, `team_leaderboard`
- **Status:** PARTIALLY IMPLEMENTED — (1) `admin_create_league` is the only creation path but the UI is exposed to all users (guaranteed "forbidden" for non-admins, `createtournamentscreen.tsx:149-151`); (2) bracket is a client-computed prediction UI — picks persist, but no server-side advancement; (3) `bracketscreen` **BROKEN (live)** — picks RPCs + table not deployed; (4) the two leaderboard RPCs have no consuming screen (only orphaned `use-home-highlights`).

## M9 — Grounds & booking

- **Screens:** `findvenuescreen`, `groundlocationsscreen` (orphan), `groundavailabilitiescreen`, `bookgroundscreen`, `managegroundsscreen` (admin)
- **Shared:** `realtime-service.ts` `addGround` (direct `grounds` insert guarded by `private.before_ground_insert` trigger + rate-limit), `lib/query-cache.ts`
- **Backend:** `grounds`, `ground_bookings` (unique venue/date/slot); RPCs `search_grounds`, `get_booked_slots`, `book_ground` (rate-limited 30/day), `cancel_booking`, `admin_verify_ground`
- **Status:** **BROKEN (live)** — `get_booked_slots`/`book_ground`/`cancel_booking` are in 20261110000003, not deployed. Slot *read* falls back to direct `ground_bookings` select (`bookgroundscreen.tsx:138-154`) but **booking write always fails** on the hosted project (PGRST202). Deployed-remotely table `ground_bookings` exists (live probe 42501 = exists, anon blocked).

## M10 — Chat & messaging

- **Screens:** `(tabs)/chats` → `chatslistscreen`, `matchchatscreen`, `teamchatscreen` (resolver)
- **Shared:** `lib/sanitization.ts` (`sanitizeText`), `lib/schemas.ts` (`messageSchema`), `use-unread-counts.ts` (tab badge), `use-paginated-list.ts`
- **Backend:** `conversations`, `conversation_members`, `messages` (+`read_by`, `edited_at`, `attachments`), `message_typing`, `direct_conversation_pairs`, `blocks`; RPCs `start_direct_chat` (advisory lock), `delete_message`, `mark_conversation_read`, `mark_message_read`, `set_conversation_muted`, `get_unread_count` (defined, unused by client); rate-limit trigger `messages_before_insert` (30/min, 1500/day); realtime publication includes messages + message_typing
- **Status:** COMPLETE — all 3 channels cleaned up; `lib/messaging.ts` service exists but is **orphaned dead code** (screens call supabase directly)

## M11 — Notifications & push

- **Screens:** `appnotificationscreen`
- **Shared:** `lib/push-notifications.ts` (register/unregister device tokens → RPCs; `sendPushNotificationAsync` → Edge Function), `auth-session.tsx` (auto-registration), `use-unread-counts.ts`
- **Backend:** `notifications`, `device_tokens`, `user_settings` (notification prefs honoured by `private.notify` since 20261110000001); RPCs `register_device_token`, `delete_my_device_tokens`, `mark_all_notifications_read`; Edge Function `send-push-notification` (Expo Push API, preference filtering, batches of 100)
- **Status:** PARTIALLY IMPLEMENTED — inbox, preferences, and registration are COMPLETE; **outbound push dispatch is never triggered** (zero callers of `sendPushNotificationAsync`; no server path calls the Edge Function). In-app delivery relies solely on Realtime.

## M12 — Settings, privacy & GDPR

- **Screens:** `appsettingsscreen`, `settingsdashboardscreen` (shim), `blockedusersscreen`, `reportcontentscreen`
- **Shared:** `components/ThemeSelector.tsx` (only consumer: this screen), `lib/i18n.tsx` (language via `set_user_settings` RPC)
- **Backend:** `user_settings`, `user_verified_phones`, `blocks`, `reports`; RPCs `set_user_settings`, `block_user`, `unblock_user`, `list_my_blocks`, `report_content`, `export_my_account_data`, `delete_my_account`; Edge Functions `export-account-data` (fallback direct reads), `delete-account` (RPC + `admin.deleteUser`); rate-limit trigger on reports (10/day)
- **Status:** COMPLETE (export RPC defective locally *and* missing remotely — Edge Function fallback covers it; language switching is per-screen only — see M13)

## M13 — Localization & theming

- **Files:** `lib/i18n.tsx` + `lib/i18n/` (8 dictionaries), `src/theme/` (4 files), `components/ThemeSelector.tsx`
- **Status:** PARTIALLY IMPLEMENTED — theming works (6 themes, applied pre-paint). Localization is dead weight: provider mounted at `_layout.tsx:330` but **0 of 106 screens** call `useLanguage()/t()`; 7 of 8 dictionaries are empty; Nepali only surfaces via `lib/errors.ts` SERVER_MESSAGES and appsettingsscreen's private `tx()` helper.

## M14 — Platform admin & moderation

- **Screens:** `admindashboardscreen`, `manageplayerscreen`, `manageteamscreen`, `managechallengesscreen`, `managetournamentsscreen`, `managegroundsscreen`, `adminreportsscreen`
- **Shared:** `hooks/use-platform-admin.ts` (RPC `am_i_platform_admin`, tri-state + module cache)
- **Backend:** `private.platform_admins` (service-role managed), RPCs `admin_set_user_status`, `admin_list_reports`, `admin_resolve_report`, `admin_hide_rating`, `admin_delete_post`, `admin_verify_ground`, `admin_set_league_status`, `admin_create_league`; `am_i_platform_admin` granted to authenticated only (20261101000001)
- **Status:** COMPLETE (probe RPC deployed remotely — verified live: 42501 for anon = exists, authenticated-only grant intact)

## Cross-cutting infrastructure

| Concern | Implementation |
|---|---|
| Navigation | Route table + `navigate/replace/goBack` in `hooks/use-app-navigation.ts` (108 entries); history in `lib/navigation-history.ts` |
| Caching | `lib/query-cache.ts` (45s TTL, SWR, dedupe) + `(tabs)/home.tsx` homeCache (60s) + `lib/session-caches.ts` (cleared on sign-out) |
| Errors | `components/GlobalErrorBoundary.tsx` (root) + `lib/errors.ts` friendlyError + `lib/reporting.ts` (window.onerror/unhandledrejection + optional Sentry envelope) |
| Offline | `components/offline-gate.tsx` (expo-network; bypass paths for auth callbacks) |
| Validation | `lib/schemas.ts` (zod) client-side; DB-side `private.is_clean_text/is_clean_opt` checks + `private.fail` stable PTxxx errcodes |
| Rate limiting | Client `hooks/use-rate-limit.ts` (cooldowns) + server `private.rate_limit` (advisory-lock sliding window) + BEFORE INSERT triggers |
| Retries | `lib/supabase.ts` fetch monkey-patch: 3× backoff for idempotent reads, 22s/60s timeouts, in-flight dedupe, CSRF headers on mutations |
| Security headers | `lib/csrf.ts` tokens attached to state-changing fetches (supabase.ts:91) |

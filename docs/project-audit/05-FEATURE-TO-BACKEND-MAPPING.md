# NSL Project Audit — 05 Feature-to-Backend Mapping

Each trace: Screen → Component/Hook → Service/Lib → Supabase operation → Backend object → UI update. Evidence is `file:line`. "Remote" column reflects the hosted project as probed on 2026-11-15 (see 04 §10).

Legend: ✅ chain verified end-to-end · ⚠ partial · ❌ broken at marked hop.

---

## F1. Email/password sign-in
`auth/login.tsx` → `useAuth().signInWithEmail` (`src/lib/auth.ts`, `signInWithPassword`) → supabase.auth → `auth.users` → session via `auth-session.tsx:13` → root redirect `_layout.tsx:128-152` + `use-post-auth-redirect.ts` retry ladder → `/(tabs)/home`.
**Status ✅ COMPLETE** (hosted auth is Supabase-managed; no schema dependency).

## F2. Google sign-in
`auth/login.tsx` → `signInWithGoogle` — web redirect or native PKCE `openAuthSessionAsync` + `exchangeCodeForSession` (`src/lib/auth.ts`) → `auth/callback.tsx:68` → profile-name repair only overwrites `/^Player \d{4}$/` placeholder (`lib/auth-profile.ts:37-49`).
**Status ✅ COMPLETE** (runtime OAuth consent config UNVERIFIED — external to repo).

## F3. WhatsApp OTP auth
`auth/verify-whatsapp.tsx` → `sendWhatsAppOTP` (`src/lib/auth.ts:271` POST `functions/v1/send-whatsapp-otp`, Bearer publishable key) → Edge Function → RPC `reserve_phone_otp` (service-role-only) + Meta WhatsApp Cloud API (`_shared/whatsapp.ts`) → `verify-whatsapp-otp` (5-attempt cap via `record_phone_otp_failure`, atomically consumes code) → `admin.auth.admin.createUser` (synthetic email `{digits}@nsl.phone`) → `user_verified_phones` trigger → client `signInWithPassword` with returned temp credentials (`auth.ts:307-325`) → session → redirect.
⚠ **PARTIALLY IMPLEMENTED / UNVERIFIED delivery** — `MOCK_WHATSAPP=true` dev path returns OTP in the response (`auth.ts:289`); production depends on `WHATSAPP_ACCESS_TOKEN`/`PHONE_NUMBER_ID`/`OTP_HASH_SECRET` set server-side (UNVERIFIED). Also `reserve_phone_otp`/`record_phone_otp_failure` were replaced by migration 20261115000001 (atomic limits) which is **not deployed remotely** — remote still runs the previous versions, which work but lack the atomic hardening. Screen lacks `usePostAuthRedirect` (relies on root redirect).

## F4. Invitation-code signup & SMS invites
`auth/enter-invitation-code.tsx` → RPC `verify_invitation_code` → ✅ (live-probed HTTP 200) → `auth/signup.tsx` → `signUpWithEmail(user_metadata.invitation_code)` → `handle_new_user` trigger consumes code. Friend invite: `auth/send-invitation.tsx` → 6-digit code via `expo-crypto` → insert `invitation_codes` (with retry-without-column fallback, `auth.ts:412-423`) → Edge Function `send-invitation-code` (verify_jwt, ownership via `created_by`, WhatsApp delivery).
**Status ✅ COMPLETE** (SMS delivery UNVERIFIED — depends on Meta secrets).

## F5. Email verification & password recovery
`auth/verify-email.tsx` → `verifyEmailOTP`/`resendSignupEmail` → `auth/callback.tsx:240` (`verifyOtp`) → `_layout` redirect. Recovery: `auth/forgot-password.tsx` → `resetPasswordForEmail(authCallbackUrl('recovery'))` → deep link → `DeepLinkHandler` (`_layout.tsx:54-99`) → `auth/callback.tsx` PASSWORD_RECOVERY → `setnewpasswordscreen.tsx` (hash-token `setSession` :57, `passwordSchema`, `updateUser` password :107).
**Status ✅ COMPLETE.**

## F6. Onboarding & profile setup
`splashscreen.tsx` (routes by `onboarding-state.ts` AsyncStorage flag) → `onboardingscreen.tsx` → `sportsselectscreen.tsx` (RPC `list_sports` :59 → `save_profile` :88 → `player_sports`) → `locationselectscreen.tsx` (profiles update :165; static `GEO` tree) → home.
**Status ✅ COMPLETE** (static slides/geo by design). `setupprofilescreen.tsx` is an orphan skeleton — NOT IMPLEMENTED, harmless.

## F7. Profile, achievements, reviews
`userprofilescreen.tsx` (profiles, player_stats, player_sports, profile_areas, team_members :113-117) → edit via `edituserprofilescreen.tsx` (`save_profile` :360, avatar upload → `avatars` bucket signed URLs) / `playerprofilescreen.tsx` (`save_profile` :352,:389, 90-day avatar lock trigger PT409) → public view `singleplayerprofilescreen.tsx` (RPC `get_player_profile` :44; message → `start_direct_chat` :63) → `achievementsscreen` (client-computed badge rules from RPC payload :102-111) + `reviewsscreen` (:54,:56).
**Status ✅ COMPLETE.**

## F8. Team creation & management
`(tabs)/team` → `teammanagementscreen.tsx` (team_members :39, RPC `search_teams` :40) → `createteamscreen.tsx:105-112` → RPC `create_team` (rate-limited via `use-rate-limit` 'create_team') → `teams` + `team_members` captain row. Management: `manageteamdetailsscreen.tsx` → RPCs `get_team_profile`/`get_team_squad` :50, `update_team` :62 (90-day logo lock), `set_member_role` :101, `leave_team` :112, `delete_team` :115. Stats `teamstatsscreen.tsx:85`; team matches `teammatchesscreen.tsx:32-33`; sharing `shareteamsheetscreen.tsx:100` (deep link `/teamprofiledetailscreen?id=`).
**Status ✅ COMPLETE.**

## F9. Join requests, invite codes, phone invites
`teamprofiledetailscreen.tsx:65` → RPC `request_to_join_team` → captain `joinrequestsscreen.tsx:38` (RPCs `list_join_requests`/`list_spot_requests`) → `decide_join_request`/`decide_spot_request` :49. Invite codes: `teaminvitescreen.tsx` (requires `phone_confirmed_at` :73) → RPC `create_team_invite` (TTL/uses) ✅ deployed → **RPC `list_team_invites` :106,:130 → ❌ PGRST202 on hosted project** (migration 20261110000002 not deployed) → `accept_team_invite` :166 ✅ → `teaminvitescreen` phone path → `invite_by_phone` :188 ✅.
**Status ❌ BROKEN (hosted) for the invite-codes list panel only; the rest of the chain is complete.**

## F10. Open spots / ask-to-play
`teamprofiledetailscreen` tools → `postopenspotsscreen.tsx:66` (`list_my_matches`) + `addOpenSpot` (`realtime-service.ts` → RPC `create_spot_post`) → board `playersneededscreen.tsx` (`useRealtimeOpenSpots`: RPC `search_spots` + channel `open-spot-feed`) → `asktoplayscreen.tsx:85,:116` (`search_spots`, `request_spot`) → owner `joinrequestsscreen` decide.
**Status ✅ COMPLETE.**

## F11. Challenges & live map
Create: `newchallengescreen.tsx` (zod `challengeSchema`/`groundSchema`) → `realtime-service.addChallenge` → RPC `create_challenge` (current signature; custom venue coords from `get_my_home`). Browse: `findmatch.tsx:112` → `useRealtimeChallenges` (RPC `search_challenges` + channel `challenge-feed`, 900 ms debounce) → detail `challengedetailscreen.tsx:77` (`request_challenge`) → owner `decide_challenge_request` :86 (creates `matches` row + conversation + lineups) → navigate MatchChat. Map: `mapviewscreen.tsx:6` → `use-live-map-challenges` (select + 45 s poll + channel) → `live-map.native.tsx` markers.
**Status ✅ COMPLETE** (web map is positioned markers, not tiles — documented platform split).

## F12. Match lifecycle (lineup, time proposals, cancel)
List: `mymatcheslistscreen.tsx:36` (RPC `list_my_matches`) + channel `my-matches` :72 + `cancel_match` :84. Hub: `matchdetailsscreen.tsx` — scoreboard/actions from `list_my_matches`/`matches` ✅; **lineup tab → RPC `get_match_lineup` :108 ❌ (not deployed remotely; also references nonexistent `profiles.avatar_url` locally)**; **time proposals → `get_match_time_proposals` :109 ❌ (not deployed remotely)**; proposing/responding ✅ (`propose_match_time` :215, `respond_match_time` :188 — deployed per remote snapshot). Lineup setting: `lineupscreen.tsx` → `get_team_squad` :91 ✅ + `set_match_lineup` :136 ✅.
**Status ⚠ PARTIALLY IMPLEMENTED** — core lifecycle works on hosted; lineup *display* and time-proposal *list* fail on hosted; both display RPCs must be fixed/deployed.

## F13. Results & ratings
`matchresultsubmitscreen.tsx:69` → RPC `submit_result {p_a_primary,...}` (server-computed winner; current signature) → counterparty `respond_result` :84 → `match_results` + auto-confirm via `run_maintenance` (48 h) → `matchratingscreen.tsx:51` → RPC `rate_team` → `rateindividualplayerscreen.tsx:41,:85` (`list_rating_tasks`, `rate_player` with teamwork) → `teamdetailedratingscreen` (`team_ratings`/`team_stats` reads).
**Status ✅ COMPLETE.**

## F14. Live scores
`managematchscreen.tsx:135` → `setLiveScoreRpc` (`lib/rpc.ts:431`) → RPC `set_live_score` → `match_live` (in publication) → `(tabs)/home` `useLiveScore` channel `home-live-scores` + `livescorescreen.tsx` channel `live-score-screen` (realtime, cleaned up).
**Status ✅ COMPLETE.**

## F15. Tournaments & leagues
Discover: `findtournscreen.tsx:52` → RPC `list_leagues` (cached 60 s SWR) ✅ live-probed with real rows. Join: `tournamentdetailsscreen.tsx:178` → RPC `join_league` (captain-only). Fixtures: admin → RPC `generate_league_fixtures` :79 (round-robin, Asia/Kathmandu) → standings `leaguestandingsscreen.tsx:83` (`league_standings`). Create: `createtournamentscreen.tsx:135` → RPC `admin_create_league` — ⚠ only creation path is admin-only while UI is exposed to all (guaranteed "forbidden" :149-151); format/cap chips cosmetic (folded into description :23-24).
**Status ⚠ PARTIALLY IMPLEMENTED** (works for admins; misleading UX for everyone else).

## F16. Bracket picks
`bracketscreen.tsx` — client-computed single-elimination from `league_teams` + `teams` :76 → picks RPCs `get_bracket_picks` :104 / `save_bracket_picks` :124,:170 → `tournament_bracket_picks` (20261114000001) → ❌ **table + RPCs not deployed remotely** (PGRST202/205) → AsyncStorage fallback `nsl:bracket:{id}` keeps local-only picks (no cross-device sync).
**Status ❌ BROKEN (hosted).** Also by design: prediction UI — no server-side advancement engine.

## F17. Grounds & booking
Search: `findvenuescreen.tsx:51` (grounds select) / `searchfiltersmodalscreen.tsx:156` (`search_grounds`). Availability: `groundavailabilitiescreen.tsx:38` → RPC `get_booked_slots` ❌ (not deployed remotely). Booking: `bookgroundscreen.tsx` → `grounds` :100 → `get_booked_slots` :113,:138 (**fallback to direct `ground_bookings` select :138-154 works on hosted**) → RPC `book_ground` :180 ❌ **PGRST202 on hosted → booking always fails** → rate-limit `use-rate-limit('book_ground', 60 s)` → calendar deep link :202. Admin verify: `managegroundsscreen.tsx:166` → `admin_verify_ground` ✅.
**Status ❌ BROKEN (hosted) for the booking write; discovery/verification complete.**

## F18. Chat (direct, team, match)
List: `chatslistscreen.tsx:15` (`usePaginatedList` over RPC `list_my_chats` p_q/limit/offset) + channel `my-chat-list` :72 → People tab (profiles + `start_direct_chat` :130) / Teams tab (`search_teams` :109 + conversations kind='team' :146). Room: `matchchatscreen.tsx` — conversation resolution (param or `conversations.match_id`), membership check (`conversation_members`), last-50 messages + older paging (`id < oldest`), send = `messages` insert :143 (zod `messageSchema`, `sanitizeText`), delete own → RPC `delete_message` :153, read → `mark_conversation_read` :137, typing via `message_typing` + `typing:${id}` channel, realtime `messages:${id}` :91 filtered by conversation_id, `removeChannel` :98. Badge: `use-unread-counts.ts` (notifications count + `list_my_chats` sum + global channel, 600 ms debounce) → `(tabs)/_layout.tsx:50`.
**Status ✅ COMPLETE.** (`lib/messaging.ts` is an orphaned parallel implementation — dead code.)

## F19. Notifications
Inbox: `appnotificationscreen.tsx` — `usePaginatedList` over `notifications` (exact count, order id desc), realtime channel `notifications:${userId}` :68 → 700 ms refresh, `mark_all_notifications_read` :82 ✅, per-item read update :96, deep-links by `payload.kind` :104-109. Registration: `auth-session.tsx:35-41` → `push-notifications.ts` → RPC `register_device_token` ✅ / `delete_my_device_tokens` ✅ (sign-out). Server-side: `private.notify` honours `user_settings` prefs (20261110000001 — not deployed remotely, so remote still sends for all prefs).
**Status ⚠ PARTIALLY IMPLEMENTED** — **push delivery never dispatched**: `sendPushNotificationAsync` (`push-notifications.ts:122`) has **0 callers**; the `send-push-notification` Edge Function is unreachable from app code. Users only get realtime in-app notifications while the app is open.

## F20. Blocks & reports
`blockedusersscreen.tsx:63,:93` → RPCs `list_my_blocks`/`unblock_user` (blocks enforced in `private.is_blocked_between` across chat/profile/spot surfaces). `reportcontentscreen.tsx:74` → RPC `report_content` (10/day trigger) → admin queue.
**Status ✅ COMPLETE.**

## F21. Settings, privacy, GDPR
`appsettingsscreen.tsx` — language → RPC `set_user_settings`; privacy toggles → `user_settings` updates :244-251; email change `auth.updateUser` :287-330 + reauth :335; phone change → `smsverifyscreen`/`verificationcodescreen` (`updateUser phone` → `verifyOtp phone_change`); password change w/ reauth; export → Edge Function `export-account-data` :379 → RPC `export_my_account_data` ❌ (missing remotely + defective locally) → **fallback direct reads succeed**; delete → Edge Function `delete-account` :433 → RPC `delete_my_account` (anonymize) + `admin.deleteUser`. Notification prefs, theme (`ThemeSelector`), data export, blocked users.
**Status ✅ COMPLETE** (export degraded remotely; language setting only affects settings screen + error messages).

## F22. Admin console
`admindashboardscreen.tsx` — `usePlatformAdmin` (RPC `am_i_platform_admin` ✅ live-verified present w/ authenticated-only grant) → counts :61-65 → 9-tile grid :13-23 → `manageplayerscreen` (`admin_set_user_status`), `manageteamscreen` (`delete_team`), `managechallengesscreen` (direct delete :31), `managetournamentsscreen` (`generate_league_fixtures`, `admin_set_league_status`), `managegroundsscreen` (`admin_verify_ground`), `adminreportsscreen` (`admin_list_reports`/`admin_resolve_report`/`admin_hide_rating`/`admin_delete_post`/`admin_set_user_status`).
**Status ✅ COMPLETE** (all admin RPCs are in the deployed 92-function set except none — verified against `remote-introspection.json`).

## F23. Calendar
`calendarscreen.tsx:105` → RPC `list_my_matches` + custom events: insert :223 / delete :200 on `calendar_events` (RLS read/write policies; deployed — live probe 42501).
**Status ✅ COMPLETE.**

## F24. Global search
`searchfiltersmodalscreen.tsx:138-157` — profiles / teams (`search_teams`) / challenges / grounds (`search_grounds`) selects → navigates to SinglePlayerProfile, ChallengeDetail, BookGround.
**Status ✅ COMPLETE.**

## F25. Localization & theming
Theming: `theme-context.tsx` (6 themes + system, applied pre-paint :95-97) → all UI primitives — ✅ works. Localization: `LanguageProvider` mounted (`_layout.tsx:330`), 108-key dictionary, `set_user_settings` RPC persists language — **0 of 106 screens consume it**; 7 dictionaries empty; Nepali only via `lib/errors.ts` and appsettingsscreen's private `tx()`.
**Status ❌ NOT IMPLEMENTED for app-wide localization** (infrastructure only).

---

## Missing/broken connection summary

| Hop broken | Feature(s) | Cause |
|---|---|---|
| Screen → RPC | F9 invite listing, F12 lineup display + time proposals, F16 bracket picks, F17 booking write, F21 export RPC | Hosted schema behind migrations 20261110000001→20261115000001 (04 §10) |
| RPC → DB | F12 `get_match_lineup`, F21 `export_my_account_data` | Defective SQL referencing nonexistent columns (04 §9) |
| Service → Edge Function | F19 push delivery | Zero callers of `sendPushNotificationAsync`; no server-side dispatcher |
| Server → external | F3 WhatsApp delivery, `welcome-email` | Secrets not verifiable from repo; function never invoked |
| Server → cron | Maintenance jobs | `maintenance_cron.sql` is manual; pg_cron state on hosted project UNVERIFIED |

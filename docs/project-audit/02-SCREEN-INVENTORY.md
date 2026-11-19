# NSL Project Audit — 02 Screen Inventory

All routes live in `src/app/` (106 `.tsx` files). Every route string referenced anywhere in the app resolves to an existing file (verified against the 108-entry route table in `src/hooks/use-app-navigation.ts:4-108` plus direct `router.push/replace/Link` usages). **No broken navigation targets were found.**

Status legend: COMPLETE / PARTIALLY IMPLEMENTED / UI ONLY / BROKEN / NOT IMPLEMENTED / UNVERIFIED. "BROKEN (live)" = fails against the hosted Supabase project as of 2026-11-15 (missing RPCs — see 04 §10); the code is correct against local migrations.

## 1. Framework routes

| File | Route | Purpose | Status |
|---|---|---|---|
| `_layout.tsx` | — | Root Stack. Provider chain: GlobalErrorBoundary → SafeAreaProvider → ThemeProvider → NavigationThemeProvider → ThemedBackground → AuthSessionProvider → LanguageProvider → ToastProvider → OfflineGate → DeepLinkHandler + RootNavigator (:322-344). Sign-in redirect (:128-152), sign-out redirect w/ retry (:159-186), Supabase deep-link interception (:54-99). Unauthenticated group registers 8 auth routes (:197-206); authenticated group ~70 routes (:207-290) | COMPLETE |
| `index.tsx` | `/` | Redirect → `/splashscreen` | COMPLETE |
| `+not-found.tsx` | `*` | 404 with link home | COMPLETE |
| `(tabs)/_layout.tsx` | `/(tabs)` | 5 tabs: Home, Discover, Teams, Messages (unread badge via `useUnreadCounts`, badge at :50), Profile; Ionicons map :7-13 | COMPLETE |
| `(tabs)/profile.tsx` | `/(tabs)/profile` | 1-line re-export of `userprofilescreen` | COMPLETE (alias) |
| `(tabs)/team.tsx` | `/(tabs)/team` | 1-line re-export of `teammanagementscreen` | COMPLETE (alias) |
| `(tabs)/chats.tsx` | `/(tabs)/chats` | 1-line re-export of `chatslistscreen` | COMPLETE (alias) |

## 2. Auth (9)

| File | Route | Purpose | Backend | Status |
|---|---|---|---|---|
| `auth/login.tsx` | `/auth/login` | Email/password + Google sign-in; post-auth redirect retry | via `useAuth.signInWithEmail/signInWithGoogle` → supabase.auth | COMPLETE |
| `auth/signup.tsx` | `/auth/signup` | Name/email/password signup, optional invitation code, zod `passwordSchema` | via `useAuth.signUpWithEmail` (user_metadata.invitation_code) | COMPLETE |
| `auth/enter-invitation-code.tsx` | `/auth/enter-invitation-code` | Standalone code entry; verifies via RPC `verify_invitation_code`, passes code to signup; "continue anyway" skip present | RPC | COMPLETE |
| `auth/forgot-password.tsx` | `/auth/forgot-password` | Reset email via `resetPasswordForEmail(authCallbackUrl('recovery'))` | supabase.auth | COMPLETE |
| `auth/reset-password.tsx` | `/auth/reset-password` | Deprecated redirect shim → `/setnewpasswordscreen` (offline-gate whitelist :14) | none | COMPLETE (shim) |
| `auth/verify-email.tsx` | `/auth/verify-email` | Signup email OTP verify + resend cooldown | supabase.auth | COMPLETE |
| `auth/verify-whatsapp.tsx` | `/auth/verify-whatsapp` | WhatsApp OTP verify → `signInWithPassword` with temp credentials | Edge Functions `send/verify-whatsapp-otp` via `src/lib/auth.ts:271-325` | PARTIALLY IMPLEMENTED — displays `devOtp` when server runs `MOCK_WHATSAPP=true` (`src/lib/auth.ts:289`); no `usePostAuthRedirect` (relies on root redirect) |
| `auth/send-invitation.tsx` | `/auth/send-invitation` | Invite friend by name+phone; 6-digit code inserted into `invitation_codes` then Edge Function `send-invitation-code` | insert + Edge Function (`src/lib/auth.ts:412-432`) | COMPLETE (delivery UNVERIFIED — depends on Meta WhatsApp secrets server-side) |
| `auth/callback.tsx` | `/auth/callback` | Deep-link handler: `exchangeCodeForSession` (:68), recovery/signup/invite/email-change OTP (`verifyOtp` :240, `setSession` :257), session repair | supabase.auth | COMPLETE |

## 3. Onboarding & profile (11)

| File | Route | Purpose | Backend | Status |
|---|---|---|---|---|
| `splashscreen.tsx` | `/splashscreen` | Branded splash (floodlights animation); routes by onboarding/session after 900ms (:176-180) | config + session check | COMPLETE |
| `onboardingscreen.tsx` | `/onboardingscreen` | 3 static slides (`SLIDES` :19-38); marks done via AsyncStorage | none (static by design) | COMPLETE |
| `sportsselectscreen.tsx` | `/sportsselectscreen` | Post-signup sport picker | RPC `list_sports` (:59), `save_profile` (:88), `player_sports` | COMPLETE |
| `rolesselectscreen.tsx` | `/rolesselectscreen` | Deprecated shim → `/locationselectscreen` (documented: wrote nonexistent `profiles.role`) | none | COMPLETE (shim) |
| `locationselectscreen.tsx` | `/locationselectscreen` | Province/district/municipality picker (static `GEO` :14-18) | profiles update (:165) | COMPLETE (static geo data by design) |
| `setupprofilescreen.tsx` | `/setupprofilescreen` | Skeleton router: PlayerProfile vs EditUserProfile | auth + player_sports (:14-23) | **NOT IMPLEMENTED** — orphan; nothing navigates here (only referenced in tests) |
| `userprofilescreen.tsx` | `/userprofilescreen` | Own-profile hub: avatar, stats, rating, team card, 14-item More menu (:383-417) with dynamic `navigate(item.key)` (:406) | profiles, player_stats, player_sports, profile_areas, team_members (:113-117) | COMPLETE — two menu quirks: "Bracket" (:389) warns "Select a league first" then navigates without id; "Verification status" (:395) shows "Verification is being updated" yet still navigates |
| `edituserprofilescreen.tsx` | `/edituserprofilescreen` | Edit name/bio/area/avatar (image picker → upload) | `save_profile` (:360), profile_areas delete (:372) | COMPLETE |
| `playerprofilescreen.tsx` | `/playerprofilescreen` | Own player-sports editor (≤5 sports, skill/position, deactivate) | `save_profile` (:352,:389) | COMPLETE |
| `singleplayerprofilescreen.tsx` | `/singleplayerprofilescreen` | Other player's public profile; "message" → `start_direct_chat` (:63) | RPC `get_player_profile` (:44) | COMPLETE |
| `achievementsscreen.tsx` | `/achievementsscreen` | Badge grid; unlock rules computed client-side from RPC payload (:102-111) | RPC `get_player_profile` (:72,:77) | COMPLETE (badge catalog is client-defined) |
| `reviewsscreen.tsx` | `/reviewsscreen` | Reviews received, filters all/top/low | RPC `get_player_profile` (:54,:56) | COMPLETE |

## 4. Chats (3)

| File | Route | Purpose | Backend | Status |
|---|---|---|---|---|
| `chatslistscreen.tsx` | `/(tabs)/chats` | Inbox: direct chats + People/Teams discovery tabs; realtime `my-chat-list` channel (:72) | RPC `list_my_chats` (:38), `search_teams` (:109), `start_direct_chat` (:130), conversations (:146) | COMPLETE |
| `teamchatscreen.tsx` | `/teamchatscreen` | Resolver: finds team conversation id → redirects to `/matchchatscreen` (:74) | conversations/teams (:57-58) | COMPLETE (wrapper) |
| `matchchatscreen.tsx` | `/matchchatscreen` | Conversation room: realtime `messages:${id}` (:91), last-50 + older paging, send (zod), delete own | messages insert (:143), RPC `mark_conversation_read`/`delete_message` (:137,:153) | COMPLETE — `removeChannel` cleanup (:98) |

## 5. Matches & challenges (17)

| File | Route | Purpose | Backend | Status |
|---|---|---|---|---|
| `findmatch.tsx` | `/findmatch` | Challenge browser w/ filter chips, realtime list, map toggle | via `useRealtimeChallenges` (RPC `search_challenges` + channel `challenge-feed`) | COMPLETE (static filter constants :13-14) |
| `newchallengescreen.tsx` | `/newchallengescreen` | Create open challenge; ground picker + manual ground add | RPC `search_grounds` (:157), `create_challenge` via `realtime-service.addChallenge` | COMPLETE |
| `openchallengesscreen.tsx` | `/openchallengesscreen` | Open challenges list | RPC `search_challenges` (:81) | COMPLETE |
| `challengedetailscreen.tsx` | `/challengedetailscreen` | Detail + request-to-play; owner accept/decline | RPC `request_challenge` (:77), `decide_challenge_request` (:86), challenge_requests (:56-62) | COMPLETE |
| `creatematchscreen.tsx` | `/creatematchscreen` | Create match/challenge (opponent, venue, time, size, fee) | RPC `search_grounds` (:150), `get_my_home` (:233), `create_challenge` (:239) with current signature | COMPLETE |
| `matchdetailsscreen.tsx` | `/matchdetailsscreen` | Match hub: scoreboard, lineup tabs, time-proposal modal, role-based actions | RPC `list_my_matches` (:103), `get_match_lineup`/`get_match_time_proposals` (:108-109), `respond_match_time` (:188), `propose_match_time` (:215) | **BROKEN (live)** — `get_match_lineup` + `get_match_time_proposals` missing from hosted schema (PGRST202); locally the `get_match_lineup` RPC itself is defective (references `profiles.avatar_url`, nonexistent) |
| `mymatcheslistscreen.tsx` | `/mymatcheslistscreen` | My matches tabs + realtime refresh + cancel | RPC `list_my_matches` (:36), channel `my-matches` (:72), `cancel_match` (:84) | COMPLETE |
| `fixturesscreen.tsx` | `/fixturesscreen` | Day-grouped upcoming fixtures | RPC `list_my_matches` (:57) | COMPLETE |
| `resultsscreen.tsx` | `/resultsscreen` | Played-match results | RPC `list_my_matches` (:57) | COMPLETE |
| `matchhistoryscreen.tsx` | `/matchhistoryscreen` | History + search by team/venue | RPC `list_my_matches` (:60) | COMPLETE |
| `managematchscreen.tsx` | `/managematchscreen` | Admin manage-matches: lists, live-score modal, cancel | RPC `list_my_matches` (:48), `cancel_match` (:90), `setLiveScoreRpc` (:135) | COMPLETE |
| `matchresultsubmitscreen.tsx` | `/matchresultsubmitscreen` | Submit/confirm result then rate | RPC `submit_result` (:69) with current signature, `respond_result` (:84) | COMPLETE |
| `matchratingscreen.tsx` | `/matchratingscreen` | Rate opposing team (5 dimensions) | RPC `rate_team` (:51) | COMPLETE |
| `rateindividualplayerscreen.tsx` | `/rateindividualplayerscreen` | Rate each opponent player | RPC `list_rating_tasks` (:41), `rate_player` (:85) | COMPLETE |
| `lineupscreen.tsx` | `/lineupscreen` | Captain sets lineup (capacity incl. open spots) | RPC `get_team_squad` (:91), `set_match_lineup` (:136) | COMPLETE |
| `bracketscreen.tsx` | `/bracketscreen` | Knockout bracket + pick/save (revert supported) | RPC `get_bracket_picks`/`save_bracket_picks` (:104,:124,:170), AsyncStorage fallback | **BROKEN (live)** — picks RPCs + `tournament_bracket_picks` table not deployed (PGRST202/205) |
| `asktoplayscreen.tsx` | `/asktoplayscreen` | Browse open spots, send ask-to-play | RPC `search_spots` (:85), `request_spot` (:116) | COMPLETE |
| `playersneededscreen.tsx` | `/playersneededscreen` | Open-spots board (realtime) | via `useRealtimeOpenSpots` | COMPLETE |
| `postopenspotsscreen.tsx` | `/postopenspotsscreen` | Post open spots on upcoming match | RPC `list_my_matches` (:66) + `addOpenSpot` (`create_spot_post`) | COMPLETE |
| `joinrequestsscreen.tsx` | `/joinrequestsscreen` | Team join + spot requests, accept/decline | RPC `list_join_requests`/`list_spot_requests` (:38), `decide_join_request`/`decide_spot_request` (:49) | COMPLETE |

## 6. Teams (12)

| File | Route | Purpose | Backend | Status |
|---|---|---|---|---|
| `teammanagementscreen.tsx` | `/(tabs)/team` | Teams tab: my teams w/ 9 actions, discover list, create CTA | team_members (:39), RPC `search_teams` (:40) | COMPLETE |
| `createteamscreen.tsx` | `/createteamscreen` | Create team (name, area, size, skill, sport, logo?) | RPC `create_team` (:105) | COMPLETE |
| `myteamsscreen.tsx` | `/myteamsscreen` | My teams list | RPC `list_my_teams` (:69) | COMPLETE |
| `teamdirectoryscreen.tsx` | `/teamdirectoryscreen` | Browse/search teams | RPC `search_teams` (:37) | COMPLETE |
| `teamprofiledetailscreen.tsx` | `/teamprofiledetailscreen` | Public team profile: squad, stats, join, chat, posts, tools menu (:194-197), report | RPC `get_team_profile`/`get_team_squad` (:47-48), `request_to_join_team` (:65), `start_direct_chat` (:83,:113) | COMPLETE |
| `manageteamdetailsscreen.tsx` | `/manageteamdetailsscreen` | Owner settings: rename/area/about/logo (90-day lock), roles, leave, delete | RPC `update_team` (:62), `set_member_role` (:101), `leave_team` (:112), `delete_team` (:115) | COMPLETE |
| `teamplayerscreen.tsx` | `/teamplayerscreen` | Squad list → player profile | RPC `get_team_squad` (:61) | COMPLETE |
| `teamstatsscreen.tsx` | `/teamstatsscreen` | Team stats page | team_stats (:85) | COMPLETE |
| `teammatchesscreen.tsx` | `/teammatchesscreen` | Team upcoming + played | RPC `list_my_matches` (:32-33) | COMPLETE |
| `teaminvitescreen.tsx` | `/teaminvitescreen` | Invite links (code/TTL/uses), phone invites, accept-by-code; requires `phone_confirmed_at` (:73) | RPC `list_team_invites` (:106,:130), `create_team_invite` (:124), `revoke_team_invite` (:146), `accept_team_invite` (:166), `invite_by_phone` (:188) | **BROKEN (live)** — `list_team_invites` missing from hosted schema (PGRST202, defined in 20261110000002); create/accept RPCs are deployed |
| `teampostsfeedscreen.tsx` | `/teampostsfeedscreen` | Team posts feed w/ likes | RPC `get_team_profile` (:32), `toggle_post_like` (:41) | COMPLETE |
| `createpostmodalscreen.tsx` | `/createpostmodalscreen` | New team post (announcement/result/looking) + optional image | RPC `create_team_post` (:60) + storage upload | COMPLETE |
| `teamdetailedratingscreen.tsx` | `/teamdetailedratingscreen` | Team rating breakdown + reviews | teams/team_stats (:133-134) | COMPLETE |
| `shareteamsheetscreen.tsx` | `/shareteamsheetscreen` | Deep-link URL + copy + native Share | auth (:70) | COMPLETE |

## 7. Tournaments & leagues (7)

| File | Route | Purpose | Backend | Status |
|---|---|---|---|---|
| `findtournscreen.tsx` | `/findtournscreen` | Tournament list + search (cached) | RPC `list_leagues` (:52) | COMPLETE |
| `leaguescreen.tsx` | `/leaguescreen` | Leagues w/ status chips | RPC `list_leagues` (:79) | COMPLETE |
| `createtournamentscreen.tsx` | `/createtournamentscreen` | Tournament form; format/cap chips cosmetic (folded into description :23-24) | RPC `admin_create_league` (:135) | **PARTIALLY IMPLEMENTED** — admin-only RPC exposed to all users; non-admins always get "forbidden" + "ask an organizer" hint (:149-151) |
| `tournamentdetailsscreen.tsx` | `/tournamentdetailsscreen` | League detail: teams, join, generate fixtures (admin), bracket/table/dashboard links | RPC `generate_league_fixtures` (:79), `join_league` (:178), list_leagues (:114) | COMPLETE |
| `tournamentdashboardscreen.tsx` | `/tournamentdashboardscreen` | League dashboard + teams | leagues/teams (:41,:65) | COMPLETE |
| `leaguestandingsscreen.tsx` | `/leaguestandingsscreen` | Standings table + registration CTA | RPC `league_standings` (:83) | COMPLETE |
| `leaguetablescreen.tsx` | `/leaguetablescreen` | Deprecated 1-line alias of leaguestandingsscreen (documented: prior impl queried nonexistent `standings` table) | none | COMPLETE (shim) |
| `leaderboardviewscreen.tsx` | `/leaderboardviewscreen` | Deprecated alias (documented: queried nonexistent `leaderboard` table) | none | COMPLETE (shim) — note the real leaderboards (`player_leaderboard`, `team_leaderboard` RPCs) have **no screen**; `use-home-highlights` hook (orphaned) was the only caller |

## 8. Grounds, map, calendar (6)

| File | Route | Purpose | Backend | Status |
|---|---|---|---|---|
| `findvenuescreen.tsx` | `/findvenuescreen` | Venue search list (verified filter) | grounds (:51) | COMPLETE |
| `groundlocationsscreen.tsx` | `/groundlocationsscreen` | Grounds by region chip + map banner | grounds (:97-102) | **PARTIALLY IMPLEMENTED** — works but orphan: nothing navigates here (superseded by findvenuescreen) |
| `groundavailabilitiescreen.tsx` | `/groundavailabilitiescreen` | Slot grid per ground/date | RPC `get_booked_slots` (:38) | **BROKEN (live)** — `get_booked_slots` missing from hosted schema (PGRST202) |
| `bookgroundscreen.tsx` | `/bookgroundscreen` | Booking: slots (RPC w/ direct-select fallback :138-154), atomic booking, rate-limit, calendar link | RPC `get_booked_slots` (:113,:138), `book_ground` (:180) | **BROKEN (live)** — read has fallback; **write** `book_ground` missing remotely (PGRST202) → booking always fails on hosted project |
| `calendarscreen.tsx` | `/calendarscreen` | Personal calendar: matches + custom events | RPC `list_my_matches` (:105), calendar_events insert/delete (:223,:200) | COMPLETE |
| `mapviewscreen.tsx` | `/mapviewscreen` | Live challenge map + bottom card + accept | via `use-live-map-challenges` (45s poll + realtime) | COMPLETE — web variant uses positioned markers, not tiles (`live-map.web.tsx`) |

## 9. Discovery, notifications, settings (10)

| File | Route | Purpose | Backend | Status |
|---|---|---|---|---|
| `playersdirectoryscreen.tsx` | `/playersdirectoryscreen` | Player directory (geo-aware) + message | RPC `search_players` (:48), `start_direct_chat` (:33) | COMPLETE |
| `findplayerscreen.tsx` | `/findplayerscreen` | Deprecated 1-line alias of playersdirectoryscreen | none | COMPLETE (shim) |
| `searchfiltersmodalscreen.tsx` | `/searchfiltersmodalscreen` | Global search modal: players/teams/matches/grounds | profiles/teams/challenges/grounds (:138-157) | COMPLETE |
| `appnotificationscreen.tsx` | `/appnotificationscreen` | Inbox: realtime channel `notifications:${userId}` (:68), mark read/all, deep-links by payload.kind (:104-109) | notifications, RPC `mark_all_notifications_read` (:82) | PARTIALLY IMPLEMENTED — inbox COMPLETE; **push delivery to device never dispatched** (`sendPushNotificationAsync` has 0 callers) |
| `appsettingsscreen.tsx` | `/appsettingsscreen` | Language, privacy, notification prefs, email/phone change + OTP, password change w/ reauth, export, delete account | RPC `export_my_account_data` (:386), Edge Functions export-account-data (:379) / delete-account (:433), auth.updateUser, user_settings (:182-185) | PARTIALLY IMPLEMENTED — export RPC missing remotely (Edge Function has direct-read fallback); only screen using its own `tx()` bilingual helper (:159) |
| `blockedusersscreen.tsx` | `/blockedusersscreen` | Block list + unblock | RPC `list_my_blocks` (:63), `unblock_user` (:93) | COMPLETE |
| `reportcontentscreen.tsx` | `/reportcontentscreen` | Report flow (5 reasons) | RPC `report_content` (:74) | COMPLETE |
| `verifyaccountscreen.tsx` | `/verifyaccountscreen` | Resend confirmation; phone/WhatsApp verify links | auth.resend (:44) | COMPLETE — but profile menu labels it "Verification is being updated" (userprofilescreen.tsx:395) |
| `smsverifyscreen.tsx` | `/smsverifyscreen` | Phone-change SMS code (Nepali 9xxxxxxxxx) | auth.updateUser phone (:26) | COMPLETE |
| `verificationcodescreen.tsx` | `/verificationcodescreen` | 6-digit phone OTP | auth.verifyOtp phone_change (:26) | COMPLETE |
| `setnewpasswordscreen.tsx` | `/setnewpasswordscreen` | Recovery-flow new password (hash-token setSession :57) | auth.updateUser password (:107) | COMPLETE |
| `settingsdashboardscreen.tsx` | `/settingsdashboardscreen` | Deprecated 16-line shim (documented: old dark-mode switch set local state only) | none | COMPLETE (shim) |
| `emptystatescreen.tsx` | `/emptystatescreen` | Static "no challenges" demo page | none | **UI ONLY** — orphan (nothing navigates to it) |

## 10. Admin (7)

| File | Route | Purpose | Backend | Status |
|---|---|---|---|---|
| `admindashboardscreen.tsx` | `/admindashboardscreen` | Admin console: platform counts + 9-tile MANAGE_OPTIONS (:13-23), dynamic navigate (:149) | count queries (:61-65), gated by `usePlatformAdmin` | COMPLETE |
| `manageplayerscreen.tsx` | `/manageplayerscreen` | Player moderation (status) | RPC `admin_set_user_status` (:91) | COMPLETE |
| `manageteamscreen.tsx` | `/manageteamscreen` | Team list + delete | RPC `delete_team` (:93) | COMPLETE |
| `managechallengesscreen.tsx` | `/managechallengesscreen` | Challenge list + delete | challenges delete (:31) | COMPLETE |
| `managetournamentsscreen.tsx` | `/managetournamentsscreen` | Generate fixtures, set status | RPC `generate_league_fixtures` (:64), `admin_set_league_status` (:96) | COMPLETE |
| `managegroundsscreen.tsx` | `/managegroundsscreen` | Ground verification queue + search | RPC `admin_verify_ground` (:166) | COMPLETE |
| `adminreportsscreen.tsx` | `/adminreportsscreen` | Reports queue: resolve, hide rating, delete post, ban | RPC `admin_list_reports` (:208), `admin_resolve_report` (:238), `admin_hide_rating` (:271), `admin_delete_post` (:298), `admin_set_user_status` (:323) | COMPLETE |

## 11. Dev (1)

| File | Route | Purpose | Status |
|---|---|---|---|
| `storybookscreen.tsx` | `/storybookscreen` | Lazy StorybookViewer (362-line gallery); `__DEV__` gate (:18-27) | **UI ONLY** — entry only from appsettingsscreen (:548) in dev; route/deep-link still registered in prod (`_layout.tsx:289`, route map `use-app-navigation.ts:88`) |

## 12. Orphan screens (registered in Stack, navigated by nothing)

1. `setupprofilescreen.tsx` — skeleton router (tests only)
2. `groundlocationsscreen.tsx` — superseded by findvenuescreen
3. `emptystatescreen.tsx` — static demo page
4. `auth/reset-password.tsx` — shim hit only via deep links / offline-gate whitelist

## 13. Static data inventories (legitimate UI config, by design)

`onboardingscreen.tsx:19-38` (slides), `locationselectscreen.tsx:14-18` (Nepali admin geography), `groundlocationsscreen.tsx:21` (regions), `reportcontentscreen.tsx:15-18` (reasons), `createpostmodalscreen.tsx:18` (post types), `createtournamentscreen.tsx:23-24` (types/caps), `findmatch.tsx:13-14` (categories), `(tabs)/home.tsx:28-35` (quick actions), `(tabs)/explore.tsx:20-36` (create/discover grids), `admindashboardscreen.tsx:13-23` (manage tiles), `achievementsscreen.tsx:102-111` (badge rules).

No TODO/FIXME/"not implemented" markers exist in `src/app`; all 188 `Alert.alert` calls are real error/confirm dialogs tied to live operations.

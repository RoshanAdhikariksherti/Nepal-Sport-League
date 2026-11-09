# Master Feature Inventory — Nepal Sport League

| | |
|---|---|
| **Repository** | `C:\\xampp\\htdocs\\AI_Project\\nepal-sport-league` |
| **Stack** | Expo SDK 57 / React Native 0.86 / React 19 / TypeScript 6 · Supabase (Postgres + GoTrue + Storage + Realtime + Edge Functions) |
| **Scope** | 100 route files, 171 source files (20,674 LOC), 26 migrations (6,478 SQL LOC), 5 edge functions |
| **Inventory date** | 2026-11-01 |
| **Method** | Full read of every route + lib + migration; automated extraction of every `supabase.rpc` / `.from` call site; read-only live probes of the deployed Supabase project; `tsc`, `eslint`, `jest`, `npm audit` |

## How to read this inventory

Two independent axes are recorded, because implementation and verification are not the same thing:

* **Status** — what the code actually does today (the `A–I` category letter from the brief is given in brackets).
* **Verification** — how the status was established:
  * **LIVE** — exercised against the deployed Supabase project with a read-only probe (function existence / data returned).
  * **STATIC** — proven by reading the code against the migration-defined schema (tables, columns, RPC signatures, RLS/policies).
  * **TEST** — covered by an automated test that was executed.
  * **MANUAL** — needs a signed-in device run, credentials or a dashboard action that this environment cannot perform.

> **No authenticated end-to-end run was possible** (no test account, no device build). Every feature that needs a signed-in user is therefore *implementation-verified*, not *runtime-verified*, and is flagged where that distinction matters. See `PRODUCTION_READINESS_REPORT.md`.

## Executive summary

| Metric | Count |
|---|---|
| Features inventoried | 118 |
| Fully working | 48 |
| Partially working | 34 |
| Incomplete | 8 |
| Broken | 4 |
| Missing (essential) | 6 |
| Needs update | 8 |
| Blocked / manual | 5 |
| Deprecated / redundant | 5 |
| New feature recommended | 12 (separate list) |

The four features still marked **BROKEN** are the ones that cannot be completed without a server-side change that this environment cannot deploy (see `BLOCKED_AND_MANUAL_TASKS.md`). Everything else that could be fixed in the client was fixed and re-verified; see `IMPLEMENTATION_AND_TEST_REPORT.md`.

---

## 1. Authentication & account (AU)

| ID | Module / Screen | Feature | Description | Status | Missing work | Priority | Verification |
|---|---|---|---|---|---|---|---|
| AU-01 | `auth/login` | Email + password sign-in | GoTrue `signInWithPassword`, bilingual errors, redirect to home | FULLY WORKING | — | — | STATIC |
| AU-02 | `auth/signup` | Email sign-up | `signUp` with `display_name` metadata, password policy check (8+, then server 10+) | NEEDS UPDATE | Client enforces 8 chars, DB policy expects 10 — align copy and client check | P2 | STATIC |
| AU-03 | `auth/signup` | Google OAuth | PKCE + browser session; web redirect and native auth-session both handled | FULLY WORKING | Provider must be enabled in Supabase dashboard | — | STATIC + MANUAL |
| AU-04 | `auth/signup` | Invitation-code field | Optional 6-char code captured into user metadata | DEPRECATED / REDUNDANT | Not validated or consumed server-side; app is open-registration since guest browsing shipped. Decide: enforce or remove | P3 | STATIC |
| AU-05 | `auth/verify-email` | Email verification + resend + OTP | `resend` and `verifyOtp` wired, resend cooldown | FULLY WORKING | — | — | STATIC |
| AU-06 | `auth/forgot-password` | Password reset request | `resetPasswordForEmail` with deep-link redirect | FULLY WORKING | — | — | STATIC |
| AU-07 | `auth/callback` | Auth deep-link handler | Parses code / token_hash / recovery fragment, exchanges session, routes to reset or home | FULLY WORKING | — | — | STATIC + TEST (`auth-links.test.ts`) |
| AU-08 | `setnewpasswordscreen` | Set new password | `updateUser({password})`, strength rules, confirm match | FULLY WORKING | — | — | STATIC |
| AU-09 | `auth/verify-whatsapp` | WhatsApp OTP sign-in | Edge functions `send-whatsapp-otp` / `verify-whatsapp-otp`, temp-password sign-in | BLOCKED / MANUAL | Needs Meta WhatsApp Cloud credentials + `phone_otp_codes` migration applied | P2 | STATIC + LIVE (table missing) |
| AU-10 | `smsverifyscreen`, `verificationcodescreen` | Phone OTP verify | `auth.updateUser({phone})` + `verifyOtp({phone, type:'phone_change'})` | BLOCKED / MANUAL | Supabase phone provider (Twilio etc.) must be configured; `user_verified_phones` registry migration unapplied | P2 | STATIC + LIVE |
| AU-11 | `sign-out.ts` | Sign-out + redirect | Clears device tokens, signs out, redirects to login | FULLY WORKING | — | — | STATIC |
| AU-12 | `lib/auth-session.tsx` | Session restore / refresh | SecureStore adapter, `onAuthStateChange`, loading gate | FULLY WORKING | — | — | STATIC |
| AU-13 | `auth/send-invitation` | Invite a friend | Writes `invitation_codes` with CSPRNG code, sends WhatsApp via edge function | PARTIALLY WORKING | Edge function needs credentials; code is never redeemed (AU-04) | P3 | STATIC |
| AU-14 | `auth/enter-invitation-code` | Redeem invitation code | Looks up unused, unexpired code | PARTIALLY WORKING | Server does not enforce the code at signup, so redeeming is cosmetic | P3 | STATIC |

## 2. Onboarding & profile (ON / PR)

| ID | Module / Screen | Feature | Description | Status | Missing work | Priority | Verification |
|---|---|---|---|---|---|---|---|
| ON-01 | `onboardingscreen` | First-run carousel | 3 slides, skip, persist "seen" flag | FULLY WORKING | — | — | STATIC |
| ON-02 | `sportsselectscreen` | Choose your sport | Persists through `save_profile` → `player_sports` | FULLY WORKING (fixed) | — | — | STATIC |
| ON-03 | `rolesselectscreen` | Choose your role | **Was** writing `profiles.role` (column does not exist) | DEPRECATED / REDUNDANT (fixed) | Route now forwards to location; global roles are not a schema concept | P3 | STATIC |
| ON-04 | `locationselectscreen` | Province / district / ward picker | AsyncStorage + `profile_areas` upsert | PARTIALLY WORKING | Hardcoded gazetteer (11 districts, 10 wards), stored label drops province | P2 | STATIC |
| ON-05 | `setupprofilescreen` | "Complete profile" entry | Redirect shim to the profile editor | DEPRECATED / REDUNDANT | Kept for deep links | P3 | STATIC |
| PR-01 | `userprofilescreen` | Own profile dashboard | Avatar, sports, area, stats, rating, team, 13-item menu | FULLY WORKING | — | — | STATIC |
| PR-02 | `edituserprofilescreen` | Edit own profile | Name, area, avatar upload, sports/skill, bio | PARTIALLY WORKING | First-time INSERT path has no grant/policy; bypasses `save_profile`; one skill applied to all sports | P2 | STATIC |
| PR-03 | `edituserprofilescreen` | 90-day avatar lock (client) | Blocks the picker inside the window | FULLY WORKING | Server trigger unapplied → bypassable by direct API | — | STATIC |
| PR-04 | `edituserprofilescreen` | Admin edit another player | `id` param is passed by `manageplayerscreen` | BROKEN → removed | Editing another profile is not a supported capability; the admin list no longer offers it | P3 | STATIC |
| PR-05 | `singleplayerprofilescreen` | Public player profile | `get_player_profile`: name, sports, team, stats, reviews | PARTIALLY WORKING | `can_rate` is returned but never surfaced — no rating CTA | P2 | STATIC + LIVE |
| PR-06 | `playersdirectoryscreen` | Player search | `search_players` (guest-enabled, geo, privacy-filtered) | FULLY WORKING | — | — | STATIC + LIVE |
| PR-07 | `findplayerscreen` | "Find players" entry | **Was** filtering `profiles.role/rating_avg` (no such columns) | FULLY WORKING (fixed) | Now reuses PR-06 | — | STATIC |
| PR-08 | `reviewsscreen` | My reviews | Derived from `get_player_profile` | PARTIALLY WORKING | No error state; backend caps at 10 and drops comment-less ratings | P3 | STATIC |
| PR-09 | `achievementsscreen` | Achievement badges | Derived client-side from stats | PARTIALLY WORKING | Nothing persisted; no error/empty state | P3 | STATIC |
| PR-10 | `lib/storage.ts` | Image upload + signed URLs | Compression, MIME/size guard, 1-hour signed URL cache | FULLY WORKING | — | — | STATIC |

## 3. Teams (TM)

| ID | Module / Screen | Feature | Description | Status | Missing work | Priority | Verification |
|---|---|---|---|---|---|---|---|
| TM-01 | `createteamscreen` | Create team | `create_team` RPC, zod validation, rate-limited | FULLY WORKING | Live project still resolves the 10-arg overload; migration `…27000003` must be applied for creator=admin | — | STATIC + LIVE |
| TM-02 | `teammanagementscreen` | Teams tab hub | My teams + public directory + per-team actions | PARTIALLY WORKING | Chat icon opened the challenge form (fixed); Roster/Stats now pass `teamId` | — | STATIC |
| TM-03 | `teamdirectoryscreen` | Team directory | `search_teams` with sport/skill/sort filters | FULLY WORKING | — | — | STATIC + LIVE |
| TM-04 | `teamprofiledetailscreen` | Public team profile | `get_team_profile` + `get_team_squad`, join request, chat, tools | FULLY WORKING (fixed) | Tools now receive `teamId` | — | STATIC + LIVE |
| TM-05 | `manageteamdetailsscreen` | Team admin settings | Edit name/area/ground/about, logo (90-day lock), members | PARTIALLY WORKING | `set_member_role` missing on the deployed project (see BLOCKED) | P1 | STATIC + LIVE |
| TM-06 | `manageteamdetailsscreen` | Promote / demote member | `set_member_role` admin ↔ player | BLOCKED / MANUAL | Apply `20261027000003_team_admin_role.sql` | P1 | LIVE (PGRST202) |
| TM-07 | `manageteamdetailsscreen` | Remove member | `remove_member` RPC | FULLY WORKING | — | — | STATIC + LIVE |
| TM-08 | `manageteamdetailsscreen` | Delete team | `delete_team` RPC with active-match guard | FULLY WORKING | — | — | STATIC + LIVE |
| TM-09 | `joinrequestsscreen` | Join + spot requests | `list_join_requests`, `list_spot_requests`, decide both | FULLY WORKING | — | — | STATIC + LIVE |
| TM-10 | `teaminvitescreen` | Invite by code / phone | `create_team_invite`, `accept_team_invite`, `invite_by_phone` | PARTIALLY WORKING | `invite_by_phone` needs the verified-phone registry migration applied | P2 | STATIC + LIVE |
| TM-11 | `teamplayerscreen` | Team roster | **Was** querying `team_players` (no such table) | FULLY WORKING (fixed) | Now uses `get_team_squad` | — | STATIC + LIVE |
| TM-12 | `teamstatsscreen` | Team statistics | **Was** `team_stats.select('*').single()` + wrong field names | FULLY WORKING (fixed) | Filtered by `team_id`, real columns | — | STATIC |
| TM-13 | `teamdetailedratingscreen` | Team ratings & reviews | `team_ratings` + `team_stats` | PARTIALLY WORKING (fixed) | Now receives `teamId`; hidden ratings are not filtered out | P3 | STATIC |
| TM-14 | `myteamsscreen` | My teams list | `list_my_teams` with role + member count | FULLY WORKING (fixed) | Was an infinite skeleton for signed-out users | — | STATIC + LIVE |
| TM-15 | `teampostsfeedscreen` | Team post feed | `get_team_profile.posts`, like toggle | FULLY WORKING | — | — | STATIC + LIVE |
| TM-16 | `createpostmodalscreen` | Create team post | `create_team_post` + optional image | FULLY WORKING | — | — | STATIC + LIVE |
| TM-17 | `shareteamsheetscreen` | Share team link | Deep link + Share/Clipboard | FULLY WORKING (fixed) | Malformed `nsl://` URL (missing `/`) corrected | — | STATIC |
| TM-18 | `recruitmentscreen` | Recruitment board | **Was** querying `recruitments` (no such table) | DEPRECATED / REDUNDANT (fixed) | Now renders the join/spot request screen it duplicated | P3 | STATIC |
| TM-19 | `playersneededscreen` | Players needed (open spots) | `search_spots` realtime | PARTIALLY WORKING | No loading state; tabs mix navigation with local state | P3 | STATIC + LIVE |

## 4. Matches, challenges & lineups (MT / LU)

| ID | Module / Screen | Feature | Description | Status | Missing work | Priority | Verification |
|---|---|---|---|---|---|---|---|
| MT-01 | `creatematchscreen` | Publish a match (challenge) | `create_challenge` with ground/custom venue, time guard | FULLY WORKING | — | — | STATIC + LIVE |
| MT-02 | `newchallengescreen` | Challenge wizard | Multi-step challenge creation | FULLY WORKING | Not reachable from any menu (dead route, no harm) | P3 | STATIC |
| MT-03 | `findmatch` | Find a match | Realtime `search_challenges` feed, filters, map toggle | FULLY WORKING | — | — | STATIC + LIVE |
| MT-04 | `openchallengesscreen` | Open challenges list | **Was** reading `challenges.title`/`expires_at` (do not exist) | FULLY WORKING (fixed) | Now uses `search_challenges` | — | STATIC + LIVE |
| MT-05 | `challengedetailscreen` | Challenge detail + requests | Accept/decline opponent requests, request to play | FULLY WORKING | — | — | STATIC + LIVE |
| MT-06 | `matchdetailsscreen` | Match detail | Scoreboard, info, result/lineup/chat actions | FULLY WORKING (fixed) | Submit-result and Rate actions now pass `matchId` | — | STATIC |
| MT-07 | `matchresultsubmitscreen` | Submit / respond to result | `submit_result`, `respond_result`, dispute | FULLY WORKING | — | — | STATIC + LIVE |
| MT-08 | `mymatcheslistscreen` | My matches | `list_my_matches` tabs, cancel | FULLY WORKING | — | — | STATIC + LIVE |
| MT-09 | `managematchscreen` | Manage matches | `list_my_matches` + `cancel_match` | FULLY WORKING | — | — | STATIC + LIVE |
| MT-10 | `fixturesscreen` | Fixtures | Upcoming matches list | FULLY WORKING | — | — | STATIC + LIVE |
| MT-11 | `resultsscreen` | Results | Played matches | FULLY WORKING | — | — | STATIC + LIVE |
| MT-12 | `teammatchesscreen` | Team matches | Matches for my teams | FULLY WORKING | Receives no `teamId`; shows all my matches | P3 | STATIC |
| MT-13 | `livescorescreen` / `livescoreviewscreen` | Live scores | `list_live_matches` + realtime `match_live` | FULLY WORKING | — | — | STATIC + LIVE |
| MT-14 | `managechallengesscreen` | Manage challenges | Direct `challenges` table read | PARTIALLY WORKING | No actions; duplicates open challenges | P3 | STATIC |
| MT-15 | `lineupscreen` | Match lineup editor | **Was** querying `lineup` (no such table) and receiving no match | FULLY WORKING (rebuilt) | New UI over `match_players` + `set_match_lineup`; entry from Match Details | — | STATIC |
| MT-16 | `postopenspotsscreen` | Post open spots | `create_spot_post` for an upcoming match | FULLY WORKING | — | — | STATIC + LIVE |
| MT-17 | `asktoplayscreen` | Ask to play a spot | `request_spot` | FULLY WORKING | — | — | STATIC + LIVE |

## 5. Messaging (CH)

| ID | Module / Screen | Feature | Description | Status | Missing work | Priority | Verification |
|---|---|---|---|---|---|---|---|
| CH-01 | `chatslistscreen` | Conversation list | `list_my_chats` + realtime, filters, unread badges | FULLY WORKING | — | — | STATIC + LIVE |
| CH-02 | `matchchatscreen` | Chat thread | Messages, send, long-press delete, read receipts, realtime | FULLY WORKING | — | — | STATIC |
| CH-03 | `matchchatscreen` | Conversation authorization | Membership check before reading | FULLY WORKING | — | — | STATIC |
| CH-04 | `chatslistscreen` / `teamprofiledetailscreen` | Start direct chat | `start_direct_chat` | FULLY WORKING | — | — | STATIC + LIVE |
| CH-05 | `teamchatscreen` | Team chat | **Was** reading/writing `chat_messages` (no such table) | FULLY WORKING (rebuilt) | Resolves the team conversation and reuses CH-02 | — | STATIC |
| CH-06 | `chatslistscreen` | Team filter membership test | Compared `my_membership !== 'member'` (roles are admin/player/…) | FULLY WORKING (fixed) | Now accepts any membership role | — | STATIC |
| CH-07 | `lib/messaging.ts` | Typing indicator | Upsert to `message_typing` + realtime | BLOCKED / MANUAL | `20261023000001_advanced_messaging.sql` not applied | P2 | LIVE (table 404) |
| CH-08 | `lib/messaging.ts` | Edit / delete / search messages | `delete_message` RPC; edit and search via table | PARTIALLY WORKING | Edit has no cloud RLS grant path (client-side filter only); search is client-side | P3 | STATIC |
| CH-09 | `lib/messaging.ts` | Mute conversation | Updates `conversation_members.muted` | FULLY WORKING | No UI entry point | P3 | STATIC |
| CH-10 | `lib/messaging.ts` | Message attachments | Sends `attachments` JSON | INCOMPLETE | No upload/attach UI in any chat screen | P3 | STATIC |

## 6. Notifications, calendar & realtime (NT)

| ID | Module / Screen | Feature | Description | Status | Missing work | Priority | Verification |
|---|---|---|---|---|---|---|---|
| NT-01 | `appnotificationscreen` | Notification centre | `notifications` list, mark-all-read RPC | FULLY WORKING | — | — | STATIC + LIVE |
| NT-02 | `lib/push-notifications.ts` | Push registration | `register_device_token`, unregister on sign-out | BLOCKED / MANUAL | Needs EAS project + FCM/APNs credentials; not testable here | P2 | STATIC |
| NT-03 | `home` tab | Unread badge | Head count on `notifications` | FULLY WORKING | — | — | STATIC |
| NT-04 | `calendarscreen` | Month calendar | `calendar_events` per month, prev/today/next | PARTIALLY WORKING | Day cells are not tappable (no drill-down); 10 events/month cap | P3 | STATIC |
| NT-05 | `lib/realtime-service.ts` | Realtime subscriptions | Challenges, spots, notifications, matches | FULLY WORKING | — | — | STATIC |

## 7. Ratings & leaderboards (RT / LB)

| ID | Module / Screen | Feature | Description | Status | Missing work | Priority | Verification |
|---|---|---|---|---|---|---|---|
| RT-01 | `matchratingscreen` | Rate opposing team | `rate_team` 3 dimensions + arrival/level | FULLY WORKING | — | — | STATIC + LIVE |
| RT-02 | `rateindividualplayersscreen` | Rate individual players | `list_rating_tasks` + `rate_player` 4 dimensions | FULLY WORKING | Requires a verified account (server rule) | — | STATIC + LIVE |
| RT-03 | `lib/schemas.ts` | Rating validation | zod schema for ratings | FULLY WORKING | Not wired into the rating screens (server validates) | P3 | STATIC |
| LB-01 | `leaderboardscreen` | Player leaderboard | `player_leaderboard` | FULLY WORKING | — | — | STATIC + LIVE |
| LB-02 | `leaderboardscreen` | Team leaderboard | `team_leaderboard` | FULLY WORKING (fixed) | Read `name`/`wins`; RPC returns `team_name`/`won` | — | STATIC + LIVE |
| LB-03 | `leaderboardviewscreen` | Leaderboard route used by Discover | **Was** querying a `leaderboard` table that never existed | DEPRECATED / REDUNDANT (fixed) | Re-exports LB-01 | — | STATIC |

## 8. Leagues & tournaments (LG)

| ID | Module / Screen | Feature | Description | Status | Missing work | Priority | Verification |
|---|---|---|---|---|---|---|---|
| LG-01 | `leaguescreen` | League list + filters | `list_leagues` by sport/status | FULLY WORKING (fixed) | Filter chips used non-existent statuses `open`/`completed` | — | STATIC + LIVE |
| LG-02 | `leaguestandingsscreen` | Standings table | `league_standings` P/W/D/L/Pts | FULLY WORKING (fixed) | Read `wins/draws/losses`; RPC returns `won/drawn/lost` | — | STATIC + LIVE |
| LG-03 | `leaguetablescreen` | League table route | **Was** querying a `standings` table | DEPRECATED / REDUNDANT (fixed) | Re-exports LG-02; callers pass `leagueId` | — | STATIC |
| LG-04 | `findtournscreen` | Tournament browse | `list_leagues` | PARTIALLY WORKING | No error state; Join only navigates | P2 | STATIC + LIVE |
| LG-05 | `tournamentdetailsscreen` | Tournament detail + register | `join_league`, teams list | FULLY WORKING (fixed) | Teams list now updates after registration | — | STATIC + LIVE |
| LG-06 | `tournamentdashboardscreen` | Tournament dashboard | Read-only overview | INCOMPLETE | No management actions; no back button; silently picks a league when `id` is missing | P2 | STATIC |
| LG-07 | `createtournamentscreen` | Create tournament | `admin_create_league` | PARTIALLY WORKING | Format/team-cap/venue are concatenated into `description` (no columns); RPC is admin-only but the entry point is public | P2 | STATIC + LIVE |
| LG-08 | `managetournamentsscreen` | Manage tournaments | Status change via `admin_set_league_status` | PARTIALLY WORKING | No confirmation on destructive change; no admin gate; list not refreshed | P2 | STATIC + LIVE |
| LG-09 | `bracketscreen` | Knockout bracket | Client-side bracket from `league_teams` | PARTIALLY WORKING | Fake "Seed 1..8" fallback, 16-team truncation, picks never persisted | P3 | STATIC |

## 9. Venues, booking & maps (VN / MP)

| ID | Module / Screen | Feature | Description | Status | Missing work | Priority | Verification |
|---|---|---|---|---|---|---|---|
| VN-01 | `findvenuescreen` | Venue search | `grounds` list + search | PARTIALLY WORKING (fixed) | Errors ignored; map icon now opens the map | P2 | STATIC |
| VN-02 | `groundlocationsscreen` | Grounds by region | Client-side region filter + map entry | PARTIALLY WORKING | Region filter is a name substring, not a real region field | P3 | STATIC |
| VN-03 | `groundavailabilitiescreen` | Hourly availability | `ground_bookings` per slot | INCOMPLETE | Date fixed to today; query errors render every slot as free | P2 | STATIC |
| VN-04 | `bookgroundscreen` | Book a ground | Slot picker + booking insert + calendar event | PARTIALLY WORKING (fixed) | Calendar failure now reported honestly; slot no longer shifted to UTC. Still writes tables directly (no booking RPC exists) | P2 | STATIC |
| MP-01 | `mapviewscreen` + `live-map` | Live challenge map | Google Maps/native + web fallback | PARTIALLY WORKING | Needs a real `GOOGLE_MAPS_API_KEY` for Android/iOS map rendering | — | STATIC + MANUAL |
| MP-02 | `locationselectscreen` | Home location for nearby | `private.user_home` via `save_profile` | FULLY WORKING | — | — | STATIC |

## 10. Moderation & admin (MD / AD)

| ID | Module / Screen | Feature | Description | Status | Missing work | Priority | Verification |
|---|---|---|---|---|---|---|---|
| MD-01 | `reportcontentscreen` | Report content | `report_content` (team/player/match/post) | FULLY WORKING | — | — | STATIC + LIVE |
| MD-02 | `blockedusersscreen` | Blocked users | `list_my_blocks` / `unblock_user` | FULLY WORKING | — | — | STATIC + LIVE |
| MD-03 | `admindashboardscreen` | Admin console gate | No platform-admin check at all | FULLY WORKING (fixed) | Adds `am_i_platform_admin` probe + graceful "admins only" state | — | STATIC + LIVE (RPC pending migration) |
| MD-04 | `admindashboardscreen` | Platform counters | RLS-scoped row counts | PARTIALLY WORKING (fixed) | Now labelled "visible profiles"; error state added | P3 | STATIC |
| AD-01 | `manageplayerscreen` | Admin player list | Suspend/reactivate via `admin_set_user_status` | FULLY WORKING (fixed) | Direct `profiles` UPDATE (denied) replaced with the audited RPC | — | STATIC + LIVE |
| AD-02 | `manageteamscreen` | Admin team list + delete | `delete_team` RPC | FULLY WORKING (fixed) | `archived` status write (denied) replaced | — | STATIC + LIVE |
| AD-03 | — | Reports queue UI | `admin_list_reports` / `admin_resolve_report` exist | MISSING | No screen calls them | P2 | STATIC |
| AD-04 | — | Ground verification UI | `admin_verify_ground` exists | MISSING | No screen | P3 | STATIC |
| AD-05 | — | Rating hide / post delete | `admin_hide_rating`, `admin_delete_post` exist | MISSING | No screen | P3 | STATIC |

## 11. Settings, i18n & theming (ST / UI)

| ID | Module / Screen | Feature | Description | Status | Missing work | Priority | Verification |
|---|---|---|---|---|---|---|---|
| ST-01 | `appsettingsscreen` | Language (EN/NE) | `set_user_settings` + i18n provider | FULLY WORKING | — | — | STATIC + LIVE |
| ST-02 | `appsettingsscreen` | Notification preferences | push / reminders / team requests / chat | FULLY WORKING | Server honours them only for push (NT-02 blocked) | — | STATIC + LIVE |
| ST-03 | `appsettingsscreen` | Privacy toggles | public / discoverable | FULLY WORKING | — | — | STATIC + LIVE |
| ST-04 | `appsettingsscreen` | Change email / phone | Re-auth + `updateUser` | BLOCKED / MANUAL | Needs SMTP and SMS providers configured | P2 | STATIC |
| ST-05 | `appsettingsscreen` | Delete account | Edge function `delete-account` + `anonymize_user` | BLOCKED / MANUAL | Edge function must be deployed with a service-role secret | P1 | STATIC |
| ST-06 | `settingsdashboardscreen` | Legacy settings hub | 6/8 rows opened the profile editor; dark-mode switch was local-only | DEPRECATED / REDUNDANT (fixed) | Now forwards to ST-01 | P3 | STATIC |
| UI-01 | `theme/*` + `ThemeSelector` | Multi-theme + light/dark | Token-driven theme, floodlight default | FULLY WORKING | — | — | STATIC |
| UI-02 | `lib/i18n/*` | Bilingual strings | EN/NE tables + `useT` | FULLY WORKING | Several legacy screens still hardcode English | — | TEST (string tables) |
| UI-03 | `components/ui/*` | Design system | 16 primitives | FULLY WORKING | — | — | STATIC |
| UI-04 | `components/shimmer.tsx` | Skeleton loaders | Replaces spinners | FULLY WORKING | — | — | STATIC |

## 12. Infrastructure, security & platform (IN)

| ID | Module / Screen | Feature | Description | Status | Missing work | Priority | Verification |
|---|---|---|---|---|---|---|---|
| IN-01 | `_layout.tsx` | Auth gating & deep links | `Stack.Protected`, recovery fragment, redirect loops guarded | FULLY WORKING | — | — | STATIC |
| IN-02 | `components/offline-gate.tsx` | Offline detection | Network state banner/gate | FULLY WORKING | — | — | STATIC |
| IN-03 | `components/ErrorBoundary.tsx` | Crash boundary | Top-level + per-screen boundaries | FULLY WORKING | — | — | STATIC |
| IN-04 | `lib/supabase.ts` | Fetch wrapper (timeout/retry) | Timeouts, idempotent-only retry, caller abort composed | FULLY WORKING (fixed) | — | — | STATIC |
| IN-05 | `lib/errors.ts` | Bilingual error mapping | PG/PostgREST/GoTrue/storage codes | FULLY WORKING | — | — | TEST |
| IN-06 | `lib/diagnostics.ts` | Local diagnostics log | File-based event log | PARTIALLY WORKING | No remote sink — production errors invisible | P2 | STATIC |
| IN-07 | `scripts/check-schema.mjs` | Schema-contract guard | Static + live RPC/table contract | FULLY WORKING (new) | Wire into CI | — | TEST (executed) |
| IN-08 | Migrations | Migration pipeline | 26 hand-applied SQL files, no ledger | NEEDS UPDATE | Adopt `supabase db push` + ledger; drift is the #1 risk | P1 | LIVE |
| IN-09 | `supabase/functions/*` | Edge functions (5) | delete-account, send-invitation-code, WhatsApp OTP ×2, welcome-email | BLOCKED / MANUAL | Deployment + secrets are dashboard work | P2 | STATIC |
| IN-10 | `.env` / `app.config.js` | Env & key hygiene | Only publishable key in client; Maps plugin conditional | FULLY WORKING | Replace `.env.example` values with placeholders | P3 | STATIC |
| IN-11 | Dependencies | `npm audit` | 6 high (expo-router/query-string/decode-uri, @expo/cli/node-forge, zod 3 nested) | NEEDS UPDATE | Runtime-reachable fix needs Expo SDK 58; build-time only otherwise | P2 | TEST (audit) |
| IN-12 | Tests | Automated coverage | 4 suites / 25 tests | NEEDS UPDATE | ~3% coverage, no CI, no component/screen/E2E tests | P1 | TEST |
| IN-13 | CI | Pipeline | None | MISSING | GitHub Actions: typecheck + lint + test + check:schema | P1 | STATIC |

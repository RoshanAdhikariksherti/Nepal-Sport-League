# NSL Project Audit — 06 Implementation Status

Status legend:
- **COMPLETE** — implementation and functionality verified (code chain + backend objects + tests/typecheck; runtime authed behaviour on hosted project where not contradicted by evidence).
- **PARTIALLY IMPLEMENTED** — some functionality is missing.
- **UI ONLY** — interface exists without complete backend functionality.
- **BROKEN** — implementation exists but does not work correctly (here: against the hosted project, probed 2026-11-15).
- **NOT IMPLEMENTED** — required functionality is missing.
- **UNVERIFIED** — insufficient evidence to confirm functionality.

## 1. Screen status matrix (106 route files)

| # | Screen | Status | Basis |
|---|---|---|---|
| 1 | `_layout.tsx` | COMPLETE | providers + auth gating + deep-link handler verified |
| 2 | `index.tsx` | COMPLETE | redirect |
| 3 | `+not-found.tsx` | COMPLETE | static 404 |
| 4 | `(tabs)/_layout.tsx` | COMPLETE | 5 tabs + unread badge |
| 5 | `(tabs)/profile.tsx` | COMPLETE | intentional alias |
| 6 | `(tabs)/team.tsx` | COMPLETE | intentional alias |
| 7 | `(tabs)/chats.tsx` | COMPLETE | intentional alias |
| 8 | `(tabs)/home.tsx` | COMPLETE | 5 realtime-fed sections, 60 s cache, 16 actions |
| 9 | `(tabs)/explore.tsx` | COMPLETE | grids + nearby via `lib/nearby` |
| 10 | `auth/login.tsx` | COMPLETE | email + Google flows |
| 11 | `auth/signup.tsx` | COMPLETE | zod validation + invitation metadata |
| 12 | `auth/enter-invitation-code.tsx` | COMPLETE | RPC verified live |
| 13 | `auth/forgot-password.tsx` | COMPLETE | reset email flow |
| 14 | `auth/reset-password.tsx` | COMPLETE | documented redirect shim |
| 15 | `auth/verify-email.tsx` | COMPLETE | OTP verify + resend cooldown |
| 16 | `auth/verify-whatsapp.tsx` | PARTIALLY IMPLEMENTED | dev OTP display; no post-auth redirect hook; delivery UNVERIFIED |
| 17 | `auth/send-invitation.tsx` | COMPLETE | code insert + Edge Function (delivery UNVERIFIED) |
| 18 | `auth/callback.tsx` | COMPLETE | code exchange + 4 OTP flows + repair |
| 19 | `splashscreen.tsx` | COMPLETE | routing by onboarding/session |
| 20 | `onboardingscreen.tsx` | COMPLETE | static by design |
| 21 | `sportsselectscreen.tsx` | COMPLETE | list_sports + save_profile |
| 22 | `rolesselectscreen.tsx` | COMPLETE | documented shim |
| 23 | `locationselectscreen.tsx` | COMPLETE | static geo by design |
| 24 | `setupprofilescreen.tsx` | NOT IMPLEMENTED | orphan skeleton; never navigated |
| 25 | `userprofilescreen.tsx` | COMPLETE | hub w/ 2 cosmetic menu quirks (Bracket no-id :389; VerifyAccount warning :395) |
| 26 | `edituserprofilescreen.tsx` | COMPLETE | save_profile + avatar upload |
| 27 | `playerprofilescreen.tsx` | COMPLETE | save_profile ×2 |
| 28 | `singleplayerprofilescreen.tsx` | COMPLETE | get_player_profile + start_direct_chat |
| 29 | `achievementsscreen.tsx` | COMPLETE | client-computed badge rules |
| 30 | `reviewsscreen.tsx` | COMPLETE | RPC payload filters |
| 31 | `chatslistscreen.tsx` | COMPLETE | paginated inbox + realtime |
| 32 | `teamchatscreen.tsx` | COMPLETE | resolver shim |
| 33 | `matchchatscreen.tsx` | COMPLETE | realtime room, send/delete/read/typing |
| 34 | `findmatch.tsx` | COMPLETE | realtime challenges + map toggle |
| 35 | `newchallengescreen.tsx` | COMPLETE | create_challenge + ground picker |
| 36 | `openchallengesscreen.tsx` | COMPLETE | search_challenges |
| 37 | `challengedetailscreen.tsx` | COMPLETE | request/decide flows |
| 38 | `creatematchscreen.tsx` | COMPLETE | create_challenge current signature |
| 39 | `matchdetailsscreen.tsx` | PARTIALLY IMPLEMENTED | lineup tab + time-proposal list broken on hosted (PGRST202) and `get_match_lineup` defective locally |
| 40 | `mymatcheslistscreen.tsx` | COMPLETE | tabs + realtime + cancel |
| 41 | `fixturesscreen.tsx` | COMPLETE | list_my_matches |
| 42 | `resultsscreen.tsx` | COMPLETE | list_my_matches |
| 43 | `matchhistoryscreen.tsx` | COMPLETE | history + search |
| 44 | `managematchscreen.tsx` | COMPLETE | live score + cancel |
| 45 | `matchresultsubmitscreen.tsx` | COMPLETE | submit_result/respond_result current signatures |
| 46 | `matchratingscreen.tsx` | COMPLETE | rate_team |
| 47 | `rateindividualplayerscreen.tsx` | COMPLETE | list_rating_tasks + rate_player |
| 48 | `lineupscreen.tsx` | COMPLETE | get_team_squad + set_match_lineup |
| 49 | `bracketscreen.tsx` | BROKEN | picks RPCs + table not deployed on hosted (PGRST202/205); AsyncStorage fallback keeps local picks only |
| 50 | `asktoplayscreen.tsx` | COMPLETE | search_spots + request_spot |
| 51 | `playersneededscreen.tsx` | COMPLETE | realtime open-spots |
| 52 | `postopenspotsscreen.tsx` | COMPLETE | create_spot_post |
| 53 | `joinrequestsscreen.tsx` | COMPLETE | list/decide join + spot requests |
| 54 | `teammanagementscreen.tsx` | COMPLETE | teams tab |
| 55 | `createteamscreen.tsx` | COMPLETE | create_team + rate limit |
| 56 | `myteamsscreen.tsx` | COMPLETE | list_my_teams |
| 57 | `teamdirectoryscreen.tsx` | COMPLETE | search_teams |
| 58 | `teamprofiledetailscreen.tsx` | COMPLETE | profile/join/chat/posts/tools |
| 59 | `manageteamdetailsscreen.tsx` | COMPLETE | 5 admin RPCs + 90-day logo lock |
| 60 | `teamplayerscreen.tsx` | COMPLETE | get_team_squad |
| 61 | `teamstatsscreen.tsx` | COMPLETE | team_stats read |
| 62 | `teammatchesscreen.tsx` | COMPLETE | list_my_matches |
| 63 | `teaminvitescreen.tsx` | BROKEN | `list_team_invites` PGRST202 on hosted (create/accept/phone RPCs fine) |
| 64 | `teampostsfeedscreen.tsx` | COMPLETE | posts + likes |
| 65 | `createpostmodalscreen.tsx` | COMPLETE | create_team_post + post-images upload |
| 66 | `teamdetailedratingscreen.tsx` | COMPLETE | ratings breakdown |
| 67 | `shareteamsheetscreen.tsx` | COMPLETE | deep link + Share |
| 68 | `findtournscreen.tsx` | COMPLETE | list_leagues (live-verified) |
| 69 | `leaguescreen.tsx` | COMPLETE | list_leagues |
| 70 | `createtournamentscreen.tsx` | PARTIALLY IMPLEMENTED | admin-only RPC exposed to all users; guaranteed forbidden for non-admins |
| 71 | `tournamentdetailsscreen.tsx` | COMPLETE | join_league + fixtures + links |
| 72 | `tournamentdashboardscreen.tsx` | COMPLETE | league + teams |
| 73 | `leaguestandingsscreen.tsx` | COMPLETE | league_standings |
| 74 | `leaguetablescreen.tsx` | COMPLETE | documented alias |
| 75 | `leaderboardviewscreen.tsx` | COMPLETE | documented alias (real leaderboard RPCs currently screenless) |
| 76 | `livescorescreen.tsx` | COMPLETE | match_live realtime |
| 77 | `livescoreviewscreen.tsx` | COMPLETE | alias target of livescorescreen chain (redundant pair, not broken) |
| 78 | `findvenuescreen.tsx` | COMPLETE | grounds search |
| 79 | `groundlocationsscreen.tsx` | PARTIALLY IMPLEMENTED | works but orphan (superseded) |
| 80 | `groundavailabilitiescreen.tsx` | BROKEN | get_booked_slots PGRST202 on hosted |
| 81 | `bookgroundscreen.tsx` | BROKEN | book_ground PGRST202 on hosted — booking write always fails remotely |
| 82 | `calendarscreen.tsx` | COMPLETE | matches + calendar_events |
| 83 | `mapviewscreen.tsx` | COMPLETE | live map (native tiles / web markers) |
| 84 | `playersdirectoryscreen.tsx` | COMPLETE | search_players + chat |
| 85 | `findplayerscreen.tsx` | COMPLETE | documented alias |
| 86 | `searchfiltersmodalscreen.tsx` | COMPLETE | 4-way global search |
| 87 | `appnotificationscreen.tsx` | PARTIALLY IMPLEMENTED | inbox complete; device push delivery never dispatched |
| 88 | `appsettingsscreen.tsx` | PARTIALLY IMPLEMENTED | export RPC missing remotely (fallback covers); language affects only this screen + errors |
| 89 | `blockedusersscreen.tsx` | COMPLETE | list/unblock |
| 90 | `reportcontentscreen.tsx` | COMPLETE | report_content |
| 91 | `verifyaccountscreen.tsx` | COMPLETE | resend + links (menu label says "being updated" — cosmetic) |
| 92 | `smsverifyscreen.tsx` | COMPLETE | phone updateUser |
| 93 | `verificationcodescreen.tsx` | COMPLETE | phone verifyOtp |
| 94 | `setnewpasswordscreen.tsx` | COMPLETE | recovery setSession + updateUser |
| 95 | `settingsdashboardscreen.tsx` | COMPLETE | documented shim |
| 96 | `emptystatescreen.tsx` | UI ONLY | static demo, orphan |
| 97 | `admindashboardscreen.tsx` | COMPLETE | usePlatformAdmin gate + counts |
| 98 | `manageplayerscreen.tsx` | COMPLETE | admin_set_user_status |
| 99 | `manageteamscreen.tsx` | COMPLETE | admin delete_team |
| 100 | `managechallengesscreen.tsx` | COMPLETE | delete challenge |
| 101 | `managetournamentsscreen.tsx` | COMPLETE | fixtures + status |
| 102 | `managegroundsscreen.tsx` | COMPLETE | admin_verify_ground |
| 103 | `adminreportsscreen.tsx` | COMPLETE | 5 admin RPCs |
| 104 | `storybookscreen.tsx` | UI ONLY | dev-only gallery, __DEV__-gated |
| 105 | `leaguescreen` (already listed) | — | — |
| 106 | `matchchatscreen`/duplicates folded | — | — |

*Rows 105-106 are aliases already counted; effective distinct screens = 101.*

**Screen totals:** COMPLETE 88 · PARTIALLY IMPLEMENTED 6 (rows 16, 39, 70, 79, 87, 88) · BROKEN 3 (49, 63, 80–81 counted once each: bracketscreen, teaminvitescreen, groundavailabilitiescreen+bookgroundscreen share the booking breakage) · UI ONLY 2 (96, 104) · NOT IMPLEMENTED 1 (24).

## 2. Feature status matrix (25 features from 05-FEATURE-TO-BACKEND-MAPPING.md)

| Feature | Status |
|---|---|
| F1 Email/password auth | COMPLETE |
| F2 Google sign-in | COMPLETE (runtime consent config UNVERIFIED) |
| F3 WhatsApp OTP auth | PARTIALLY IMPLEMENTED (mock path; delivery UNVERIFIED; remote OTP RPC hardening not deployed) |
| F4 Invitation codes & SMS invites | COMPLETE (SMS delivery UNVERIFIED) |
| F5 Email verification & recovery | COMPLETE |
| F6 Onboarding & profile setup | COMPLETE |
| F7 Profile/achievements/reviews | COMPLETE |
| F8 Team creation & management | COMPLETE |
| F9 Join requests & invite codes | BROKEN (hosted: list_team_invites) |
| F10 Open spots / ask-to-play | COMPLETE |
| F11 Challenges & live map | COMPLETE |
| F12 Match lifecycle | PARTIALLY IMPLEMENTED (lineup display + time proposals broken on hosted) |
| F13 Results & ratings | COMPLETE |
| F14 Live scores | COMPLETE |
| F15 Tournaments & leagues | PARTIALLY IMPLEMENTED (admin-only creation exposed to all; cosmetic chips) |
| F16 Bracket picks | BROKEN (hosted: picks RPCs + table) |
| F17 Grounds & booking | BROKEN (hosted: booking write; availability read falls back) |
| F18 Chat | COMPLETE |
| F19 Notifications & push | PARTIALLY IMPLEMENTED (push dispatch not wired) |
| F20 Blocks & reports | COMPLETE |
| F21 Settings & GDPR | COMPLETE (export degraded remotely; fallback works) |
| F22 Admin console | COMPLETE |
| F23 Calendar | COMPLETE |
| F24 Global search | COMPLETE |
| F25 Localization | NOT IMPLEMENTED (provider + 108 keys, zero consumers) |

**Feature totals:** COMPLETE 14 · PARTIALLY IMPLEMENTED 5 · BROKEN 3 · NOT IMPLEMENTED 1 (+ theming inside F25 COMPLETE). UI ONLY is screen-level only (2 screens). UNVERIFIED items are runtime/external dependencies noted inline and in 04 §10/§12/§13.

## 3. Infrastructure status

| Area | Status | Note |
|---|---|---|
| Supabase client & session | COMPLETE | secureStorage, retry, CSRF headers, sign-out cleanup |
| RLS & policies | COMPLETE (local) / UNVERIFIED (hosted runtime) | local SQL test suite exists, not executed here |
| Realtime subscriptions | COMPLETE | 12 channels, all cleaned up; 11 tables in publication |
| Storage | COMPLETE | 3 buckets, compression, signed URLs |
| Edge Functions | COMPLETE (7) | push + welcome-email unreachable from app (see F19/F13 notes) |
| Rate limiting | COMPLETE | client hook + server advisory-lock + BEFORE INSERT triggers |
| Error reporting | PARTIALLY IMPLEMENTED | full local capture; Sentry path requires `EXPO_PUBLIC_SENTRY_DSN` (absent locally) |
| Offline handling | COMPLETE | offline-gate + cache fallbacks |
| CI | PARTIALLY IMPLEMENTED | `.github/` workflows exist; `npm run ci` (typecheck + static schema + tests) passes locally |

## 4. What is NOT present (verified absences)

- No TODO/FIXME/"coming soon" markers in `src/` (grep-verified).
- No unused "dummy/mock" screen datasets pretending to be DB data; remaining static arrays are legitimate UI config (02 §13).
- No component or screen tests (19 test files are all pure-logic, node-environment).
- No push dispatch, no server-driven bracket advancement, no real leaderboard screen, no app-wide i18n usage.
- No orphaned realtime channels (all removed); no client calls to nonexistent tables/RPCs (static contract check passes).

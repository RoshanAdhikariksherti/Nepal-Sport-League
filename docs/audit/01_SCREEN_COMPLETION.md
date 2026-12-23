# Phase 1 — Screen-by-Screen Completion (98 routed screens)

Scoring: Code% = checks 1-7 / 90 × 100. Final% = Code% × 0.9 (Check 8 runtime/screenshot = 0 for **every** screen — no device run this cycle). Status by rule: DONE Code≥90, PARTIAL 50-89, STARTED 1-49, MISSING absent, BROKEN crash/wrong-RPC/type-error, UNVERIFIED cannot determine.

> All 98 screens render real Supabase data (no mock), have no TODO/coming-soon, and every `.rpc()` they call resolves in migrations (verified by `check-schema.mjs`). The only universal cap is the missing runtime evidence.

> **Remediation update (2026-12-22):** `bookgroundscreen` G-01 is now ✅ FIXED — paid bookings honestly show `pending_owner_approval`/`unpaid` (with status pills) instead of "Confirmed & in schedule"; free bookings still show Confirmed. Code re-gated (tsc 0, touched-path jest 27 pass, eslint 0). Row below reflects the pre-fix audit; see `05_GAP_LIST.md`.

| Screen | Route | Category | Code% | Final% | Status | Missing / notes (file:line) |
|---|---|---|---|---|---|---|
| index | index | Auth | 90 | 81 | DONE | redirect-only |
| splashscreen | splashscreen | Auth | 90 | 81 | DONE | 900ms splash timer legit |
| onboardingscreen | onboardingscreen | Auth | 90 | 81 | DONE | static marketing slides |
| login | auth/login | Auth | 90 | 81 | DONE | Google OAuth config dashboard-side |
| signup | auth/signup | Auth | 90 | 81 | DONE | — |
| verify-email | auth/verify-email | Auth | 90 | 81 | DONE | 30s resend cooldown |
| verify-whatsapp | auth/verify-whatsapp | Auth | 90 | 81 | DONE | devOtp gated by `__DEV__` |
| forgot-password | auth/forgot-password | Auth | 90 | 81 | DONE | — |
| reset-password | auth/reset-password | Auth | 85 | 77 | PARTIAL | redirect shim, no own form (:9) |
| callback | auth/callback | Auth | 90 | 81 | DONE | exchangeCodeForSession |
| send-invitation | auth/send-invitation | Auth | 88 | 79 | PARTIAL | success/fail via Alert only (:216,:237) |
| enter-invitation-code | auth/enter-invitation-code | Auth | 90 | 81 | DONE | — |
| setupprofilescreen | setupprofilescreen | Profile | 88 | 79 | PARTIAL | no user-facing error UI on catch (:63) |
| sportsselectscreen | sportsselectscreen | Onboarding | 90 | 81 | DONE | list_sports + save_profile |
| locationselectscreen | locationselectscreen | Onboarding | 90 | 81 | DONE | complete_onboarding + GPS |
| rolesselectscreen | rolesselectscreen | Onboarding | 85 | 77 | PARTIAL | deprecated redirect (:17) |
| home | (tabs)/home | Social | 100 | 90 | DONE | — |
| explore | (tabs)/explore | Social | 100 | 90 | DONE | — |
| chats | (tabs)/chats | Messaging | 100 | 90 | DONE | delegates to chatslist |
| post | (tabs)/post | Social | 100 | 90 | DONE | — |
| profile | (tabs)/profile | Profile | 100 | 90 | DONE | delegates to userprofile |
| userprofilescreen | userprofilescreen | Profile | 100 | 90 | DONE | — |
| edituserprofilescreen | edituserprofilescreen | Profile | 100 | 90 | DONE | avatar via Cloudinary |
| singleplayerprofilescreen | singleplayerprofilescreen | Players | 100 | 90 | DONE | rate routes to MyMatches (:281) |
| achievementsscreen | achievementsscreen | Profile | 100 | 90 | DONE | — |
| blockedusersscreen | blockedusersscreen | Profile | 100 | 90 | DONE | styles per-render (:20) perf |
| appsettingsscreen | appsettingsscreen | Profile | 100 | 90 | DONE | — |
| appnotificationscreen | appnotificationscreen | Notifications | 100 | 90 | DONE | — |
| createteamscreen | createteamscreen | Teams | 98 | 88 | DONE | club-profile step mislabeled error (:215-222) |
| myteamsscreen | myteamsscreen | Teams | 100 | 90 | DONE | — |
| teamprofiledetailscreen | teamprofiledetailscreen | Teams | 100 | 90 | DONE | — |
| teamdirectoryscreen | teamdirectoryscreen | Teams | 98 | 88 | DONE | redundant client filter (:110) |
| teammanagementscreen | teammanagementscreen | Teams | 94 | 85 | DONE | no debounce on search (:100) |
| manageteamdetailsscreen | manageteamdetailsscreen | Teams | 100 | 90 | DONE | — |
| manageteamscreen | manageteamscreen | Teams | 98 | 88 | DONE | raw `teams` query vs admin RPC (:105) |
| teaminvitescreen | teaminvitescreen | Teams | 98 | 88 | DONE | bulk invite up to 20 RPCs, no client rate-limit (:540) |
| joinrequestsscreen | joinrequestsscreen | Teams | 100 | 90 | DONE | — |
| teamplayerscreen | teamplayerscreen | Teams | 100 | 90 | DONE | — |
| teammatchesscreen | teammatchesscreen | Teams | 98 | 88 | DONE | `as any` route push (:317) |
| teamstatsscreen | teamstatsscreen | Teams | 100 | 90 | DONE | — |
| teampostsfeedscreen | teampostsfeedscreen | Teams | 92 | 83 | DONE | refetch loop risk (:181-198) |
| newchallengescreen | newchallengescreen | Matches | 100 | 90 | DONE | — |
| openchallengesscreen | openchallengesscreen | Matches | 100 | 90 | DONE | — |
| challengedetailscreen | challengedetailscreen | Matches | 100 | 90 | DONE | — |
| managechallengesscreen | managechallengesscreen | Matches | 100 | 90 | DONE | — |
| findmatch | findmatch | Matches | 100 | 90 | DONE | — |
| matchdetailsscreen | matchdetailsscreen | Matches | 100 | 90 | DONE | — |
| matchhistoryscreen | matchhistoryscreen | Matches | 100 | 90 | DONE | — |
| mymatcheslistscreen | mymatcheslistscreen | Matches | 100 | 90 | DONE | — |
| creatematchscreen | creatematchscreen | Matches | 98 | 88 | DONE | opponent/fee into notes text, not fields (:276) |
| managematchscreen | managematchscreen | Matches | 92 | 83 | DONE | load fail toast only, no ErrorState (:118) |
| matchchatscreen | matchchatscreen | Messaging | 98 | 88 | DONE | read receipts 8s poll not realtime (:461) |
| matchratingscreen | matchratingscreen | Matches | 98 | 88 | DONE | rating default 4, not required (:95) |
| matchresultsubmitscreen | matchresultsubmitscreen | Matches | 97 | 87 | DONE | missing keyboardShouldPersistTaps (:333) |
| rateindividualplayerscreen | rateindividualplayerscreen | Matches | 93 | 84 | DONE | error toast only (:147) |
| teamdetailedratingscreen | teamdetailedratingscreen | Matches | 100 | 90 | DONE | — |
| lineupscreen | lineupscreen | Matches | 94 | 85 | DONE | load error Alert only (:238) |
| hirerequestsscreen | hirerequestsscreen | Teams | 98 | 88 | DONE | no client rate-limit (:108) |
| createtournamentscreen | createtournamentscreen | Tournaments | 100 | 90 | DONE | — |
| tournamentdetailsscreen | tournamentdetailsscreen | Tournaments | 100 | 90 | DONE | — |
| tournamentdashboardscreen | tournamentdashboardscreen | Tournaments | 100 | 90 | DONE | — |
| managetournamentsscreen | managetournamentsscreen | Tournaments | 100 | 90 | DONE | — |
| findtournscreen | findtournscreen | Tournaments | 100 | 90 | DONE | — |
| leaguescreen | leaguescreen | Tournaments | 100 | 90 | DONE | — |
| leaguestandingsscreen | leaguestandingsscreen | Tournaments | 100 | 90 | DONE | — |
| fixturesscreen | fixturesscreen | Tournaments | 99 | 89 | DONE | fetch deps omit `tx` (:149) |
| resultsscreen | resultsscreen | Tournaments | 99 | 89 | DONE | fetch deps omit `tx` (:162) |
| bracketscreen | bracketscreen | Tournaments | 98 | 88 | DONE | deep-round auto-fill heuristic (:218-237) |
| calendarscreen | calendarscreen | Tournaments | 100 | 90 | DONE | — |
| playersdirectoryscreen | playersdirectoryscreen | Players | 100 | 90 | DONE | — |
| playersneededscreen | playersneededscreen | Players | 100 | 90 | DONE | client-side cap, not server-paginated (:187) |
| postopenspotsscreen | postopenspotsscreen | Players | 100 | 90 | DONE | — |
| asktoplayscreen | asktoplayscreen | Players | 100 | 90 | DONE | SafeAreaView edges prop (:318) |
| playerprofilescreen | playerprofilescreen | Players | 100 | 90 | DONE | SafeAreaView edges prop (:430) |
| groundlocationsscreen | groundlocationsscreen | Grounds | 100 | 90 | DONE | — |
| groundavailabilitiescreen | groundavailabilitiescreen | Grounds | 100 | 90 | DONE | — |
| bookgroundscreen | bookgroundscreen | Grounds | 90 | 81 | PARTIAL | paid booking shown "Confirmed & in schedule" though RPC returns pending_owner_approval/unpaid, no calendar event (:455 vs mig :432-461); no cash gateway |
| managegroundsscreen | managegroundsscreen | Grounds | 100 | 90 | DONE | — |
| findvenuescreen | findvenuescreen | Grounds | 100 | 90 | DONE | setTimeout is legit debounce (:72) |
| mapviewscreen | mapviewscreen | Grounds | 100 | 90 | UNVERIFIED | react-native-maps needs dev build, not Expo Go (:680) |
| groundownerportalscreen | groundownerportalscreen | Grounds | 100 | 90 | DONE | no client rate-limit on approve/reject (:307) |
| chatslistscreen | chatslistscreen | Messaging | 100 | 90 | DONE | — |
| createpostmodalscreen | createpostmodalscreen | Social | 100 | 90 | DONE | — |
| reportcontentscreen | reportcontentscreen | Admin | 100 | 90 | DONE | — |
| reviewsscreen | reviewsscreen | Social | 100 | 90 | DONE | — |
| shareteamsheetscreen | shareteamsheetscreen | Matches | 100 | 90 | DONE | — |
| livescorescreen | livescorescreen | Matches | 94 | 85 | DONE | error folded into empty card, no ErrorState (:217-225) |
| manageplayerscreen | manageplayerscreen | Admin | 91 | 82 | DONE | player list via raw `profiles` query not admin_* RPC (:111-115) |
| admindashboardscreen | admindashboardscreen | Admin | 91 | 82 | DONE | stats via raw `count head:true`, no require_admin RPC (:64-70) |
| adminreportsscreen | adminreportsscreen | Admin | 100 | 90 | DONE | — |
| adminownershipclaimsscreen | adminownershipclaimsscreen | Admin | 100 | 90 | DONE | — |
| leaderboardscreen | leaderboardscreen | Other | 100 | 90 | DONE | — |
| verificationcodescreen | verificationcodescreen | Auth | 100 | 90 | DONE | — |
| verifyaccountscreen | verifyaccountscreen | Auth | 94 | 85 | DONE | "Verify by SMS" routes to VerifyWhatsApp (:172-178) |
| setnewpasswordscreen | setnewpasswordscreen | Auth | 100 | 90 | DONE | — |
| searchfiltersmodalscreen | searchfiltersmodalscreen | Other | 100 | 90 | DONE | — |
| myfollowingscreen | myfollowingscreen | Social | 100 | 90 | DONE | — |
| upgradeprofilescreen | upgradeprofilescreen | Premium | 100 | 90 | DONE | points-based, no cash gateway |

## Totals

- **98** screens audited (0 MISSING, 0 BROKEN).
- **Status counts:** DONE **92** · PARTIAL **5** (reset-password, send-invitation, setupprofile, rolesselect, bookground) · UNVERIFIED **1** (mapview) · STARTED 0 · MISSING 0 · BROKEN 0.
- **Average Code% = 97.2** · **Average Final% = 87.5**.
- Every screen's Final% gap is exactly the 10-point runtime-evidence deduction (app was never run on a device this cycle).

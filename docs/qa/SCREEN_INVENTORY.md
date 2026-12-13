# NSL Screen Inventory

## Counts

- Routed screens: 94, excluding the two layouts and +not-found.
- Tabs: 5, included in the route count.
- Inline React Native Modal instances: 9 across 8 files; these are modal states, not extra routes.
- Alert call sites: 206; this is not a count of unique dialogs.
- Bottom sheets: no distinct implementation confirmed statically; runtime check pending.

## Route register

| Screen ID | Route | Status | Note |
|---|---|---|---|
- **SCR-001** `src/app/(tabs)/chats.tsx`
- **SCR-002** `src/app/(tabs)/explore.tsx`
- **SCR-003** `src/app/(tabs)/home.tsx`
- **SCR-004** `src/app/(tabs)/post.tsx`
- **SCR-005** `src/app/(tabs)/profile.tsx`
- **SCR-006** `src/app/achievementsscreen.tsx`
- **SCR-007** `src/app/admindashboardscreen.tsx`
- **SCR-008** `src/app/adminreportsscreen.tsx`
- **SCR-009** `src/app/appnotificationscreen.tsx`
- **SCR-010** `src/app/appsettingsscreen.tsx`
- **SCR-011** `src/app/asktoplayscreen.tsx`
- **SCR-012** `src/app/auth/callback.tsx`
- **SCR-013** `src/app/auth/enter-invitation-code.tsx`
- **SCR-014** `src/app/auth/forgot-password.tsx`
- **SCR-015** `src/app/auth/login.tsx`
- **SCR-016** `src/app/auth/reset-password.tsx`
- **SCR-017** `src/app/auth/send-invitation.tsx`
- **SCR-018** `src/app/auth/signup.tsx`
- **SCR-019** `src/app/auth/verify-email.tsx`
- **SCR-020** `src/app/auth/verify-whatsapp.tsx`
- **SCR-021** `src/app/blockedusersscreen.tsx`
- **SCR-022** `src/app/bookgroundscreen.tsx`
- **SCR-023** `src/app/bracketscreen.tsx`
- **SCR-024** `src/app/calendarscreen.tsx`
- **SCR-025** `src/app/challengedetailscreen.tsx`
- **SCR-026** `src/app/chatslistscreen.tsx`
- **SCR-027** `src/app/creatematchscreen.tsx`
- **SCR-028** `src/app/createpostmodalscreen.tsx`
- **SCR-029** `src/app/createteamscreen.tsx`
- **SCR-030** `src/app/createtournamentscreen.tsx`
- **SCR-031** `src/app/edituserprofilescreen.tsx`
- **SCR-032** `src/app/findmatch.tsx`
- **SCR-033** `src/app/findtournscreen.tsx`
- **SCR-034** `src/app/findvenuescreen.tsx`
- **SCR-035** `src/app/fixturesscreen.tsx`
- **SCR-036** `src/app/groundavailabilitiescreen.tsx`
- **SCR-037** `src/app/groundlocationsscreen.tsx`
- **SCR-038** `src/app/index.tsx`
- **SCR-039** `src/app/joinrequestsscreen.tsx`
- **SCR-040** `src/app/leaderboardscreen.tsx`
- **SCR-041** `src/app/leaguescreen.tsx`
- **SCR-042** `src/app/leaguestandingsscreen.tsx`
- **SCR-043** `src/app/lineupscreen.tsx`
- **SCR-044** `src/app/livescorescreen.tsx`
- **SCR-045** `src/app/locationselectscreen.tsx`
- **SCR-046** `src/app/managechallengesscreen.tsx`
- **SCR-047** `src/app/managegroundsscreen.tsx`
- **SCR-048** `src/app/managematchscreen.tsx`
- **SCR-049** `src/app/manageplayerscreen.tsx`
- **SCR-050** `src/app/manageteamdetailsscreen.tsx`
- **SCR-051** `src/app/manageteamscreen.tsx`
- **SCR-052** `src/app/managetournamentsscreen.tsx`
- **SCR-053** `src/app/mapviewscreen.tsx`
- **SCR-054** `src/app/matchchatscreen.tsx`
- **SCR-055** `src/app/matchdetailsscreen.tsx`
- **SCR-056** `src/app/matchhistoryscreen.tsx`
- **SCR-057** `src/app/matchratingscreen.tsx`
- **SCR-058** `src/app/matchresultsubmitscreen.tsx`
- **SCR-059** `src/app/mymatcheslistscreen.tsx`
- **SCR-060** `src/app/myteamsscreen.tsx`
- **SCR-061** `src/app/newchallengescreen.tsx`
- **SCR-062** `src/app/onboardingscreen.tsx`
- **SCR-063** `src/app/openchallengesscreen.tsx`
- **SCR-064** `src/app/playerprofilescreen.tsx`
- **SCR-065** `src/app/playersdirectoryscreen.tsx`
- **SCR-066** `src/app/playersneededscreen.tsx`
- **SCR-067** `src/app/postopenspotsscreen.tsx`
- **SCR-068** `src/app/rateindividualplayersscreen.tsx`
- **SCR-069** `src/app/reportcontentscreen.tsx`
- **SCR-070** `src/app/resultsscreen.tsx`
- **SCR-071** `src/app/reviewsscreen.tsx`
- **SCR-072** `src/app/rolesselectscreen.tsx`
- **SCR-073** `src/app/searchfiltersmodalscreen.tsx`
- **SCR-074** `src/app/setnewpasswordscreen.tsx`
- **SCR-075** `src/app/setupprofilescreen.tsx`
- **SCR-076** `src/app/shareteamsheetscreen.tsx`
- **SCR-077** `src/app/singleplayerprofilescreen.tsx`
- **SCR-078** `src/app/smsverifyscreen.tsx`
- **SCR-079** `src/app/splashscreen.tsx`
- **SCR-080** `src/app/sportsselectscreen.tsx`
- **SCR-081** `src/app/teamdetailedratingscreen.tsx`
- **SCR-082** `src/app/teamdirectoryscreen.tsx`
- **SCR-083** `src/app/teaminvitescreen.tsx`
- **SCR-084** `src/app/teammanagementscreen.tsx`
- **SCR-085** `src/app/teammatchesscreen.tsx`
- **SCR-086** `src/app/teamplayerscreen.tsx`
- **SCR-087** `src/app/teampostsfeedscreen.tsx`
- **SCR-088** `src/app/teamprofiledetailscreen.tsx`
- **SCR-089** `src/app/teamstatsscreen.tsx`
- **SCR-090** `src/app/tournamentdashboardscreen.tsx`
- **SCR-091** `src/app/tournamentdetailsscreen.tsx`
- **SCR-092** `src/app/userprofilescreen.tsx`
- **SCR-093** `src/app/verificationcodescreen.tsx`
- **SCR-094** `src/app/verifyaccountscreen.tsx`

A screen is complete only after load, controls, navigation/back, scroll, keyboard, relevant states, and screenshot evidence are checked.
# NSL Feature Inventory

## Scope and counts

- **94 routed screens** under src/app (97 route files minus two layouts and +not-found).
- **10 QA domains and 79 tracked feature targets** identified from route names, source modules, migrations, and Edge Functions. These counts describe code surfaces, not independently verified working features.
- Navigation: Expo Router with a root stack and five tabs: Home, Explore, Post, Chats, Profile.
- Data/auth/media: hosted Supabase JS auth/RPC/session/realtime; image uploads use Cloudinary unsigned presets and public delivery URLs. The user confirmed PostgreSQL runs on hosted Supabase and media storage uses Cloudinary. Runtime connectivity, project configuration, and Cloudinary preset controls remain unverified.
- Invitation delivery: the exposed legacy auth helper now creates invitations through the authorized `create_referral_invitation` RPC; no app UI call site was found. Local source-contract/RPC mapping tests pass, but no hosted delivery or UI flow was exercised.

## Product areas

| Area | Discovered capabilities / entry points |
|---|---|
| Authentication and onboarding | Login, signup, invitation/referral code, email/WhatsApp verification, password recovery, setup, sports/roles selection, callback/session management; Google OAuth availability needs runtime/config validation. |
| Sports discovery | Sports selection, home feed/highlights, explore, search/filter, nearby venues, player directory and player profiles. |
| Teams and players | Create/manage teams, roster, invitations, join requests, team profile/posts/stats/ratings, player profiles and ratings, share team sheet. |
| Matches and challenges | Create/find matches, open challenges, challenge requests/details, match details/chat, lineups, results, ratings, fixtures, history, live scores. |
| Leagues and tournaments | League listing/standings, tournament discovery/creation/details/dashboard/management, brackets and calendar. |
| Social and communication | Posts, community feed, user profiles, chats, notifications, blocked users, content reporting, invitation delivery. Follow/unfollow needs explicit confirmation in UI and backend mapping. |
| Grounds and maps | Ground booking/availability/management, venue discovery, location selection, map/live-map components. |
| Account, admin, and monetization | Settings, achievements, verification, admin dashboard/reports, premium access/referral reward schema, theme selector. No rewarded-ad SDK surfaced in package dependencies; reward flow requires further validation. |

## Routed screen inventory

- `src/app/(tabs)/chats.tsx`
- `src/app/(tabs)/explore.tsx`
- `src/app/(tabs)/home.tsx`
- `src/app/(tabs)/post.tsx`
- `src/app/(tabs)/profile.tsx`
- `src/app/achievementsscreen.tsx`
- `src/app/admindashboardscreen.tsx`
- `src/app/adminreportsscreen.tsx`
- `src/app/appnotificationscreen.tsx`
- `src/app/appsettingsscreen.tsx`
- `src/app/asktoplayscreen.tsx`
- `src/app/auth/callback.tsx`
- `src/app/auth/enter-invitation-code.tsx`
- `src/app/auth/forgot-password.tsx`
- `src/app/auth/login.tsx`
- `src/app/auth/reset-password.tsx`
- `src/app/auth/send-invitation.tsx`
- `src/app/auth/signup.tsx`
- `src/app/auth/verify-email.tsx`
- `src/app/auth/verify-whatsapp.tsx`
- `src/app/blockedusersscreen.tsx`
- `src/app/bookgroundscreen.tsx`
- `src/app/bracketscreen.tsx`
- `src/app/calendarscreen.tsx`
- `src/app/challengedetailscreen.tsx`
- `src/app/chatslistscreen.tsx`
- `src/app/creatematchscreen.tsx`
- `src/app/createpostmodalscreen.tsx`
- `src/app/createteamscreen.tsx`
- `src/app/createtournamentscreen.tsx`
- `src/app/edituserprofilescreen.tsx`
- `src/app/findmatch.tsx`
- `src/app/findtournscreen.tsx`
- `src/app/findvenuescreen.tsx`
- `src/app/fixturesscreen.tsx`
- `src/app/groundavailabilitiescreen.tsx`
- `src/app/groundlocationsscreen.tsx`
- `src/app/index.tsx`
- `src/app/joinrequestsscreen.tsx`
- `src/app/leaderboardscreen.tsx`
- `src/app/leaguescreen.tsx`
- `src/app/leaguestandingsscreen.tsx`
- `src/app/lineupscreen.tsx`
- `src/app/livescorescreen.tsx`
- `src/app/locationselectscreen.tsx`
- `src/app/managechallengesscreen.tsx`
- `src/app/managegroundsscreen.tsx`
- `src/app/managematchscreen.tsx`
- `src/app/manageplayerscreen.tsx`
- `src/app/manageteamdetailsscreen.tsx`
- `src/app/manageteamscreen.tsx`
- `src/app/managetournamentsscreen.tsx`
- `src/app/mapviewscreen.tsx`
- `src/app/matchchatscreen.tsx`
- `src/app/matchdetailsscreen.tsx`
- `src/app/matchhistoryscreen.tsx`
- `src/app/matchratingscreen.tsx`
- `src/app/matchresultsubmitscreen.tsx`
- `src/app/mymatcheslistscreen.tsx`
- `src/app/myteamsscreen.tsx`
- `src/app/newchallengescreen.tsx`
- `src/app/onboardingscreen.tsx`
- `src/app/openchallengesscreen.tsx`
- `src/app/playerprofilescreen.tsx`
- `src/app/playersdirectoryscreen.tsx`
- `src/app/playersneededscreen.tsx`
- `src/app/postopenspotsscreen.tsx`
- `src/app/rateindividualplayersscreen.tsx`
- `src/app/reportcontentscreen.tsx`
- `src/app/resultsscreen.tsx`
- `src/app/reviewsscreen.tsx`
- `src/app/rolesselectscreen.tsx`
- `src/app/searchfiltersmodalscreen.tsx`
- `src/app/setnewpasswordscreen.tsx`
- `src/app/setupprofilescreen.tsx`
- `src/app/shareteamsheetscreen.tsx`
- `src/app/singleplayerprofilescreen.tsx`
- `src/app/smsverifyscreen.tsx`
- `src/app/splashscreen.tsx`
- `src/app/sportsselectscreen.tsx`
- `src/app/teamdetailedratingscreen.tsx`
- `src/app/teamdirectoryscreen.tsx`
- `src/app/teaminvitescreen.tsx`
- `src/app/teammanagementscreen.tsx`
- `src/app/teammatchesscreen.tsx`
- `src/app/teamplayerscreen.tsx`
- `src/app/teampostsfeedscreen.tsx`
- `src/app/teamprofiledetailscreen.tsx`
- `src/app/teamstatsscreen.tsx`
- `src/app/tournamentdashboardscreen.tsx`
- `src/app/tournamentdetailsscreen.tsx`
- `src/app/userprofilescreen.tsx`
- `src/app/verificationcodescreen.tsx`
- `src/app/verifyaccountscreen.tsx`

## Integrations and state

- Supabase: src/lib/supabase.ts, auth modules, RPC/query helpers, realtime, storage, notifications.
- Edge Functions: delete-account, export-account-data, send-invitation-code, send-push-notification, send-referral-invitation, send-whatsapp-otp, verify-whatsapp-otp, welcome-email, and shared WhatsApp utilities.
- State: auth/session provider, theme provider, caches, navigation hooks, unread-count/rate-limit hooks.
- Platforms: Expo app config declares Android and iOS identifiers/plugins. Native ndroid/ and ios/ directories are present.

## Verification status

Static discovery only. Route presence does not prove navigation reachability or behavior. See NSL_TEST_PLAN.md and NSL_QA_SUMMARY.md for executed checks and gaps.

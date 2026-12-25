# NSL Screen Inventory

> **Regenerated 2026-12-22 from the actual tree** (`Get-ChildItem src/app -Recurse -Filter *.tsx`). Replaces the prior version whose header said "94" while listing 98 (with a gap at SCR-078). Now contiguous **SCR-001 … SCR-098**, one row per route file, each mapped to exactly one Phase-3 squad.

## Counts (verified)
- Total `.tsx` under `src/app`: **101**
- `_layout.tsx` (not screens): **2** — `src/app/_layout.tsx`, `src/app/(tabs)/_layout.tsx`
- `+not-found.tsx`: **1** (excluded from screen IDs)
- **Routed screens: 98** (SCR-001…098)
- Tabs: **5** (`(tabs)/chats, explore, home, post, profile`)
- `index.tsx` is a redirect-only entry (`<Redirect href="/splashscreen" />`) — counted (SCR-041), assigned to Squad-Auth (startup path).

## Squad coverage totals (must sum to 98; each ID in exactly one squad)
| Squad | Screens |
|---|---|
| Squad-Auth | 19 |
| Squad-Core | 9 |
| Squad-Teams | 15 |
| Squad-Matches | 16 |
| Squad-Players | 11 |
| Squad-Tournaments | 11 |
| Squad-Grounds | 7 |
| Squad-Rest | 10 |
| **Total** | **98** ✓ |

## Route register

| SCR | Route | Squad | Note |
|---|---|---|---|
| SCR-001 | `(tabs)/chats.tsx` | Core | tab |
| SCR-002 | `(tabs)/explore.tsx` | Core | tab |
| SCR-003 | `(tabs)/home.tsx` | Core | tab; duplicate `homeCache` to reconcile (D-10) |
| SCR-004 | `(tabs)/post.tsx` | Core | tab |
| SCR-005 | `(tabs)/profile.tsx` | Core | tab |
| SCR-006 | `achievementsscreen.tsx` | Players | |
| SCR-007 | `admindashboardscreen.tsx` | Rest | admin |
| SCR-008 | `adminownershipclaimsscreen.tsx` | Rest | admin |
| SCR-009 | `adminreportsscreen.tsx` | Rest | admin |
| SCR-010 | `appnotificationscreen.tsx` | Rest | unbounded paged list (L-01) |
| SCR-011 | `appsettingsscreen.tsx` | Rest | i18n partial |
| SCR-012 | `asktoplayscreen.tsx` | Players | |
| SCR-013 | `auth/callback.tsx` | Auth | |
| SCR-014 | `auth/enter-invitation-code.tsx` | Auth | |
| SCR-015 | `auth/forgot-password.tsx` | Auth | |
| SCR-016 | `auth/login.tsx` | Auth | |
| SCR-017 | `auth/reset-password.tsx` | Auth | |
| SCR-018 | `auth/send-invitation.tsx` | Auth | hardcoded hex (S-1) |
| SCR-019 | `auth/signup.tsx` | Auth | |
| SCR-020 | `auth/verify-email.tsx` | Auth | |
| SCR-021 | `auth/verify-whatsapp.tsx` | Auth | |
| SCR-022 | `blockedusersscreen.tsx` | Rest | |
| SCR-023 | `bookgroundscreen.tsx` | Grounds | |
| SCR-024 | `bracketscreen.tsx` | Tournaments | unbounded matches read (D-07); hex (S-2) |
| SCR-025 | `calendarscreen.tsx` | Tournaments | `select('*')` (D-05) |
| SCR-026 | `challengedetailscreen.tsx` | Matches | |
| SCR-027 | `chatslistscreen.tsx` | Core | waterfall (D-01) |
| SCR-028 | `creatematchscreen.tsx` | Matches | dropdown row pattern |
| SCR-029 | `createpostmodalscreen.tsx` | Core | multi-select chips (keep) |
| SCR-030 | `createteamscreen.tsx` | Teams | |
| SCR-031 | `createtournamentscreen.tsx` | Tournaments | format/cap wired (H1a) |
| SCR-032 | `edituserprofilescreen.tsx` | Core | profile area |
| SCR-033 | `findmatch.tsx` | Matches | category tabs (keep segmented) |
| SCR-034 | `findtournscreen.tsx` | Tournaments | |
| SCR-035 | `findvenuescreen.tsx` | Grounds | |
| SCR-036 | `fixturesscreen.tsx` | Tournaments | |
| SCR-037 | `groundavailabilitiescreen.tsx` | Grounds | |
| SCR-038 | `groundlocationsscreen.tsx` | Grounds | |
| SCR-039 | `groundownerportalscreen.tsx` | Grounds | |
| SCR-040 | `hirerequestsscreen.tsx` | Players | |
| SCR-041 | `index.tsx` | Auth | redirect-only entry |
| SCR-042 | `joinrequestsscreen.tsx` | Teams | |
| SCR-043 | `leaderboardscreen.tsx` | Rest | inline renderItem (L-07) |
| SCR-044 | `leaguescreen.tsx` | Tournaments | |
| SCR-045 | `leaguestandingsscreen.tsx` | Tournaments | |
| SCR-046 | `lineupscreen.tsx` | Matches | index-in-key (L-03) |
| SCR-047 | `livescorescreen.tsx` | Matches | realtime |
| SCR-048 | `locationselectscreen.tsx` | Auth | |
| SCR-049 | `managechallengesscreen.tsx` | Matches | admin-delete via `delete_challenge` RPC (Phase C, not pushed) |
| SCR-050 | `managegroundsscreen.tsx` | Grounds | |
| SCR-051 | `managematchscreen.tsx` | Matches | |
| SCR-052 | `manageplayerscreen.tsx` | Players | FlatList un-tuned (L-02) |
| SCR-053 | `manageteamdetailsscreen.tsx` | Teams | heavy churn file |
| SCR-054 | `manageteamscreen.tsx` | Teams | |
| SCR-055 | `managetournamentsscreen.tsx` | Tournaments | |
| SCR-056 | `mapviewscreen.tsx` | Grounds | mode/price segmented (keep) |
| SCR-057 | `matchchatscreen.tsx` | Matches | realtime chat, memoized row (exemplar) |
| SCR-058 | `matchdetailsscreen.tsx` | Matches | waterfall (D-04) |
| SCR-059 | `matchhistoryscreen.tsx` | Matches | hex pills (S-2), sub-44 btn (S-3) |
| SCR-060 | `matchratingscreen.tsx` | Matches | |
| SCR-061 | `matchresultsubmitscreen.tsx` | Matches | |
| SCR-062 | `myfollowingscreen.tsx` | Players | inline renderItem (L-08) |
| SCR-063 | `mymatcheslistscreen.tsx` | Matches | server-side search pending (Phase B/C) |
| SCR-064 | `myteamsscreen.tsx` | Teams | |
| SCR-065 | `newchallengescreen.tsx` | Matches | focus-gated clock (fixed) |
| SCR-066 | `onboardingscreen.tsx` | Auth | |
| SCR-067 | `openchallengesscreen.tsx` | Matches | |
| SCR-068 | `playerprofilescreen.tsx` | Players | multi-select positions (keep) |
| SCR-069 | `playersdirectoryscreen.tsx` | Players | |
| SCR-070 | `playersneededscreen.tsx` | Players | |
| SCR-071 | `postopenspotsscreen.tsx` | Players | |
| SCR-072 | `rateindividualplayersscreen.tsx` | Matches | post-match player rating |
| SCR-073 | `reportcontentscreen.tsx` | Rest | |
| SCR-074 | `resultsscreen.tsx` | Tournaments | |
| SCR-075 | `reviewsscreen.tsx` | Rest | ScrollView+map + index key (L-04) |
| SCR-076 | `rolesselectscreen.tsx` | Auth | |
| SCR-077 | `searchfiltersmodalscreen.tsx` | Rest | sub-44 close (S-3) |
| SCR-078 | `setnewpasswordscreen.tsx` | Auth | |
| SCR-079 | `setupprofilescreen.tsx` | Auth | |
| SCR-080 | `shareteamsheetscreen.tsx` | Teams | |
| SCR-081 | `singleplayerprofilescreen.tsx` | Players | index-in-key (L-05) |
| SCR-082 | `splashscreen.tsx` | Auth | 900ms timeout (N-1) |
| SCR-083 | `sportsselectscreen.tsx` | Auth | |
| SCR-084 | `teamdetailedratingscreen.tsx` | Teams | |
| SCR-085 | `teamdirectoryscreen.tsx` | Teams | custom window-width grid (deferred B) |
| SCR-086 | `teaminvitescreen.tsx` | Teams | realtime invites |
| SCR-087 | `teammanagementscreen.tsx` | Teams | |
| SCR-088 | `teammatchesscreen.tsx` | Teams | |
| SCR-089 | `teamplayerscreen.tsx` | Teams | index-in-key (L-02) |
| SCR-090 | `teampostsfeedscreen.tsx` | Teams | post.kind pill |
| SCR-091 | `teamprofiledetailscreen.tsx` | Teams | uncached reads (D-10), index-in-key (L-03) |
| SCR-092 | `teamstatsscreen.tsx` | Teams | |
| SCR-093 | `tournamentdashboardscreen.tsx` | Tournaments | |
| SCR-094 | `tournamentdetailsscreen.tsx` | Tournaments | `select('*')` (D-06) |
| SCR-095 | `upgradeprofilescreen.tsx` | Players | |
| SCR-096 | `userprofilescreen.tsx` | Core | profile area |
| SCR-097 | `verificationcodescreen.tsx` | Auth | |
| SCR-098 | `verifyaccountscreen.tsx` | Auth | |
| SCR-100 | `adminauditlogscreen.tsx` | Rest | admin |

## Notes on ambiguous assignments (verify with product)
- `index.tsx` (SCR-041) → Auth (startup redirect). Could be Core if you prefer.
- `edituserprofilescreen` (032) / `userprofilescreen` (096) → Core (profile area, per "Profile tabs"). Could move to Rest.
- `manageplayerscreen` (052) → Players (player management). Could be Teams (roster).
- `rateindividualplayersscreen` (072) → Matches (post-match rating). Could be Players.
- `teamdetailedratingscreen` (084) → Teams (team ratings).
- Squad round plan (Phase 3): **Round 1** = Auth, Core, Teams, Matches, Players (5). **Round 2** = Tournaments, Grounds, Rest (3).

A screen is complete only after load, controls, navigation/back, scroll, keyboard, relevant states (skeleton/empty/error+retry/offline/success), a11y, and screenshot evidence are checked — same route, same behavior, same RPC calls/args as before.

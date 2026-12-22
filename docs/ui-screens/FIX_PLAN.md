# NSL — Per-Screen UI Fix Plan (targeted, no rewrites)

Derived from the deterministic scan. Each action is a **presentation-only** change; backend contract untouched. Verify flag-by-flag before editing (heuristic signals).

## 1. `appsettingsscreen.tsx` — POOR (score 6, 913 lines)
- Signals: no-design-system · Alert.alert×35 · ScrollView+map(list-risk) · list-without-empty
- Actions:
  - Switch to @/design-system components (Button/Card/Pill/Screen/EmptyState) instead of raw RN primitives
  - Replace 35 raw Alert.alert with a design-system confirm dialog/bottom-sheet (same actions/text)
  - Growable list: tune FlatList (keyExtractor/memo row) or keep ScrollView only if list is short/static (verify)
  - Add EmptyState for the list

## 2. `userprofilescreen.tsx` — POLISH (score 4, 1088 lines)
- Signals: Alert.alert×1 · ScrollView+map(list-risk) · list-without-empty
- Actions:
  - Replace 1 raw Alert.alert with a design-system confirm dialog/bottom-sheet (same actions/text)
  - Growable list: tune FlatList (keyExtractor/memo row) or keep ScrollView only if list is short/static (verify)
  - Add EmptyState for the list

## 3. `matchchatscreen.tsx` — POLISH (score 4, 1068 lines)
- Signals: no-design-system · Alert.alert×10 · list-without-empty
- Actions:
  - Switch to @/design-system components (Button/Card/Pill/Screen/EmptyState) instead of raw RN primitives
  - Replace 10 raw Alert.alert with a design-system confirm dialog/bottom-sheet (same actions/text)
  - Add EmptyState for the list

## 4. `manageteamdetailsscreen.tsx` — POLISH (score 4, 843 lines)
- Signals: Alert.alert×15 · ScrollView+map(list-risk) · list-without-empty
- Actions:
  - Replace 15 raw Alert.alert with a design-system confirm dialog/bottom-sheet (same actions/text)
  - Growable list: tune FlatList (keyExtractor/memo row) or keep ScrollView only if list is short/static (verify)
  - Add EmptyState for the list

## 5. `calendarscreen.tsx` — POLISH (score 4, 730 lines)
- Signals: Alert.alert×5 · ScrollView+map(list-risk) · list-without-empty
- Actions:
  - Replace 5 raw Alert.alert with a design-system confirm dialog/bottom-sheet (same actions/text)
  - Growable list: tune FlatList (keyExtractor/memo row) or keep ScrollView only if list is short/static (verify)
  - Add EmptyState for the list

## 6. `playerprofilescreen.tsx` — POLISH (score 4, 652 lines)
- Signals: Alert.alert×9 · ScrollView+map(list-risk) · list-without-empty
- Actions:
  - Replace 9 raw Alert.alert with a design-system confirm dialog/bottom-sheet (same actions/text)
  - Growable list: tune FlatList (keyExtractor/memo row) or keep ScrollView only if list is short/static (verify)
  - Add EmptyState for the list

## 7. `postopenspotsscreen.tsx` — POLISH (score 4, 577 lines)
- Signals: Alert.alert×4 · ScrollView+map(list-risk) · list-without-empty
- Actions:
  - Replace 4 raw Alert.alert with a design-system confirm dialog/bottom-sheet (same actions/text)
  - Growable list: tune FlatList (keyExtractor/memo row) or keep ScrollView only if list is short/static (verify)
  - Add EmptyState for the list

## 8. `edituserprofilescreen.tsx` — POLISH (score 4, 538 lines)
- Signals: Alert.alert×3 · ScrollView+map(list-risk) · list-without-empty
- Actions:
  - Replace 3 raw Alert.alert with a design-system confirm dialog/bottom-sheet (same actions/text)
  - Growable list: tune FlatList (keyExtractor/memo row) or keep ScrollView only if list is short/static (verify)
  - Add EmptyState for the list

## 9. `challengedetailscreen.tsx` — POLISH (score 4, 490 lines)
- Signals: Alert.alert×1 · ScrollView+map(list-risk) · list-without-empty
- Actions:
  - Replace 1 raw Alert.alert with a design-system confirm dialog/bottom-sheet (same actions/text)
  - Growable list: tune FlatList (keyExtractor/memo row) or keep ScrollView only if list is short/static (verify)
  - Add EmptyState for the list

## 10. `matchresultsubmitscreen.tsx` — POLISH (score 4, 483 lines)
- Signals: Alert.alert×3 · ScrollView+map(list-risk) · list-without-empty
- Actions:
  - Replace 3 raw Alert.alert with a design-system confirm dialog/bottom-sheet (same actions/text)
  - Growable list: tune FlatList (keyExtractor/memo row) or keep ScrollView only if list is short/static (verify)
  - Add EmptyState for the list

## 11. `createteamscreen.tsx` — POLISH (score 4, 451 lines)
- Signals: Alert.alert×7 · ScrollView+map(list-risk) · list-without-empty
- Actions:
  - Replace 7 raw Alert.alert with a design-system confirm dialog/bottom-sheet (same actions/text)
  - Growable list: tune FlatList (keyExtractor/memo row) or keep ScrollView only if list is short/static (verify)
  - Add EmptyState for the list

## 12. `singleplayerprofilescreen.tsx` — POLISH (score 4, 449 lines)
- Signals: Alert.alert×10 · ScrollView+map(list-risk) · list-without-empty
- Actions:
  - Replace 10 raw Alert.alert with a design-system confirm dialog/bottom-sheet (same actions/text)
  - Growable list: tune FlatList (keyExtractor/memo row) or keep ScrollView only if list is short/static (verify)
  - Add EmptyState for the list

## 13. `rateindividualplayersscreen.tsx` — POLISH (score 4, 368 lines)
- Signals: Alert.alert×2 · ScrollView+map(list-risk) · list-without-empty
- Actions:
  - Replace 2 raw Alert.alert with a design-system confirm dialog/bottom-sheet (same actions/text)
  - Growable list: tune FlatList (keyExtractor/memo row) or keep ScrollView only if list is short/static (verify)
  - Add EmptyState for the list

## 14. `asktoplayscreen.tsx` — POLISH (score 4, 340 lines)
- Signals: Alert.alert×1 · ScrollView+map(list-risk) · list-without-empty
- Actions:
  - Replace 1 raw Alert.alert with a design-system confirm dialog/bottom-sheet (same actions/text)
  - Growable list: tune FlatList (keyExtractor/memo row) or keep ScrollView only if list is short/static (verify)
  - Add EmptyState for the list

## 15. `matchratingscreen.tsx` — POLISH (score 4, 313 lines)
- Signals: Alert.alert×1 · ScrollView+map(list-risk) · list-without-empty
- Actions:
  - Replace 1 raw Alert.alert with a design-system confirm dialog/bottom-sheet (same actions/text)
  - Growable list: tune FlatList (keyExtractor/memo row) or keep ScrollView only if list is short/static (verify)
  - Add EmptyState for the list

## 16. `createpostmodalscreen.tsx` — POLISH (score 4, 217 lines)
- Signals: Alert.alert×7 · ScrollView+map(list-risk) · list-without-empty
- Actions:
  - Replace 7 raw Alert.alert with a design-system confirm dialog/bottom-sheet (same actions/text)
  - Growable list: tune FlatList (keyExtractor/memo row) or keep ScrollView only if list is short/static (verify)
  - Add EmptyState for the list

## 17. `auth/send-invitation.tsx` — POLISH (score 3, 1167 lines)
- Signals: Alert.alert×4 · ScrollView+map(list-risk)
- Actions:
  - Replace 4 raw Alert.alert with a design-system confirm dialog/bottom-sheet (same actions/text)
  - Growable list: tune FlatList (keyExtractor/memo row) or keep ScrollView only if list is short/static (verify)

## 18. `bookgroundscreen.tsx` — POLISH (score 3, 1047 lines)
- Signals: Alert.alert×7 · ScrollView+map(list-risk)
- Actions:
  - Replace 7 raw Alert.alert with a design-system confirm dialog/bottom-sheet (same actions/text)
  - Growable list: tune FlatList (keyExtractor/memo row) or keep ScrollView only if list is short/static (verify)

## 19. `matchdetailsscreen.tsx` — POLISH (score 3, 843 lines)
- Signals: Alert.alert×1 · ScrollView+map(list-risk)
- Actions:
  - Replace 1 raw Alert.alert with a design-system confirm dialog/bottom-sheet (same actions/text)
  - Growable list: tune FlatList (keyExtractor/memo row) or keep ScrollView only if list is short/static (verify)

## 20. `creatematchscreen.tsx` — POLISH (score 3, 713 lines)
- Signals: ScrollView+map(list-risk) · list-without-empty
- Actions:
  - Growable list: tune FlatList (keyExtractor/memo row) or keep ScrollView only if list is short/static (verify)
  - Add EmptyState for the list

## 21. `newchallengescreen.tsx` — POLISH (score 3, 710 lines)
- Signals: ScrollView+map(list-risk) · list-without-empty
- Actions:
  - Growable list: tune FlatList (keyExtractor/memo row) or keep ScrollView only if list is short/static (verify)
  - Add EmptyState for the list

## 22. `managegroundsscreen.tsx` — POLISH (score 3, 702 lines)
- Signals: Alert.alert×1 · ScrollView+map(list-risk)
- Actions:
  - Replace 1 raw Alert.alert with a design-system confirm dialog/bottom-sheet (same actions/text)
  - Growable list: tune FlatList (keyExtractor/memo row) or keep ScrollView only if list is short/static (verify)

## 23. `matchhistoryscreen.tsx` — POLISH (score 3, 656 lines)
- Signals: ScrollView+map(list-risk) · list-without-empty
- Actions:
  - Growable list: tune FlatList (keyExtractor/memo row) or keep ScrollView only if list is short/static (verify)
  - Add EmptyState for the list

## 24. `tournamentdetailsscreen.tsx` — POLISH (score 3, 606 lines)
- Signals: Alert.alert×12 · ScrollView+map(list-risk)
- Actions:
  - Replace 12 raw Alert.alert with a design-system confirm dialog/bottom-sheet (same actions/text)
  - Growable list: tune FlatList (keyExtractor/memo row) or keep ScrollView only if list is short/static (verify)

## 25. `managematchscreen.tsx` — POLISH (score 3, 510 lines)
- Signals: Alert.alert×3 · ScrollView+map(list-risk)
- Actions:
  - Replace 3 raw Alert.alert with a design-system confirm dialog/bottom-sheet (same actions/text)
  - Growable list: tune FlatList (keyExtractor/memo row) or keep ScrollView only if list is short/static (verify)

## 26. `lineupscreen.tsx` — POLISH (score 3, 493 lines)
- Signals: Alert.alert×3 · ScrollView+map(list-risk)
- Actions:
  - Replace 3 raw Alert.alert with a design-system confirm dialog/bottom-sheet (same actions/text)
  - Growable list: tune FlatList (keyExtractor/memo row) or keep ScrollView only if list is short/static (verify)

## 27. `shareteamsheetscreen.tsx` — POLISH (score 3, 471 lines)
- Signals: ScrollView+map(list-risk) · list-without-empty
- Actions:
  - Growable list: tune FlatList (keyExtractor/memo row) or keep ScrollView only if list is short/static (verify)
  - Add EmptyState for the list

## 28. `createtournamentscreen.tsx` — POLISH (score 3, 410 lines)
- Signals: ScrollView+map(list-risk) · list-without-empty
- Actions:
  - Growable list: tune FlatList (keyExtractor/memo row) or keep ScrollView only if list is short/static (verify)
  - Add EmptyState for the list

## 29. `managetournamentsscreen.tsx` — POLISH (score 3, 401 lines)
- Signals: Alert.alert×5 · ScrollView+map(list-risk)
- Actions:
  - Replace 5 raw Alert.alert with a design-system confirm dialog/bottom-sheet (same actions/text)
  - Growable list: tune FlatList (keyExtractor/memo row) or keep ScrollView only if list is short/static (verify)

## 30. `manageteamscreen.tsx` — POLISH (score 3, 380 lines)
- Signals: Alert.alert×2 · ScrollView+map(list-risk)
- Actions:
  - Replace 2 raw Alert.alert with a design-system confirm dialog/bottom-sheet (same actions/text)
  - Growable list: tune FlatList (keyExtractor/memo row) or keep ScrollView only if list is short/static (verify)

## 31. `findmatch.tsx` — POLISH (score 3, 375 lines)
- Signals: no-loading · list-without-empty · no-error-handling
- Actions:
  - Add loading state (Skeleton/ActivityIndicator) if this screen fetches data
  - Add EmptyState for the list
  - Add error state + Retry (currently no catch/ErrorState)

## 32. `joinrequestsscreen.tsx` — POLISH (score 3, 375 lines)
- Signals: Alert.alert×1 · ScrollView+map(list-risk)
- Actions:
  - Replace 1 raw Alert.alert with a design-system confirm dialog/bottom-sheet (same actions/text)
  - Growable list: tune FlatList (keyExtractor/memo row) or keep ScrollView only if list is short/static (verify)

## 33. `managechallengesscreen.tsx` — POLISH (score 3, 348 lines)
- Signals: Alert.alert×1 · ScrollView+map(list-risk)
- Actions:
  - Replace 1 raw Alert.alert with a design-system confirm dialog/bottom-sheet (same actions/text)
  - Growable list: tune FlatList (keyExtractor/memo row) or keep ScrollView only if list is short/static (verify)

## 34. `teammanagementscreen.tsx` — POLISH (score 3, 330 lines)
- Signals: ScrollView+map(list-risk) · list-without-empty
- Actions:
  - Growable list: tune FlatList (keyExtractor/memo row) or keep ScrollView only if list is short/static (verify)
  - Add EmptyState for the list

## 35. `teamstatsscreen.tsx` — POLISH (score 3, 322 lines)
- Signals: ScrollView+map(list-risk) · list-without-empty
- Actions:
  - Growable list: tune FlatList (keyExtractor/memo row) or keep ScrollView only if list is short/static (verify)
  - Add EmptyState for the list

## 36. `tournamentdashboardscreen.tsx` — POLISH (score 3, 320 lines)
- Signals: ScrollView+map(list-risk) · list-without-empty
- Actions:
  - Growable list: tune FlatList (keyExtractor/memo row) or keep ScrollView only if list is short/static (verify)
  - Add EmptyState for the list

## 37. `splashscreen.tsx` — POLISH (score 3, 238 lines)
- Signals: no-design-system · no-error-handling
- Actions:
  - Switch to @/design-system components (Button/Card/Pill/Screen/EmptyState) instead of raw RN primitives
  - Add error state + Retry (currently no catch/ErrorState)

## 38. `sportsselectscreen.tsx` — POLISH (score 3, 200 lines)
- Signals: ScrollView+map(list-risk) · list-without-empty
- Actions:
  - Growable list: tune FlatList (keyExtractor/memo row) or keep ScrollView only if list is short/static (verify)
  - Add EmptyState for the list

## 39. `admindashboardscreen.tsx` — POLISH (score 3, 178 lines)
- Signals: ScrollView+map(list-risk) · list-without-empty
- Actions:
  - Growable list: tune FlatList (keyExtractor/memo row) or keep ScrollView only if list is short/static (verify)
  - Add EmptyState for the list

---

## OK screens (score <3, no action needed): 53

`teaminvitescreen.tsx`, `teamprofiledetailscreen.tsx`, `bracketscreen.tsx`, `playersneededscreen.tsx`, `teamdetailedratingscreen.tsx`, `myteamsscreen.tsx`, `searchfiltersmodalscreen.tsx`, `mymatcheslistscreen.tsx`, `auth/callback.tsx`, `playersdirectoryscreen.tsx`, `openchallengesscreen.tsx`, `upgradeprofilescreen.tsx`, `chatslistscreen.tsx`, `onboardingscreen.tsx`, `reviewsscreen.tsx`, `achievementsscreen.tsx`, `verificationcodescreen.tsx`, `mapviewscreen.tsx`, `(tabs)/home.tsx`, `groundownerportalscreen.tsx`, `adminreportsscreen.tsx`, `teampostsfeedscreen.tsx`, `myfollowingscreen.tsx`, `manageplayerscreen.tsx`, `locationselectscreen.tsx`, `(tabs)/explore.tsx`, `auth/login.tsx`, `auth/signup.tsx`, `livescorescreen.tsx`, `hirerequestsscreen.tsx`, `auth/verify-email.tsx`, `setnewpasswordscreen.tsx`, `auth/verify-whatsapp.tsx`, `auth/enter-invitation-code.tsx`, `appnotificationscreen.tsx`, `verifyaccountscreen.tsx`, `auth/forgot-password.tsx`, `blockedusersscreen.tsx`, `reportcontentscreen.tsx`, `groundavailabilitiescreen.tsx`, `groundlocationsscreen.tsx`, `findvenuescreen.tsx`, `leaderboardscreen.tsx`, `resultsscreen.tsx`, `teammatchesscreen.tsx`, `teamdirectoryscreen.tsx`, `teamplayerscreen.tsx`, `findtournscreen.tsx`, `fixturesscreen.tsx`, `adminownershipclaimsscreen.tsx`, `leaguestandingsscreen.tsx`, `leaguescreen.tsx`, `setupprofilescreen.tsx`

## WRAPPER screens (skip — redirect/re-export, no own UI)

`rolesselectscreen.tsx`, `auth/reset-password.tsx`, `(tabs)/post.tsx`, `index.tsx`, `(tabs)/chats.tsx`, `(tabs)/profile.tsx`

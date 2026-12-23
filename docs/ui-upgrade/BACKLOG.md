# NSL UI Upgrade — BACKLOG (persistent, evidence-based)

Created 2026-12-22 by orchestrator (this session). **Why this file exists:** the
"BUG-011…024" list referenced in chat exists ONLY in another orchestrator session's
context — it is defined nowhere on disk (repo has only BUG-001…010 in
`CHANGELOG_ENGINEERING.md`). This file is the single persistent source of truth;
every item was **individually re-verified against current code today** by 5 parallel
read-only verifiers. `BL-*` IDs are canonical from now on.

Status legend: OPEN · FIXED · FALSE-POSITIVE · INHERENT (accept) · UNCERTAIN (file was
being concurrently edited at verify time — re-check before acting).

---

## A. Release infrastructure (verifier: Sentry/CI)

| ID | Claim | Status | Evidence | Action | Effort |
|---|---|---|---|---|---|
| BL-RI-01 | "Crash reporting/Sentry not implemented" | **FALSE-POSITIVE** | `src/lib/reporting.ts` (266 ln): global web `error`/`unhandledrejection` + RN `ErrorUtils.setGlobalHandler` (:161-191), breadcrumbs, user ctx, Sentry-compatible `sendToSentry()` (:193-255). Wired: `_layout.tsx:365`, `auth-session.tsx:37,61`, both ErrorBoundaries, `errors.ts:58`. Tests exist. | Only: set `EXPO_PUBLIC_SENTRY_DSN` (blank in `.env.example:69`) + verify live delivery. Fix stale wording in `TODO.md:24` / `PRODUCTION_READINESS.md:58`. | S |
| BL-RI-02 | CI = validate-only, no build/deploy/release automation | OPEN | `.github/workflows/ci.yml`: typecheck/schema/jest/lint only. `push-outbox.yml` is a cron, not deploy. `eas.json` `submit.production: {}` empty. | Add EAS build/submit workflow; populate submit block. | M |
| BL-RI-03 | No store-signing profile | OPEN | `eas.json` production build: no `credentialsSource`/`googleServiceAccount`/provisioning. | Configure signing creds + profile. | M |
| BL-RI-04 | Rollback procedure undocumented | OPEN | Only to-do mentions (`PRODUCTION_READINESS.md:58,74`, `PROJECT_STATUS.md:187`); no runbook file. | Write `docs/ROLLBACK.md` (DB revert + EAS rollback + flag disable). | S |
| BL-RI-05 | Store metadata missing | OPEN | No play/app store listing metadata anywhere; icons/splash ARE configured (`app.json:8-54`). | Add listing copy/screenshots/locales. | S |

## B. Data / network (verifier: N+1/cache)

Current adoption: **22 `cachedRpc` vs 211 direct `.rpc` = 9.4 %** (was ~6 %).

| ID | Claim | Status | Evidence | Action | Effort |
|---|---|---|---|---|---|
| BL-DN-01 | cachedRpc adoption low | OPEN | Top-15 hot uncached repeatable reads: `(tabs)/home` ×4 (152-155) **[UNCERTAIN]**, `leaderboardscreen:151-154`, `teamprofiledetailscreen:212-213`, `singleplayerprofilescreen:75`, `matchdetailsscreen:136-137`, `myteamsscreen:128`, `bracketscreen:242`. | Route through `cachedRpc` (names/args unchanged); EXCLUDE follow/vote-dependent reads (staleness): `get_follow_stats`, `get_team_follow_stats`, `get_favorite_vote_summary`. | M |
| BL-DN-02 | chatslist waterfall (D-01) | **FIXED** | `chatslistscreen.tsx:56-70,98-162` split focus effects + `usePaginatedList`. | none | — |
| BL-DN-03 | nearby waterfall (D-02) | **FIXED** | `nearby.ts:161-164` `Promise.all` + `queryWithCache`. | none | — |
| BL-DN-04 | home chained `team_stats` (D-03) | INHERENT | `home.tsx:198` after parallel batch; id-dependent. **[UNCERTAIN]** | accept. | — |
| BL-DN-05 | matchdetails chained admin query (D-04) | INHERENT (low) | `matchdetailsscreen.tsx:214` after 128-138; id-dependent. | accept / low prio. | — |
| BL-DN-06 | calendar `select('*')` (D-05) | OPEN | `calendarscreen.tsx:267`. | project columns. | S |
| BL-DN-07 | tournament `leagues select('*')` (D-06) | OPEN | `tournamentdetailsscreen.tsx:153` (maybeSingle, low vol). | project columns. | S |
| BL-DN-08 | getImageUrl per-row = N+1 (D-09) | **FALSE-POSITIVE** | `storage.ts:244-249` sync URL builder, zero network. | keep de-flagged. | — |
| BL-DN-09 | `select('*',{head:true})` over-fetch (D-11) | **FALSE-POSITIVE** | 7 sites, all count-only. | keep de-flagged. | — |
| BL-DN-10 | **NEW: real write-side N+1** `rate_player` loop | OPEN | `rateindividualplayersscreen.tsx:183-200` sequential `await rpc('rate_player')` per player. | `Promise.all` (bounded) or batch RPC — batch RPC = backend change, needs go-ahead; parallelize client-side only for now. | S |
| BL-DN-11 | **NEW: real write-side N+1** `invite_by_phone` loop | OPEN | `teaminvitescreen.tsx:529-533` sequential per phone (cap 20). | parallelize client-side (bounded concurrency 4-5). | S |
| BL-DN-12 | home odd `return` in `if(isFresh)` (D-08) | OPEN **[UNCERTAIN]** | `home.tsx:125,132`. | confirm intent, then fix. | S |

## C. Type safety (verifier: any-types)

~105 unique lines with any-escapes in `src/` (`: any` 31, `as any` 60, `<any>` 22, `any[]` 13, `@ts-ignore` 3). Not diffuse: 5 files ≈ 58 %.

| ID | Fix | Status | Evidence | Action | Effort |
|---|---|---|---|---|---|
| BL-TS-01 | `cachedRpc<T = any>` default defeats typing | OPEN | `queries.ts:57`; only 1/36 callers pass T. | drop default, type all callers; add `MatchRow/LeagueRow/ChallengeRow/TeamRow/PlayerRow`. | M |
| BL-TS-02 | 4 untyped `rpc.ts` functions | OPEN | `getTeamProfileRpc`, `getTeamSquadRpc`, `listMyTeamsRpc`, `exportMyAccountDataRpc`. | type returns. | S |
| BL-TS-03 | `nearby.ts` `NearbyResult<any>` | OPEN | 13 sites in `nearby.ts` + explore/home consumers. | domain types. | M |
| BL-TS-04 | Expo Router `Href` friction (`router.push(… as any)`) | OPEN | ~25 sites; `use-app-navigation.ts` ×10, `matchdetailsscreen` ×12. | centralize via typed navigation helper. | M |
| BL-TS-05 | `Ionicons name={string as any}` | OPEN | 11 sites. | `IconName` union or wrapper. | S |
| BL-TS-06 | Supabase generated `Database` types | OPEN | ~15 `.from()` untyped-row sites. | `supabase gen types` + client generic. | L |
| BL-TS-07 | `auth.ts` `user: any; session: any` | OPEN | `auth.ts:20,21`. | use `User`/`Session` from supabase-js. | S |
| BL-TS-08 | Adopt `no-explicit-any` as **warn** | OPEN (decision) | not in `eslint-config-expo`; would add ~105 warnings, 0 errors. | add warn rule now (exclude `declarations.d.ts`), promote to error at 0. | S |

## D. Lists / rendering (verifier: lists)

Adoption: **VirtualizedList used by 1 screen** (sportsselect) vs 34 raw-FlatList files; `MemoListRow` unused; 32 inline `renderItem`; `React.memo` rows still 1 (`matchchatscreen:78`).

| ID | Finding | Status | Evidence | Action | Effort |
|---|---|---|---|---|---|
| BL-LS-01 | appnotifications unbounded + inline row (L-01) | OPEN | `appnotificationscreen.tsx:176,192`. | `VirtualizedList` + memo row. Highest value. | M |
| BL-LS-02 | teamplayers index-in-key (L-02) | OPEN | `teamplayerscreen.tsx:233`. | key = `user_id ?? id`. Quick win. | S |
| BL-LS-03 | lineup + teamprofiledetails index-in-key (L-03) | OPEN | `lineupscreen.tsx:455`, `teamprofiledetailscreen.tsx:641`. | drop `-index`. Quick win. | S |
| BL-LS-04 | reviews index-key + unmemoized filter (L-04) | OPEN | `reviewsscreen.tsx:227,121`. | stable key + `useMemo`. Quick win. | S |
| BL-LS-05 | singleplayerprofile index-in-key (L-05) | OPEN | `singleplayerprofilescreen.tsx:365`. | drop `-index`. Quick win. | S |
| BL-LS-06 | CommunityFeed cards unmemoized (L-06) | OPEN **[UNCERTAIN]** | 0 memo, 16 maps, 11 date-fmts. | memo cards + stable handlers (after external session settles). | L |
| BL-LS-07 | leaderboards inline renderItem ×3 (L-07) | OPEN | `leaderboardscreen.tsx:338,384,430`. | `VirtualizedList`. | M |
| BL-LS-08 | myfollowings/hirerequests/teampostsfeed/findmatch inline rows (L-08) | OPEN | `myfollowingscreen.tsx:275,328`; `hirerequestsscreen.tsx:195`; `teampostsfeedscreen.tsx:376`; `findmatch.tsx:252`. | `VirtualizedList`. | M |
| BL-LS-09 | ScrollView+map growable grids (L-09) | OPEN **[some UNCERTAIN]** | `matchhistoryscreen`, `postopenspotsscreen`, `resultsscreen`, `openchallengesscreen`, `reviewsscreen:226`, `bracketscreen:489-573`. | virtualize if unbounded; else memo rows. | M |
| BL-LS-10 | inline style objects in rows (L-10) | OPEN | e.g. `appnotificationscreen:178`. | hoist to StyleSheet/theme. | S |
| BL-LS-11 | MemoListRow exists but unused (L-11) | PARTIAL | wrapper solid (`VirtualizedList.tsx:65`). | consumed via squad migrations. | — |

## E. a11y / style (verifier: style_a11y)

Foundation ≥44pt fixes **CONFIRMED landed**: `Button.tsx:96-103`, `Chip.tsx:33,178`, `Form.tsx:45,271-272`, `IconButton.tsx:79-80`, `control` token `colors.ts:385-391`.

| ID | Finding | Status | Evidence | Action | Effort |
|---|---|---|---|---|---|
| BL-AA-01 | Button/Chip/Segmented <44pt | **FIXED** | see above. | — | — |
| BL-AA-02 | `width:160` hardcode vs `control.selectRowWidth` (used 0×) | OPEN | 32 occurrences. | token adoption in squads. | M |
| BL-AA-03 | Raw TouchableOpacity volume | OPEN | 482 open tags (excl. migrated). | per-screen migration (Phase-3 squads). | L |
| BL-AA-04 | Screens with ZERO accessibilityRole | OPEN | 23 files (~19 real screens). Worst unroled: matchchat 16 **[UNCERTAIN]**, userprofile 15 **[UNCERTAIN]**, calendar 13, managegrounds 10. | squad passes; list in §G. | L |
| BL-AA-05 | `numberOfLines={1}` Nepali truncation | OPEN | 104 occurrences. | 2-line/minHeight per screen. | M |
| BL-AA-06 | Select option rows missing `accessibilityRole="button"` | OPEN (shared) | `Select.tsx:202`. | orchestrator shared fix. | S |
| BL-AA-07 | Select overlay hardcoded rgba | OPEN (shared) | `Select.tsx:260`. | use `colors.scrim`. | S |
| BL-AA-08 | Screen hardcoded hex | OPEN | 35 total; `GlobalErrorBoundary.tsx` 12, `ThemeSelector.tsx` 4. | tokenize. | S |
| BL-AA-09 | StatusPill adoption zero | OPEN | 0 app files. | replace matchhistory/bracket pills in squads. | M |

## F. Collision-caused regressions (two-orchestrator risk — REALIZED)

| ID | Item | Status | Evidence | Action |
|---|---|---|---|---|
| BL-COL-01 | `send-invitation.tsx` clobbered by external session | **FIXED (re-landed 13:06Z, verified tsc 0 / jest 503)** | was 03:11Z: `tc.*`=119, TP=19, VL=0. Now: tc=0, TP=0, VL=2, hex=0, roles=6; lists on `VirtualizedList`, timers ref'd+cleared. | watch mtime; re-scan before quoting stable. |
| BL-COL-02 | `verify-email.tsx` clobbered | **FIXED (re-landed 13:06Z)** | was 03:12Z: TP=7, tc=12. Now: tc=0, TP=0, hex=0, roles=4. | same. |
| BL-COL-03 | Auth report overstated | FIXED-DOC | `squads/AUTH.md` claimed verified-stable; external writes at 03:07-03:12Z post-dated my check. | corrected; new rule: re-verify markers immediately before quoting "done". |

**Rule adopted:** no "done/stable" claim older than the newest mtime on the same files;
dirty-scan (mtime <60 min = held) before EVERY squad dispatch; external-held files DEFERRED.

## G. Prioritized next-screens list (merged from lists + a11y verifiers)

Stable now (safe to dispatch): calendarscreen, managegroundsscreen, appsettingsscreen,
playerprofilescreen, matchratingscreen, challengedetailscreen, teamdirectoryscreen,
teaminvitescreen, achievementsscreen, leaderboardscreen, appnotificationscreen,
reviewsscreen, myfollowingscreen, teampostsfeedscreen, teamplayerscreen.
External-held (<1h at verify): `(tabs)/home`, `userprofilescreen`, `matchchatscreen`,
`matchhistoryscreen`, `mymatcheslistscreen`, `managechallengesscreen`, `livescorescreen`,
`shareteamsheetscreen`, `CommunityFeedScreen`, `PostCommentsModal`, `_layout.tsx`,
`ui/ActionSheet.tsx`, `ui/index.ts` — **re-scan before dispatch**.

## H. Open decisions (user go-ahead needed)

1. `@testing-library/react-native` for screen render tests (QA-06) — new dep.
2. PERF-07 / referral dashboard `cachedRpc` + `invalidateRpc` follow-up.
3. BL-TS-08 lint warn rule adoption now?
4. Batch-RPC backend changes for BL-DN-10/11 (currently client-side parallelize only — backend untouched per standing rule).

# UI Upgrade — OWNERSHIP (Phase 3, Round 1)

Mode: **sequential, in-tree** (NOT parallel worktrees). Why: the working tree is
actively edited by concurrent sessions (30+ screen files `M`), and my Phase-1
foundation is uncommitted — a worktree from HEAD would lose both. Parallel in-tree
squads also poison each other's mid-edit `tsc`/lint gate. So: one squad at a time,
re-verify disk state + run tsc/eslint/jest + the 4 reviewers after EACH, before the next.

**Shared files are READ-ONLY for all squads** (`src/theme/**`, `src/components/ui/**`,
`src/design-system/**`, `src/lib/{queries,query-cache,list-perf,realtime-*,storage,supabase,rpc}.ts`,
`src/hooks/{use-network-status,use-realtime-channel}.ts`, `package.json`, `app.json`,
`app.config.js`, configs, any `_layout.tsx`). Squads request shared changes via
`SHARED_CHANGE_REQUESTS.md` — never edit them.

**Dirty-file rule:** if a target screen file is currently `M` in `git status` (owned by a
concurrent session), the squad SKIPS it and lists it as DEFERRED. Orchestrator re-runs a
pass on deferred files once the tree settles.

## Round 1 squads (file-path ownership; SCR IDs per `docs/SCREEN_INVENTORY.md`)

### Squad-Auth (19 IDs; running first)
OWN (clean): `src/app/auth/{callback,enter-invitation-code,forgot-password,login,reset-password,send-invitation,signup,verify-email,verify-whatsapp}.tsx`,
`src/app/{locationselectscreen,onboardingscreen,rolesselectscreen,setnewpasswordscreen,setupprofilescreen,sportsselectscreen,verificationcodescreen,verifyaccountscreen}.tsx`
DEFER (dirty M): `src/app/splashscreen.tsx` (SCR-082). SKIP: `src/app/index.tsx` (SCR-041, redirect-only, no change).

### Squad-Core (9) — queued
OWN: `src/app/(tabs)/{chats,explore,home,post,profile}.tsx`, `src/app/{chatslistscreen,createpostmodalscreen,edituserprofilescreen,userprofilescreen}.tsx`. Dirty check before start.

### Squad-Teams (15) — queued
OWN: `src/app/{createteamscreen,joinrequestsscreen,myteamsscreen,shareteamsheetscreen,teamdetailedratingscreen,teamdirectoryscreen,teaminvitescreen,teammanagementscreen,teammatchesscreen,teamplayerscreen,teampostsfeedscreen,teamprofiledetailscreen,teamstatsscreen,manageteamscreen,manageteamdetailsscreen}.tsx`
DEFER candidates (currently M): createteam, manageteamdetailsscreen, manageteamscreen, teamdirectory, teammatches.

### Squad-Matches (16) — queued (heaviest concurrency)
OWN: `src/app/{challengedetailscreen,creatematchscreen,findmatch,livescorescreen,managechallengesscreen,managematchscreen,matchchatscreen,matchdetailsscreen,matchhistoryscreen,matchratingscreen,matchresultsubmitscreen,mymatcheslistscreen,newchallengescreen,openchallengesscreen,rateindividualplayerscreen}.tsx`
DEFER candidates (currently M): challengedetail, creatematch, livescore, managechallenges, matchchat, matchdetails, matchhistory, newchallenges, openchallenges.

### Squad-Players (11) — queued
OWN: `src/app/{achievementsscreen,asktoplayscreen,hirerequestsscreen,manageplayerscreen,myfollowingscreen,playerprofilescreen,playersdirectoryscreen,playersneededscreen,postopenspotscreen,singleplayerprofilescreen,upgradeprofilescreen}.tsx`
DEFER candidate (currently M): playersdirectory.

## Definition of Done (every migrated screen, per addendum Phase 3)
1. design-system components + tokens only (no hardcoded hex/magic numbers) — use `@/components/ui` + `useThemeColors` + `control`/ramps.
2. lists via `VirtualizedList`/`MemoListRow` (stable id keys, memoized rows, pagination if growable).
3. data via shared layer (`cachedRpc` for repeatable reads; no new waterfalls; no N+1).
4. images via `CachedImage`/`Avatar` (fixed sizes).
5. states: skeleton, empty, error+retry, offline, success.
6. no request waterfalls; report requests-on-open count.
7. no leaked listeners/timers/realtime (use `useRealtimeChannel` where realtime; else keep existing teardown).
8. forms: validation, correct keyboard, double-submit protection, keyboard avoidance, safe areas.
9. a11y: `accessibilityRole`/labels, ≥44 touch targets (`IconButton` for icon-only), contrast, `ConfirmDialog`/`StatusPill` where relevant.
10. **Same route, same behavior, same RPC names/args/schemas as before.** No backend changes.

## Report format (every squad)
files changed · screens done · deferred-dirty files + why · requests-on-open before/after ·
list component before/after · states added (skeleton/empty/error/offline/success) ·
shared-change requests raised · skipped + why · evidence (file:line) · tsc/eslint result.

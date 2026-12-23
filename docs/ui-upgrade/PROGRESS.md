# UI Upgrade — PROGRESS (orchestrator running log; updated after every merge)

> ⚠️ Tree is edited by concurrent sessions. Re-verify disk state before each edit. Baselines below are point-in-time.

## Phase 0 — Baseline audit — ✅ COMPLETE (approved)
5 read-only auditors → `audit/*.md`, merged into `00_BASELINE.md`. Totals: **0 P0 · 12 P1 · ~43 P2 · 4 P3**. No source changed.

## Phase 1 — Foundation — ✅ COMPLETE (contract LOCKED, orchestrator re-verified)
> **Orchestrator re-check (2026-12-22, this turn):** Phase 1 was found **already executed on disk** by a concurrent session against the drafted contract. Foundation agents were **NOT re-dispatched** (would clobber verified work). Independently confirmed: all deliverable files exist (`design-system/index.ts`, `ui/IconButton.tsx`, `ui/StatusPill.tsx`, `ui/VirtualizedList.tsx`+`MemoListRow`, `hooks/use-realtime-channel.ts`, `hooks/use-network-status.ts`, `lib/{realtime-manager,prefetch,optimistic}.ts`, `control` token in `colors.ts`), barrels wired, and gate re-run: **tsc 0 · jest 503/45 suites pass**. `CONTRACTS.md` flipped DRAFT→**LOCKED** with §9 resolutions recorded (§10).
Inputs found on disk: `CONTRACTS.md`, `BUDGETS.md`. Resolved §9/§10 open decisions on the docs' **recommended defaults**. Ran the 4 foundation agents **sequentially in merge order** (not parallel worktrees) — the tree is dirty from concurrent sessions and later agents build on earlier real output; ran tsc+eslint+jest + Reviewer-Foundation after EACH. Each agent stayed inside its ownership.

| Agent | Owned paths | Delivered (all additive) | Gate after merge | Reviewer |
|---|---|---|---|---|
| DesignSystem | `src/theme/colors.ts`, `src/components/ui/**`, new `src/design-system/index.ts` | `control` token, `radii.sm2/md2`, `fontSize.note`, `IconButton`, `StatusPill`, a11y deltas (Button/Chip/Select/Card/Avatar), facade | tsc 0 · eslint 0 · jest 475 | ✅ PASS |
| DataLayer | `src/lib/{query-cache,queries,session-caches}.ts`, new `use-network-status.ts`/`prefetch.ts`/`optimistic.ts` | `useNetworkStatus`, prefetch, `optimisticCall`, opt-in cache persistence (OFF), `rpcCacheKey` | tsc 0 · eslint 0 · jest 486 | ✅ PASS |
| ListsImages | `src/lib/list-perf.ts`, new `VirtualizedList.tsx`, barrel | `VirtualizedList`+`MemoListRow`, `getItemLayout`, `buildKeyExtractor` | tsc 0 · eslint 0 · jest 492 | ✅ PASS |
| Realtime | new `realtime-manager.ts`/`use-realtime-channel.ts` | refcounted shared-channel manager + focus-gated `useRealtimeChannel` (guaranteed cleanup) | tsc 0 · eslint 0 · jest 503 | ✅ PASS |

**Final Phase-1 gate (repo-wide):** `npx tsc --noEmit` = 0 · `npx eslint .` = 0 errors / 67 warnings · `npx jest --runInBand` = **503 pass / 45 suites**. Baseline was 475/39 → **+28 tests, 0 regressions.**

### Decisions locked (recommended defaults)
- Kit stays at `src/components/ui` + thin `src/design-system` facade (no 90-file move).
- Off-scale: **added tokens** (`fontSize.note`, `radii.sm2/md2`) rather than codemod 900+ sites.
- Cache: **keep+extend `query-cache`** (no TanStack). **No new dependencies.**
- Lists: **tuned FlatList wrapper** (no FlashList).
- `realtime-service.ts` left intact; squads adopt `useRealtimeChannel` in Phase 3.

### Orchestrator-pending (NOT done — risky / need explicit go-ahead)
- **`getThumbUrl`** shared change (`storage.ts`) — raised by ListsImages, OPEN, non-blocking. `storage.ts` is concurrently edited → apply carefully before Phase 3 image work.
- **Native `asyncRoutes`** — kept OFF (needs device smoke test).
- **Dep prune** (`ts-jest`/`expo-symbols`/`expo-system-ui`; verify `expo-font`/`@expo/ngrok`) — not done.
- **`reactCompiler`** — left OFF.
- **navigationHistory** (37 raw pushes) — treated best-effort → Phase 3 cleanup, not a hard gate.

## Phase 3 — Screen squads — ROUND 1 IN PROGRESS
`SCREEN_INVENTORY.md` reconciled (contiguous SCR-001…098, one squad each, sums 98 ✓). Mode: **sequential in-tree, squad-by-squad** (concurrent sessions actively editing; parallel agents only within disjoint file sets). Dirty-file rule: files held by other sessions are DEFERRED.

### Round 1 status
| Squad | Screens | Reviewers | Gate | Status |
|---|---|---|---|---|
| Squad-Auth | 17 migrated (2 compliant redirects skipped) | Contract FAIL→fixed · Perf PASS · UX FAIL→fixed · QA PASS | tsc 0 · eslint 0/65 · jest 503/45 | ✅ CLOSED — `squads/AUTH.md` |
| Squad-Core | 4 migrated + 3 wrappers n/a + 2 deferred | Contract PASS · Perf PASS · UX PASS · QA PASS (self-verified on disk) | tsc 0 · eslint 0e/65w · jest 503/45 | ✅ CLOSED — `squads/CORE.md` |
| Squad-Teams | 13 migrated + 2 deferred | Contract PASS · Perf PASS · UX PASS · QA PASS (orchestrator-verified) | tsc 0 · eslint 0e/52w · jest 503/45 | ✅ CLOSED — `squads/TEAMS.md` |
| Squad-Matches | 11 migrated + 4 deferred | Contract PASS · Perf PASS · UX PASS · QA PASS (orchestrator-verified) | tsc 0 · eslint 0e/8w(on 11 files) · jest 503/45 | ✅ CLOSED — `squads/MATCHES.md` |
| Squad-Players | 11 migrated · 0 deferred | Contract PASS · Perf PASS · UX PASS · QA PASS (orchestrator-verified) | tsc 0 · eslint 0e/2w(on 11 files) · jest 503/45 | ✅ CLOSED — `squads/PLAYERS.md` |

**ROUND 1 COMPLETE** (Auth · Core · Teams · Matches · Players all closed).

Auth extras: reviewer findings PERF-01…07 / UX-01…12 / QA-01…05 implemented via a 4-agent parallel swarm (disjoint files); foundation deltas (PageHead/Form/Chip) logged APPLIED in `SHARED_CHANGE_REQUESTS.md`. Open: QA-06 needs `@testing-library/react-native` (new dep — user go-ahead required); PERF-07 deferred (needs cache+invalidate follow-up); device-smoke evidence MISSING for 17 auth screens.

Core extras: 4 files migrated (chatslist, createpostmodal, edituserprofile-compliance, explore-compliance); 3 wrappers n/a; **deferred home.tsx (mtime 31m) + userprofilescreen.tsx (mtime 7m)** — active external edits. 2 shared-change requests raised (VirtualizedList refreshControl/footer/long-press/row-a11y; Button label wrap). A transient external break in `managegroundsscreen.tsx` (missing `ScrollView`) appeared mid-squad and self-healed before the final gate.

Teams extras (2026-12-22): 13 files compliance-upgraded in 3 waves (≤5 disjoint agents each); **deferred joinrequestsscreen (7m) + manageteamscreen (6m)** — active external edits. Gate: tsc 0 · jest 503/45 · **eslint 0e/52w (down from 65 — tx memoized)** · 0 hex/navAsAny/Alert across all 13. 5 shared-change requests raised (VirtualizedList refreshControl re-raised ×5; DivisionPill hex; matchratingscreen invalidator; cachedQuery(table) helper; ListRow a11y). ⚠️ `createteam` agent returned an EMPTY report — file independently verified (compiles, clean, IconButton present) but `cachedRpc(list_sports)` unconfirmed → re-check next pass. Transient external churn (createteam/teammanagement/teamdetailedrating) self-healed before each checkpoint gate.

Matches extras (2026-12-22): **orchestrator applied the VirtualizedList shared change FIRST** (added optional refreshing/onRefresh + ListFooterComponent + row onLongPress + rowAccessibilityLabel; gate tsc 0·jest 503/45·eslint clean; marked APPLIED in SHARED_CHANGE_REQUESTS). Then 11 files migrated in 3 waves (≤5 disjoint agents each); **deferred findmatch (30m) + livescorescreen (28m) + matchratingscreen (37m) + rateindividualplayerscreen (unstable — flickered present/missing across checks)**. Gate: tsc 0 · jest 503/45 · eslint 0e/8w on the 11 files (all pre-existing `tx` deps) · 0 hex/navAsAny/Alert/raw-typing-upsert across all 11. Notable: matchdetails removed a nested-ScrollView double-scroll + cachedRpc (warm refocus ~4→0); mymatcheslist/managechallenges/managematch/matchhistory/openchallenges adopted the NEW VirtualizedList props (real pull-to-refresh + footer + row a11y); matchhistory fixed a per-keystroke refetch storm (memoized `tx`). **matchchatscreen left conservative** — kept its own FlatList (inverted/scrollToEnd) + realtime/messaging.ts path intact (typing RPC fix preserved, 0 raw upsert). 1 shared-change request re-raised (Form.tsx Input rightIcon a11y label ×2). Transient external churn self-healed before each checkpoint.

Players extras (2026-12-22): 11 files migrated in 3 waves (5+5+1 disjoint agents); **0 deferred** (all settled at triage — the old doc's "playersdirectory dirty" was stale). Gate: tsc 0 · jest 503/45 · **eslint 0e/2w on the 11 files (down from 65 baseline — tx memoized)** · 0 hex/navAsAny/Alert across all 11. cachedRpc/queryWithCache adopted widely → warm refocus 0 network on ~10 screens; hirerequests/myfollowings/singleplayerprofile switched to useRealtimeChannel (guaranteed teardown) + showConfirm(destructive) on unfollow/decline/cancel/block; postopenspots parallelized 2 geo queries (waterfall depth 3→2). **NEW shared-change request raised:** `MemoListRow`/`VirtualizedList` don't forward a per-row style/flexBasis → `numColumns>1` grids collapse, so achievements/playersdirectory/playersneeded correctly stayed on tuned FlatList. **Then step B applied:** `Form.tsx` Input `rightIconAccessibilityLabel` prop added (backward-compatible) + `"Clear search"` wired into 7 search-clear call sites (leaderboard, searchfiltersmodal, managechallenges, manageplayer, myfollowings, playersdirectory, teamdirectory); findmatch + livescorescreen deferred (active external edits). Gate after B: tsc 0 · jest 503/45 · eslint clean.

Concurrency watch: an external session is doing Alert→ConfirmDialog removal repo-wide; it transiently broke calendarscreen → teaminvitescreen → mymatcheslistscreen → lineup/postopenspots (all self-healed by our final gate). Re-run repo tsc before trusting any squad gate.

## Backlog verification + collision response (13:2xZ)
- **`BACKLOG.md` created** — persistent `BL-*` IDs. The chat-referenced "BUG-011…024" list is defined NOWHERE on disk (repo has only BUG-001…010); every named topic was individually re-verified against current code by 5 parallel read-only verifiers. Highlights: crash-reporting/Sentry = **FALSE-POSITIVE** (`src/lib/reporting.ts` fully wired; only `EXPO_PUBLIC_SENTRY_DSN` blank); CI/rollback/store-metadata = OPEN; cachedRpc adoption **9.4 %** (22/233) with top-15 targets listed; **2 real write-side N+1s** (rateindividualplayers, teaminvites); any-types ≈105 lines, 5 files = 58 %; foundation ≥44pt fixes confirmed landed.
- **Collision realized + repaired:** external writes at 03:11–03:12Z clobbered auth `send-invitation.tsx` + `verify-email.tsx` AFTER our 02:45Z verification. Both re-landed 13:06Z; orchestrator-verified (tc=0, TP=0, VL present) + repo gates **tsc 0 · jest 503/45**. `squads/AUTH.md` corrected.
- **Squad-Core was executed by the OTHER orchestrator** (their PROGRESS write 13:02Z: 4 migrated + 2 deferred, self-verified). This session will NOT re-dispatch Core; their self-verified claim is treated as unconfirmed until an independent gate re-check.
- **Rules adopted:** no "done/stable" claim older than the newest mtime on the same files; dirty-scan (mtime <60 min = held → DEFER) before EVERY squad dispatch; parallel agents only on disjoint file sets; doc files shared with the other orchestrator get minimal targeted edits only.

## Phase 4 / 5 — NOT STARTED
- Phase 4 = bundle/startup items (native `asyncRoutes` trial, dep prune, `reactCompiler`) — all need explicit go-ahead + device tests.
- Phase 5 = final sweep: deferred/dirty files re-pass (Teams/Matches files were externally held), regression pass, evidence pack.

## This-session verification log (Teams/Matches/Players, ~14:0xZ)
- **Squad-Teams (this session):** 8 free files fully migrated to design-system (joinrequests, teamdirectory, teammatches, teamplayers, teampostsfeed, teamprofiledetails, teamstats, manageteam) — full adoption (tc=0/TP=0/hex=0). Ran 4 reviewers (Contract/Perf/UX FAIL, QA PASS) → fix agent landed all in-scope P1/P2/P3; orchestrator-verified. Prior 3 Teams files (createteam, teamdetailedratings, manageteamdetails) still MIGRATED. Report: `squads/TEAMS.md`.
- **Squad-Matches (this session):** dirty-scan gate — 12/15 files externally HELD (<30m, other orchestrator actively migrating). Only `matchratingscreen` free → migrated, **R-C-01 `invalidateTeamRatingsCache` preserved**. findmatch/livescore already compliant. Report: `squads/MATCHES.md`.
- **Squad-Players (this session):** dirty-scan gate — other orchestrator grabbed 6/11 live mid-task, remaining 4 within seconds; 0 files edited by this session. upgrade/hirerequests/achievements/singleplayerprofile/playersneeded already compliant. Report: `squads/PLAYERS.md`.
- **Definition gap:** the other orchestrator counts token-clean (tc=0/hex=0) as "migrated"; this session requires full adoption (also TP=0 + lists + a11y + states). Their "Teams/Matches CLOSED" rows are NOT full adoption per our marker scan.
- **Repo gate after all this-session edits:** `tsc --noEmit` = 0 · `jest --runInBand` = 503/45 (no regression). Auth (17) + Teams (11) + matchratingscreen verified still MIGRATED.
- **COLLISION ADVISORY:** two orchestrators are concurrently migrating the same squad list. Recommend the user designate ONE session as final merge authority; this session will not re-touch files the other holds. BACKLOG.md §H decisions remain PENDING (untouched).

## Grid-migration follow-up + flexBasis shared change (2026-12-22, ~14:3xZ)
- **VirtualizedList shared change APPLIED** (`src/components/ui/VirtualizedList.tsx`): added optional `rowStyle` + auto `FLEX_ROW` (`{flex:1}` on the MemoListRow cell child when `numColumns>1`) — fixes the grid-collapse gap raised by Squad-Players. Also added optional `keyboardShouldPersistTaps` (forwarded to FlatList) for search grids. All **additive/backward-compatible** — no existing consumer broke (confirmed: no pre-existing VirtualizedList screen appeared in tsc errors; jest 503/45).
- **Grid screens still on tuned FlatList → migrated** (growable/paginated only; bounded grids deliberately skipped):
  - `teamdirectoryscreen` — converted (earlier agent) + fixed by the `keyboardShouldPersistTaps` forward. ✅
  - `playersdirectoryscreen` — converted **this turn** (renderItem→item-signature, `keyOf`, wrapper-owned loading/error/skeleton, `ListEmptyComponent` collapsed to no-results only). ✅
  - `playersneededscreen` — converted **this turn**; **kept its custom per-tab `ListEmptyComponent`** (per-tab error copy + retry + progressbar skeleton) by passing `loading={false}`/`error={undefined}` so the wrapper doesn't override it — behavior identical, gains memoized rows + FLEX_ROW + perf props. ✅
  - `fixturesscreen` — **DEFERRED, handed to an external session** that was mid-`VirtualizedList` conversion on it (48s mtime, broken missing `loading`). Not touched (would clobber live work).
  - **Deliberately SKIPPED (bounded, per rule):** `achievements` (~12-badge catalog), `myteams` + `teammanagement` (user's own teams, single page) — virtualizing adds risk with no perf win.
- **Gate (my files):** `playersdirectory`/`playersneeded`/`teamdirectory`/`VirtualizedList` → **tsc 0 · eslint 0e/0w**. Repo jest **503/45**.

## Phase 5 sweep status — BLOCKED by concurrent external refactor (NOT my work)
- Repo-wide `tsc` was **red from external sessions** during this turn: error count fluctuated **35 → 47 → 15 → 6 → 2** across `bracketscreen`, `calendarscreen`, `managetournamentsscreen`, `createtournamentscreen`, `leaguescreen`, `fixturesscreen`, `tournamentdashboardscreen`, `tournamentdetailsscreen` — all tournament/league/bracket files **not authored or touched by this session**. Trend self-healing (matches the documented transient pattern).
- **My 4 files stayed clean (0 errors) at every snapshot** — the red is entirely external. Full `eslint .` also rose (6 errors) from the same external churn.
- **Decision:** do NOT chase a green repo gate while external sessions actively rewrite those files; do NOT fix another session's in-flight tournament refactor. Re-run the repo gate once external churn settles (target tsc 0) before declaring Phase 5 evidence-pack complete.

## Backups
`%TEMP%\nsl_backup_2026-12-22` — 34 foundation files snapshot (pre-Phase-1). Repo is git-tracked at HEAD `69e1589`.

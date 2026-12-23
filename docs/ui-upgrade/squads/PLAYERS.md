# Squad-Players — Phase 3 Round 1 (2026-12-22)

Mode: sequential in-tree, 3 waves (5+5+1 disjoint agents), mtime-based deferral,
orchestrator re-verified the repo gate after every wave + a final consolidated pass.
Shared files READ-ONLY for agents.

## Triage → disposition (OWNERSHIP.md Squad-Players list = 11 files)
Rule: DEFER if `git M` AND mtime < 60 min (active external edit).

| Screen | Disposition | Why |
|---|---|---|
| achievementsscreen | MIGRATED | `M` but settled (87m) — dynamic-badge rewrite preserved |
| asktoplayscreen | MIGRATED | clean (position Select preserved) |
| hirerequestsscreen | MIGRATED | clean |
| manageplayerscreen | MIGRATED | clean (refetch-churn fix + Input search preserved) |
| myfollowingscreen | MIGRATED | clean |
| playerprofilescreen | MIGRATED | clean (max-5-sports preserved) |
| playersdirectoryscreen | MIGRATED | clean (Sort/Skill Select + responsive grid preserved) |
| playersneededscreen | MIGRATED | clean (Sport Select + responsive grid preserved) |
| postopenspotsscreen | MIGRATED | clean (mode/level Selects preserved) |
| singleplayerprofilescreen | MIGRATED | clean (follow/report/block preserved) |
| upgradeprofilescreen | MIGRATED | clean |

**Deferred: 0** — all 11 were settled (the old doc's "playersdirectory flagged dirty" was stale; it was clean at triage).

## Per-screen highlights (behavior-preserving; same route/RPC/schema)
- **achievements** — badges stay 100% server-driven from get_my_badges (no catalog regression); cachedRpc profile + killed a 4-stage waterfall (auth→profile→evaluate→get → auth→[profile ∥ evaluate→get]); StatusPill locked/unlocked; IconButton; offline bar. Kept tuned FlatList (see VirtualizedList grid limitation below).
- **asktoplay** — Screen/ScreenHeader/IconButton; TextArea; Button double-submit guard; cachedRpc search_spots (warm refocus → 0 network) + invalidateRpc after request_spot; offline; consolidated a redundant double-toast.
- **hirerequests** — FlatList→VirtualizedList (new props: refreshing/onRefresh/rowAccessibilityLabel); cachedRpc; two-table realtime→useRealtimeChannel (guaranteed teardown); Decline/Cancel gated behind showConfirm(destructive); offline.
- **manageplayer** — FlatList→VirtualizedList; queryWithCache browse (key browse:manage-players, warm→0) + invalidateCache after suspend; preserved the hasDataRef refetch-churn fix; Chip/ChipGroup filters; StatusPill.
- **myfollowings** — two FlatLists→VirtualizedList; cachedRpc + invalidateRpc after unfollow; two useRealtimeChannel; unfollow gated behind showConfirm(destructive); offline.
- **playerprofile** — full kit form: Input/TextArea/Chip(multi-select)/Segmented(skill)/Button; cachedRpc sports catalog; profile+player_sports kept fresh (post-write); max-5-sports + save_profile/deactivate identical.
- **playersdirectory** — **grid preserved**: kept tuned FlatList (numColumns + columnWrapperStyle + key remount + infinite scroll) — did NOT force VirtualizedList (per-row flex limitation, would collapse the grid); memoized PlayerCard; ScreenHeader/IconButton/Input; search_players cachedRpc unchanged.
- **playersneeded** — **grid preserved** (same reason); queryWithCache recruitments (warm→1 network); removed `as any[]` casts → typed FlatList<RowItem> union; offline; double-submit guard on Apply.
- **postopenspots** — Screen/ScreenHeader/IconButton; Input/TextArea (positions kept free-text); Button double-submit guard; cachedRpc list_my_matches + list_my_teams; parallelized 2 geo queries (waterfall depth 3→2); mode/level Selects preserved.
- **singleplayerprofile** — Screen/ScreenHeader; cachedRpc profile+follow-stats+vote-summary (warm→0); Avatar/StatInline/KeyValue/StatusPill; memoized ListRow teams/reviews (dropped index keys); block via showConfirm; hire modal colors.scrim; offline.
- **upgradeprofile** — cachedRpc upgrade-status (warm→0) + invalidateRpc after redeem; tokenized; offline; double-submit guard preserved.

## VirtualizedList limitation surfaced this squad (NEW shared-change request)
`MemoListRow`/`VirtualizedList.renderRow` do NOT forward a per-row `style`/`flexBasis`. In a
`numColumns>1` FlatList the item root is a direct flex child (RN adds no sizing cell), so an
unstyled wrapper **collapses multi-column grids**. Screens with responsive grids (achievements,
playersdirectory, playersneeded) therefore stay on tuned FlatList + memoized rows — correct,
behavior-safe interim. **Request:** add optional row `style`/`flexBasis` to MemoListRow +
VirtualizedList so grid screens can adopt it. Logged in SHARED_CHANGE_REQUESTS.md.

## Requests-on-open (cold vs warm)
Every migrated list/detail screen: cold unchanged, **warm refocus 0 network** within TTL
(achievements 4→3 depth & warm profile hit; asktoplay 1→0; hirerequests 1→0; manageplayer 1→0;
myfollowings 1→0; playersdirectory 1→0; playersneeded 2→1; postopenspots 4→(2 cached + 2 parallel);
singleplayerprofile 3→0; upgradeprofile 1→0). No new waterfalls/N+1 anywhere; post-write reads
(profile, badges, results) deliberately kept fresh.

## Final gate (orchestrator-verified, not agent self-report)
- **tsc --noEmit → 0 errors**
- **jest → 503 passed / 45 suites** (0 regressions)
- **eslint (11 files) → 0 errors / 2 warnings** — down from the 65-warning baseline; the 2 are pre-existing `tx` exhaustive-deps (correctly NOT added to deps → would cause refetch churn).
- **0 regressions ×11**: raw hex 0 · `navigate(… as any)` 0 · `Alert.alert` 0.

## Shared changes
- APPLIED by orchestrator this turn (step B): `Form.tsx` Input `rightIconAccessibilityLabel` prop + "Clear search" applied to 7 call sites (see SHARED_CHANGE_REQUESTS).
- NEW request raised: VirtualizedList per-row style/flexBasis for grids (above).

## Honest caveats
- **No device/emulator render check** — tsc + jest + eslint + code review only; 0 UI tests exist, so 2-col grid rhythm / Screen spacing isn't pixel-proven.
- **playersdirectory / playersneeded / achievements** intentionally kept on FlatList (not VirtualizedList) due to the grid-flex limitation — a real gap, not laziness; flagged as a shared change.
- Transient external churn observed across the round; self-healed before each checkpoint gate.

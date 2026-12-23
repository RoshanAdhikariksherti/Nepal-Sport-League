# UI Upgrade — SHARED CHANGE REQUESTS

Screen squads MUST NOT edit shared files (design-system, data layer, list/image/realtime
wrappers, theme, query client, `package.json`, `app.json`, babel/metro config, navigation
`_layout` files). Instead, log a request here. Only the orchestrator (or the owning
foundation agent) applies shared edits, one at a time, after compat checks.

Format per request:
`[STATUS: OPEN|APPLIED|REJECTED] <target file> — <change> — raised by <squad> — why (file:line)`

---

## From Phase 0 baseline (pre-squads, orchestrator backlog)
See `00_BASELINE.md` §4 "Foundation backlog" for the consolidated shared-change set
(design-system control scale + `<IconButton>`/`<StatusPill>` + token-enforcement lint;
DataLayer cachedRpc standardization + cache-lib decision; ListsImages memoized row +
`<VirtualizedGrid>` + FlashList decision; Realtime central `useRealtimeChannel`).

No squad-owned requests yet.

## From ListsImages (Phase 1 foundation)

- `[STATUS: OPEN] src/lib/storage.ts — add a pure sync getThumbUrl(path, widthPx) that appends a Cloudinary width/quality transform (e.g. w_{widthPx},c_limit,q_auto,f_auto) on top of the existing getImageUrl builder — raised by ListsImages — why: CONTRACTS §5 [PROPOSED] thumb preset. VirtualizedList/CachedImage cannot do the URL transform themselves because the Cloudinary URL is built in storage.ts (getImageUrl); CachedImage was left untouched (adding a `thumb` prop without the storage helper would be misleading/a no-op). Once applied, I (or squads) add an additive `thumb?: boolean` prop to CachedImage.tsx that routes through getThumbUrl. Not blocking the list wrapper. (ref: src/lib/storage.ts getImageUrl; docs/ui-upgrade/CONTRACTS.md §5, §7 Images)`

## From Squad-Auth (Phase 3 Round 1) — applied by orchestrator after user approval 2026-12-22

- `[STATUS: APPLIED] src/components/ui/PageHead.tsx — ScreenHeader title: numberOfLines 1→2 + adjustsFontSizeToFit + minimumFontScale 0.75 — raised by Reviewer-UX-A11y (UX-10) — why: long Nepali titles truncated on setnewpassword/verificationcode/verifyaccount/enter-invitation. Prop API unchanged.`
- `[STATUS: APPLIED] src/components/ui/Form.tsx — Input password-toggle Pressable: minWidth/minHeight = control.touchTargetMin (44), label Show/Hide password — raised by Reviewer-UX-A11y (UX-11) — why: ~16px glyph + hitSlop 8 was sub-44pt. Note: file has no i18n pattern; a11y labels English-only (flag for i18n pass).`
- `[STATUS: APPLIED] src/components/ui/Form.tsx — Field inline error text: accessibilityRole="alert" + accessibilityLiveRegion="polite" — raised by Reviewer-UX-A11y (UX-12) — why: field errors were not announced; screens duplicating notice boxes can now drop the extra box in later passes.`
- `[STATUS: APPLIED] src/components/ui/Chip.tsx — Segmented segments: minHeight 44 + flexGrow:1 + centered — raised by Squad-Auth fix agent — why: segments were ~23pt tall, failed touch-target rule; auth tabs hand-rolled instead. Chose flexGrow (not flex:1) because teammanagementscreen.tsx:226 uses Segmented inside a horizontal ScrollView where flexBasis:0 would collapse widths. VERIFY visually on: achievements, chatslist, groundownerportal, hirerequests, leaderboards(×2), myfollowings, teammanagement.`
- `[STATUS: OPEN] package.json — @testing-library/react-native decision (QA-06 render tests) — raised by Squad-Auth — why: repo jest setup stubs react-native globally; faithful screen tests need RTL. Blocked by no-new-deps rule; needs explicit user go-ahead.`
- `[STATUS: DEFERRED] src/app/auth/send-invitation.tsx — cache getReferralDashboardRpc via cachedRpc + invalidateRpc on send-success (PERF-07) — raised by Reviewer-Perf — why: dashboard data changes immediately after each send; caching without the invalidator risks stale UI. Follow-up with invalidation, not plain cachedRpc.`

## From Squad-Teams (Phase 3 Round 1) — raised 2026-12-22, pending orchestrator decision

- `[STATUS: OPEN] src/lib/query-cache.ts — queryWithCache offlineFallback:true silently returns expired cache on FETCHER ERROR (not offline), swallowing server errors (R-C-04) — raised by Reviewer-Contract — why: callers treat result as success, error UI never fires (teamdetailedratingscreen:339-370, manageteamdetailsscreen:243-244). Proposed: distinguish network-unreachable (fallback OK) from server error (propagate); shared behavior change → needs compat review of all queryWithCache callers.`
- `[STATUS: OPEN] src/components/ui/Feedback.tsx — ErrorState retry Pressable: add accessibilityRole="button" + accessibilityLabel + minHeight control.touchTargetMin (R-U-12a) — raised by Reviewer-UX-A11y — why: every screen's error+retry inherits an unlabeled ~sub-44pt control (Feedback.tsx:63-72).`
- `[STATUS: OPEN] src/components/ui/Form.tsx — SwitchRow Switch: add accessibilityLabel passthrough / derive from row label (R-U-12b) — raised by Reviewer-UX-A11y — why: Switch (Form.tsx:233-239) announces value change without its label; affects createteam + manageteamdetails + all SwitchRow users.`
- `[STATUS: OPEN] src/components/teams/TeamSharedUI.tsx — DivisionPill hardcoded hex (#ec4899/#3b82f6/#10b981 +20 alpha) at :127-128 — raised by Reviewer-UX-A11y — why: won't adapt to light/dark; used inside teamdirectoryscreen + teamprofiledetailscreen. Map to theme tokens (*Soft variants).`
- `[STATUS: OPEN] src/components/ground/GroundLocationActions.tsx — action buttons (Track Live/Directions/Share) btn paddingVertical:6 + 11.5px text ≈28pt at :325-338 — raised by Reviewer-UX-A11y — why: sub-44 touch target; rendered inside teammatchesscreen + teamprofiledetailscreen rows. Add minHeight control.touchTargetMin or Button size="sm".`
- `[STATUS: OPEN] src/components/ui/Card.tsx — add optional accessibilityLabel prop forwarded to inner Pressable — raised by Squad-Teams — why: Card has no accessibilityLabel, so labeled rows fall back to raw Pressable (teamdirectory card). Additive, low risk.`
- `[STATUS: OPEN] src/components/ui/VirtualizedList.tsx — ListSpec lacks refreshControl pass-through + footer slot — raised by Squad-Teams (re-confirms Squad-Core request) — why: teammatches kept FlatList+listPerfProps rather than regress; once props exist, migrate.`

## From Squad-Core (Phase 3 Round 1) — 2026-12-22

- `[STATUS: APPLIED 2026-12-22 by orchestrator] src/components/ui/VirtualizedList.tsx — added optional refreshing + onRefresh (pull-to-refresh, builds an RN RefreshControl with refreshTintColor), ListFooterComponent, row-level onLongPress, and rowAccessibilityLabel (per-row a11y label) — raised by Squad-Core (chatslistscreen) — why: VirtualizedList previously exposed none of these. Now applied: chatslist + team/match lists can adopt VirtualizedList without dropping pull-to-refresh, load-more footer, mute long-press, or screen-reader row labels. All additive/optional — no existing caller changed until it opts in. Gate: tsc 0 · jest 503/45 · eslint clean.]`
- `[STATUS: OPEN] src/components/ui/Button.tsx:140 — allow label to wrap (numberOfLines 1→2 or a numberOfLines prop) for long translated labels — raised by Squad-Core (createpostmodalscreen) — why: ghost "Attach image (optional)"-class Nepali labels clip at numberOfLines={1}. Low risk, additive.`

## From Squad-Teams (Phase 3 Round 1) — 2026-12-22

- `[STATUS: APPLIED 2026-12-22 by orchestrator] src/components/ui/VirtualizedList.tsx — refreshControl + ListFooterComponent + row onLongPress + rowAccessibilityLabel — RE-RAISED by 5 Squad-Teams screens (teamplayers, teammatches, teampostsfeed, teamdirectory, teammanagement) — NOW RESOLVED: the props were added (see Squad-Core entry above, applied same day). Squad-Matches screens (mymatcheslist, managechallenges, managematch, matchhistory, openchallenges) adopted VirtualizedList using them this round. Remaining: the ~10 Squad-Teams screens still on interim memoized FlatList can now be migrated in a follow-up pass.]`
- `[STATUS: OPEN] src/components/teams/TeamSharedUI.tsx:127 — DivisionPill hardcodes hex (#ec4899 / #3b82f6 / #10b981 + alpha) and lacks an accessibilityLabel on its wrapper — raised by Squad-Teams (teamdirectory) — why: token-enforcement + a11y budget. Single shared component used by many team screens, so fixing it once clears hex in all callers.]`
- `[STATUS: OPEN] src/app/matchratingscreen.tsx (~L163-181) — call invalidateTeamRatingsCache(opponent_team_id) after a successful rate_team — raised by Squad-Teams (teamdetailedrating) — why: exported invalidator exists but no caller; without it the ratings cache is stale for up to 20s after a new review. Cross-file edit (Squad-Matches owns this screen).]`
- `[STATUS: OPEN] src/lib/queries.ts — add a cachedQuery(table, builderFn, opts) helper (or a team_stats RPC) — raised by Squad-Teams (teamstats, teammanagement, myteams, manageteamdetails) — why: cachedRpc only wraps supabase.rpc(); several team reads are PostgREST table selects (team_stats, teams coords, team_members). They currently call queryWithCache directly with hand-built keys; a shared helper standardizes keys + invalidation. Workaround used meanwhile: direct queryWithCache (no shared edit).]`
- `[STATUS: OPEN] src/components/ui/PageHead.tsx — ListRow Pressable: set accessibilityRole="button" (+ optional per-row label) — raised by Squad-Teams (teaminvite) — why: ListRow rows are tappable but announce as generic; blocks full row-a11y parity if ListRow is used for lists.]`

## From Squad-Matches (Phase 3 Round 1) — 2026-12-22

- `[STATUS: APPLIED 2026-12-22 by orchestrator] src/components/ui/Form.tsx — Input gained an optional rightIconAccessibilityLabel prop (falls back to the existing Show/Hide password label when unset → backward-compatible) — RE-RAISED by Squad-Matches (managechallenges, managematch) + Squad-Players (playersdirectory) — why: the right-icon Pressable hardcoded accessibilityLabel to "Show/Hide password", which mislabels search-clear affordances. After the prop landed, the orchestrator applied rightIconAccessibilityLabel="Clear search" to 7 existing search-clear call sites: leaderboard, searchfiltersmodal, managechallenges, manageplayer, myfollowings, playersdirectory, teamdirectory. 2 more deferred (findmatch, livescorescreen) — active external edits at apply time. Gate: tsc 0 · jest 503/45 · eslint clean.]`
- `[STATUS: NOTED — no code change] matchchatscreen realtime/messaging path intentionally NOT migrated to useRealtimeChannel this pass — raised by Squad-Matches — why: the chat channel does optimistic-temp reconciliation + dedupe + read-mark-on-peer-message that a generic per-table wrapper would need to replicate exactly; migrating risked behavior drift. Kept the existing paired subscribe/removeChannel teardown (already correct, 0 leaks). Revisit only with a chat-specific realtime test in place.]`

## From Squad-Players (Phase 3 Round 1) — 2026-12-22

- `[STATUS: APPLIED] src/components/ui/VirtualizedList.tsx — MemoListRow + renderRow do NOT forward a per-row style/flexBasis — raised by 3 Squad-Players screens (achievements, playersdirectory, playersneeded) — why: in a numColumns>1 FlatList the item root is a direct flex child (RN adds no sizing cell), so MemoListRow's unstyled <View> wrapper COLLAPSES the multi-column grid. RESOLVED (2026-12-22): added optional `rowStyle` + automatic `FLEX_ROW` ({flex:1} on the cell child when numColumns>1) to `ListSpec`/`MemoListRow`; also added optional `keyboardShouldPersistTaps` forwarded to FlatList (search grids). Backward-compatible — no existing consumer changed. Now adopted by teamdirectory + playersdirectory + playersneeded (fixturesscreen handed to an external session mid-conversion). Bounded grids (achievements/myteams/teammanagement) deliberately stay on tuned FlatList per the cardinality rule.]`
- `[STATUS: APPLIED 2026-12-22 by orchestrator] src/components/ui/Form.tsx — Input rightIconAccessibilityLabel prop (see Squad-Matches entry) — re-raised by Squad-Players (playersdirectory). Applied + wired into 7 search-clear call sites; findmatch + livescorescreen deferred (active external edits).]`

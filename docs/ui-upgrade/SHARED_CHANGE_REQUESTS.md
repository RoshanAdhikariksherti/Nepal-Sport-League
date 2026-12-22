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

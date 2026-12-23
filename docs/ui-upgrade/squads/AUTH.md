# Squad-Auth — Phase 3 Round 1 Report

Date: 2026-12-22 · Mode: sequential in-tree (concurrent sessions active) · Scope: 19 SCR IDs (17 edited, 1 redirect-only skip, `index.tsx` untouched)

## Files changed (all attributable to this squad; verified by mtime + diff inspection)
`src/app/auth/{callback,enter-invitation-code,forgot-password,login,signup,verify-email,verify-whatsapp,send-invitation}.tsx`,
`src/app/{splashscreen,onboardingscreen,setupprofilescreen,locationselectscreen,sportsselectscreen,setnewpasswordscreen,verificationcodescreen,verifyaccountscreen}.tsx`
NOT changed (already compliant / pure redirects): `auth/reset-password.tsx`, `rolesselectscreen.tsx`, `index.tsx`.
`verify-email.tsx` was clobbered mid-flight by a concurrent session (02:25Z) back to original; orchestrator re-applied the migration manually.

## Migration content (per screen)
- Design system: `useTheme()` tokens (`colors/spacing/radii/fontSize`), `Screen`/`Button`/`Input`/`Card`/`Chip`/`IconButton`/`ScreenHeader`/`Skeleton`/`ErrorState`; hardcoded hex removed (incl. `send-invitation` 113× `tc.*` → 0).
- States: skeleton / empty / error+retry / offline (`useNetworkStatus` + banner or gate-toast) / success — per screen relevance.
- a11y: `accessibilityRole` on all interactive elements, alert boxes with `accessibilityLiveRegion="polite"`, ≥44pt targets (foundation `Math.max(control.touchTargetMin)` + `hitSlop`), `IconButton` for icon-only, OTP inputs `autoComplete="one-time-code"` + `number-pad` + digit-strip.
- Lists: `sportsselect` + `send-invitation` (invitations history, reward ledger) via `VirtualizedList` with stable id keys + memoized rows.
- Data: repeatable reads via `cachedRpc` (RPC names/args unchanged); parallelized on-open reads (`Promise.all`).
- Timers: all cooldown/boot timers cancelled on unmount.

## Reviewers (4, parallel, read-only)
| Reviewer | Verdict | Blocking items | Resolution |
|---|---|---|---|
| Contract | FAIL → fixed | R-C-01: `cachedRpc` error swallowed → silent "No sports" | FIXED: `sportsError` thrown → error+retry state |
| Perf | PASS | 0 introduced regressions; 7 PRE-EXISTING P2/P3 | PERF-01/02/03/05/06 FIXED in swarm round; PERF-04 FIXED (splash); PERF-07 partially (see below) |
| UX-A11y | FAIL → fixed | UX-01…05: `send-invitation.tsx` left in old style, sub-44 tabs, no roles | FIXED: full re-migration + tab roles/state/44pt |
| QA | PASS (cond.) | evidence gap only (device smoke) | QA-01/02/03/04/05 FIXED in swarm round |

## Swarm fix round (user-approved: implement all PERF-01→07, UX-01→12, QA-01→05; no backend touches)
4 parallel agents, strict file partition:
- **Foundation-UI** (`Chip/Form/PageHead.tsx`): UX-10 ScreenHeader title 2-line + `adjustsFontSizeToFit`; UX-11 password-toggle ≥44pt; UX-12 Field error `role="alert"`+liveRegion; `Segmented` upgraded (`minHeight:44`, `flexGrow:1` — chose flexGrow over flex:1 because `teammanagementscreen` uses it inside a horizontal ScrollView; flagged for visual check).
- **SendInvite** (`send-invitation.tsx`): PERF-01 both growable lists → `VirtualizedList` (`Screen scroll={false}`, header via `ListHeaderComponent`); PERF-02 copy timers ref'd+cleared; PERF-03 inline styles hoisted; PERF-05 verified already-removed; QA-02 `tx` memoized + deps.
- **Splash** (`splashscreen.tsx`, `callback.tsx`): PERF-04 900ms artificial delay → session-ready driven, 240ms animation floor, floor skipped under reduce-motion, all 3 decision branches preserved; QA-05 formatting; UX-14 callback strings bilingual.
- **MiscScreens** (`locationselect`, `sportsselect`, `login`): PERF-06 derived arrays `useMemo` (ChipRow was already module-scope); QA-03 `tx` memoized; QA-04 verified inline `router.replace` removed (hook-driven).

## Not done / decisions
- **PERF-07** (`getReferralDashboardRpc` → `cachedRpc`): skipped — referral dashboard data changes immediately after each invite send; caching it without an invalidator risks stale UI. Recommend wiring with `invalidateRpc('…')` on send-success in a follow-up.
- **QA-06** (screen render tests): NOT added — repo's jest setup stubs `react-native` globally and only one leaf-component render test exists with bespoke mocks; faithful full-screen render tests need `@testing-library/react-native` (new dependency → blocked by the no-new-deps rule). **Decision needed from user.**
- **Device-smoke evidence**: MISSING for all 17 screens (addendum requirement) — needs a human on device; checklist lives in the QA reviewer report (login/signup/OTP cooldowns/forgot/splash branches/callback deep-links/onboarding/offline).

## Gates (repo-wide, after merge)
`npx tsc --noEmit` = **0** · `npx eslint .` = **0 errors / 65 warnings** (baseline 67 → −2) · `npx jest --runInBand` = **503 pass / 45 suites** (unchanged, 0 regressions).

## Concurrency log (other sessions, NOT our edits)
- `verify-email.tsx` reverted by external write 02:25Z → re-migrated by orchestrator.
- External Alert-removal churn broke sequentially: `calendarscreen`/`manageteamdetailsscreen` (02:27) → `teaminvitescreen` (02:34) → `mymatcheslistscreen` (02:36) → `lineupscreen`/`postopenspotsscreen` (02:38) → all self-healed by final gate (02:4x).
- Lesson applied: parallel agents must have disjoint file sets; repo-wide gates verified only by orchestrator after merge.

## CORRECTION (same day, 13:06Z) — post-close clobber + re-land
A later mtime sweep found the external session rewrote TWO files AFTER this report's verification (02:45Z):
`send-invitation.tsx` (03:11Z → reverted to old style: tc.=119, TouchableOpacity=19, VirtualizedList=0) and
`verify-email.tsx` (03:12Z → TP=7, tc=12). The original "verified stable" claim was wrong — it pre-dated those writes.
Both files were **re-landed** to the design-system idiom (UI-layer only; routes/RPC/tx/cooldowns preserved) and
independently re-verified by the orchestrator: tc.=0, TP=0, hex=0, VirtualizedList present in send-invitation,
roles present; repo gates **tsc 0 · jest 503/45**. New rule recorded in `BACKLOG.md` §F: no "done/stable" claim
older than the newest mtime on the same files; re-scan immediately before quoting stability.

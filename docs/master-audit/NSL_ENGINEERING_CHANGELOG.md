# NSL Engineering Changelog

## 2026-12-26 — Theme System Completion, Hardcoded-Color Elimination & Live Verification

### Modified Files
- `src/theme/colors.ts` — Completed full 80+ token sets for `green`, `blue`, `pink`, `red`, `aether_gold`, `aether_blue`, `aether_violet`, `aether_silver`, `aether_obsidian`, and `aether_mint`; aligned initial `applyLegacyTheme('black')` with `ThemeContext` `DEFAULT_THEME`.
- `src/theme/theme-catalog.test.ts` — Added WCAG AA contrast verification (`>= 4.5:1`), non-leak checks for colored light themes, and `applyLegacyTheme()` coverage across all 13 themes.
- `src/components/ThemeSelector.tsx` — Replaced 14 hardcoded hex colors with centralized `colors.*` theme tokens.
- `src/components/RewardedThemeAdModal.tsx` — Replaced hardcoded modal chrome hexes with active theme tokens and wired preview stage to target theme's real `themeColors[theme.id]` gradient and text tokens.
- `src/components/ErrorBoundary.tsx` — Migrated fallback UI from module-scope hardcoded hexes to live `colors` tokens at render time.
- `src/components/shimmer.tsx` — Migrated light-theme skeleton palette from hardcoded `#E8ECF2`/`#F6F8FB` to theme tokens (`colors.surfaceNeutral`, `colors.surface`, `colors.borderHairline`).
- `src/components/ui/RateLimitFeedback.tsx` — Removed hardcoded fallback hexes in favor of `colors.warningSoft` / `colors.warning`.
- `src/components/teams/TeamSharedUI.tsx` — Replaced `colors.textInverse ?? '#fff'` with `colors.onPrimary`.
- `src/app/auth/send-invitation.tsx` — Replaced hardcoded `#ffffff` on active tab, copy button, and retry button with `tc.onPrimary` (fixes invisible white-on-white buttons in `black`, `aether_gold`, `aether_obsidian`, `aether_mint`).
- `src/app/mapviewscreen.tsx` — Migrated `emptyPill` and `trackingBanner` / `trackingBannerText` to theme tokens (`colors.surface`, `colors.border`, `colors.dangerSoft`, `colors.dangerText`).
- `src/components/ui/Card.tsx` — Added missing `borderWidth: 1` for crisp borders across all 99 screens, switched static cards to plain `View`, and added smooth tactile press feedback (`scale: 0.994`).
- `src/components/ui/Button.tsx` — Fixed `variant="soft"` contrast on `purple` and `aether_*` themes (`colors.primarySoft` + `isDark ? colors.textAccent : colors.primary`), removed shadow from `ghost` buttons, and refined press feedback.
- `src/components/ui/Hero.tsx` — Fixed invisible dark-on-dark hero titles on light themes by using themed surface gradients with `colors.borderStrong` and `colors.text` / `colors.textSecondary`.
- `src/components/ui/Metric.tsx` — Added missing `borderWidth: 1` and `tabular-nums` font variant on `MetricCard`.
- `src/components/ui/Scoreboard.tsx` — Fixed clipped `lineHeight: 1` (changed to `52` with `tabular-nums`) and added themed border framing.
- `src/components/ui/Feedback.tsx` — Fixed `ErrorState` alignment (`alignItems: 'center'`, centered text) and framed `EmptyState` icon in a themed circular badge.
- `src/components/ui/PageHead.tsx` — Removed double-gap spacing in `ListRow` and added hairline bottom border to `ScreenHeader`.
- `src/components/ui/Chip.tsx` — Added themed `borderBottomColor: colors.divider` on `Tabs` container and transparent inactive tab underline.
- `src/components/ui/Pill.tsx` — Fixed `default` pill contrast on `purple` and `aether_*` themes using `colors.primarySoft`.
- `src/app/admindashboardscreen.tsx`, `src/app/mymatcheslistscreen.tsx`, `src/app/livescorescreen.tsx` — Standardized error displays onto `<ErrorState>` and added pull-to-refresh to `LiveScoreScreen`.

### Added Audit Reports
- `docs/master-audit/NSL_MASTER_AUDIT.md`
- `docs/master-audit/NSL_FEATURE_INVENTORY.md`
- `docs/master-audit/NSL_SCREEN_INVENTORY.md`
- `docs/master-audit/NSL_FRONTEND_AUDIT.md`
- `docs/master-audit/NSL_BACKEND_AUDIT.md`
- `docs/master-audit/NSL_THEME_AUDIT.md`
- `docs/master-audit/NSL_DATABASE_AUDIT.md`
- `docs/master-audit/NSL_BUG_TRACKER.md`
- `docs/master-audit/NSL_TESTING_REPORT.md`
- `docs/master-audit/NSL_PRODUCTION_READINESS.md`
- `docs/master-audit/NSL_ENGINEERING_CHANGELOG.md`

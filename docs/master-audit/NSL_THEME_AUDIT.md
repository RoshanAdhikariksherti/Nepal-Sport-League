# NSL Theme Audit

**Date:** 2026-12-26  
**Source of Truth:** `src/theme/theme-catalog.ts`, `src/theme/colors.ts`, `src/theme/theme-context.tsx`

## Existing Theme Catalog (14 Options = 13 Concrete Palettes + `system`)

- **Standard (8):** `system`, `white` (Light), `black` (Dark, default), `green`, `blue`, `purple` (NSL Royal Purple Dark), `pink`, `red`
- **Premium Aether (6, 7-day rewarded unlock):** `aether_gold`, `aether_blue`, `aether_violet`, `aether_silver`, `aether_obsidian`, `aether_mint`

## Defects Discovered & Fixed

1. **Incomplete non-white/black/purple theme tokens (`src/theme/colors.ts`) — FIXED:**
   - Previously, `green`, `blue`, `pink`, and `red` inherited `white`'s navy background (`#F4F7FC`), navy accent (`#3678BD`), navy `accentSoft` (`#DCEBFA`), and navy gradient (`#A8CCF2`).
   - Previously, all 6 `aether_*` themes only overrode ~14 tokens, leaving `brand*`, `ink*`, `textSecondary`, `primarySoft`, `divider`, `borderHairline`, `mapBackground`, and `stadiumSky` mismatched.
   - **Fix:** Completed all 80+ tokens for `green`, `blue`, `pink`, `red`, `aether_gold`, `aether_blue`, `aether_violet`, `aether_silver`, `aether_obsidian`, and `aether_mint`.
2. **Legacy singleton init mismatch (`src/theme/colors.ts`) — FIXED:**
   - Aligned module-init `applyLegacyTheme('black')` with `ThemeContext`'s `DEFAULT_THEME = 'black'`.
3. **Hardcoded hex colors breaking theme consistency — FIXED:**
   - `src/components/ThemeSelector.tsx`: Replaced 14 hardcoded hexes with `colors.*` tokens.
   - `src/components/RewardedThemeAdModal.tsx`: Replaced modal chrome hexes with active theme tokens and wired preview stage to the target theme's real `themeColors[theme.id]` gradient & text.
   - `src/components/ErrorBoundary.tsx`: Removed module-scope hardcoded hexes and read live `colors` inside `render()`.
   - `src/components/shimmer.tsx`: Replaced hardcoded `#E8ECF2` / `#F6F8FB` with `colors.surfaceNeutral` / `colors.surface` / `colors.borderHairline`.
   - `src/components/ui/RateLimitFeedback.tsx`: Removed hardcoded fallback hexes.
   - `src/components/teams/TeamSharedUI.tsx`: Replaced `colors.textInverse ?? '#fff'` with `colors.onPrimary`.
   - `src/app/auth/send-invitation.tsx`: Fixed invisible white-on-white active tab, copy button, and retry button on light-primary dark themes (`black`, `aether_gold`, `aether_obsidian`, `aether_mint`) by using `tc.onPrimary`.
   - `src/app/mapviewscreen.tsx`: Replaced dark hardcoded `emptyPill` and `#FEE2E2` banner text with theme tokens.

## Automated Contrast & Coherence Verification

Verified via `src/theme/theme-catalog.test.ts` (5/5 passing):
- Every one of the 13 concrete themes passes WCAG AA contrast (`>= 4.5:1`) for `text` on `background` and `cardText` on `cardBg`, and `>= 3.5:1` for `onPrimary` on `primary`.
- Non-white light themes (`green`, `pink`, `red`) verified not to leak `white` navy `background`, `accent`, or `gradientEnd`.
- `applyLegacyTheme()` verified for all 13 themes.

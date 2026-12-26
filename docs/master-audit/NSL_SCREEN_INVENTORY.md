# NSL Screen Inventory

Validated by `npm run check:qa-inventories` and `npm run qa:ui-audit:check`:
- **Total routed screens:** 99 (plus `+not-found.tsx`, `_layout.tsx`, `(tabs)/_layout.tsx`)
- **Wrapper/redirect N/A files:** 5 (`index.tsx`, `(tabs)/chats.tsx`, `(tabs)/post.tsx`, `(tabs)/profile.tsx`, `rolesselectscreen.tsx`)
- **i18n wiring:** 99/99 routed screens + `+not-found.tsx` wired to `useLanguage()` (verified by `npm run preflight`)
- **Nested scroll violations:** 0 across all screens and components (verified by `batch3-layout-theme-a11y-fixes.test.ts`)
- **Raw `Alert.alert` calls in `src/app/`:** 0 (verified by `batch3-layout-theme-a11y-fixes.test.ts`)
- **Screens verified live in browser (`http://localhost:8081`):**
  - `onboardingscreen` — **VERIFIED** (0 console/network errors)
  - `auth/login` — **VERIFIED** (0 console/network errors)
  - `auth/signup` — **VERIFIED** (0 console/network errors)
  - `auth/forgot-password` — **VERIFIED** (0 console/network errors)
- **Screens updated for theme compliance this session:**
  - `src/app/auth/send-invitation.tsx` — **FIXED & VERIFIED** (replaced hardcoded `#ffffff` active tab / copy / retry text with `tc.onPrimary` to fix invisible white-on-white controls in `black`, `aether_gold`, `aether_obsidian`, `aether_mint` themes)
  - `src/app/mapviewscreen.tsx` — **FIXED & VERIFIED** (replaced hardcoded dark `emptyPill` and `#FEE2E2` `trackingBannerText` with theme tokens `colors.surface`, `colors.border`, `colors.dangerSoft`, `colors.dangerText`)

See `docs/SCREEN_INVENTORY.md` and `docs/SCREEN_BY_SCREEN_RESULTS.md` for the complete 99-row route table.

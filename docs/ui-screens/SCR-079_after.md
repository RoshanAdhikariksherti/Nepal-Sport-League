# SCR-079 — Splash — AFTER snapshot

- **File:** `src/app/splashscreen.tsx` (only file edited; +82 / -80, presentation only)
- **Changes:** removed dead styles (`logoTitle`, `logoSubtitle`, `shieldOuter`, `shieldInner`), removed fake pagination dots, replaced with an honest `ActivityIndicator` + "Loading" label, moved hardcoded `rgba` to theme tokens (`colors.glow`+opacity for beams, `colors.divider` for field lines), added reduce-motion-aware Reanimated fade/scale entrance, a11y labels on tagline + progressbar.

## Contract comparison (before → after)
| Item | Before (file:line) | After (file:line) | Result |
|------|--------------------|-------------------|--------|
| `useAuthSession()` → `{ session, isLoading }` | splashscreen.tsx:160 | splashscreen.tsx:113 | **PASS** (same hook, same destructure) |
| `isSupabaseConfigured` check | :178 | :174 (inside same timer) | **PASS** |
| `hasCompletedOnboarding()` AsyncStorage read | :172 | :168 | **PASS** (same call, same key, same trigger) |
| 900ms `setTimeout` routing | :171-185 | :167-181 | **PASS** (character-identical block) |
| `router.replace('/onboardingscreen')` | :179 | :175 | **PASS** |
| `router.replace('/auth/login')` | :180 | :176 | **PASS** |
| `router.replace('/(tabs)/home')` | :183 | :179 | **PASS** |
| Cleanup `isActive`/`clearTimeout` | :187-190 | :183-186 | **PASS** |
| `useLanguage()` / `tx()` bilingual | :22-23 | :31-32 | **PASS** |
| No `.rpc`/`.from`/`.storage`/`.functions.invoke`/realtime | — | — | **PASS** (none added) |
| New imports: `ActivityIndicator`, `AccessibilityInfo`, `Animated`+reanimated, `useState` | — | :1-19 | **UI-only** (no backend/data/network) |

## Allowed-files check
- `git diff --stat -- src/app/splashscreen.tsx` → 1 file, presentation only.
- No `supabase/`, service, data-hook, types, config, or `package.json` file was edited by this task (other dirty files in the tree are pre-existing from prior sessions).

## Gates
- `npx tsc --noEmit` → **EXIT 0**
- `npx eslint src/app/splashscreen.tsx` → **EXIT 0** (no warnings)

## Verdict: ALL PASS — backend contract intact.

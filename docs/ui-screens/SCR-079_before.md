# SCR-079 — Splash — BEFORE snapshot

- **Route:** `/splashscreen` (entry `src/app/index.tsx` is `<Redirect href="/splashscreen" />`)
- **File:** `src/app/splashscreen.tsx`
- **Repo inventory alias:** `docs/SCREEN_INVENTORY.md` labels this file **SCR-082**; the user's priority list labels it **SCR-079**. Docs keyed to **SCR-079** (user's ID).
- **Purpose (1 line):** Branded launch screen that waits for auth to settle, then routes to onboarding / login / home.
- **Roles that see it:** All users, every cold start (pre-auth).

## Backend touchpoints (as written in code)
| # | Call | file:line | Args | Trigger |
|---|------|-----------|------|---------|
| 1 | `useAuthSession()` → `{ session, isLoading }` | splashscreen.tsx:160 | none | on mount (reads AuthSessionProvider context; provider itself does `supabase.auth.getSession()` + `onAuthStateChange` in `src/lib/auth-session.tsx:33,54` — NOT in this file) |
| 2 | `isSupabaseConfigured` | splashscreen.tsx:178 | none (boolean) | inside 900ms timer, on mount |
| 3 | `hasCompletedOnboarding()` → AsyncStorage.getItem | splashscreen.tsx:172 → `src/hooks/onboarding-state.ts:6-8` | key `nepal-sport-league:onboarding-complete` | inside 900ms timer, on mount |

No `.rpc`, `.from`, `.storage` (Supabase), `.functions.invoke`, or realtime in this file.

## Navigation calls (routes + params)
| file:line | call | target | condition |
|-----------|------|--------|-----------|
| splashscreen.tsx:179 | `router.replace('/onboardingscreen')` | onboarding | `!isSupabaseConfigured || !session` AND `!hasCompleted` |
| splashscreen.tsx:180 | `router.replace('/auth/login')` | login | `!isSupabaseConfigured || !session` AND `hasCompleted` |
| splashscreen.tsx:183 | `router.replace('/(tabs)/home')` | home tabs | session exists |

## State / handlers / conditionals
- `colors = useThemeColors()` (theme-context) — theming.
- `language` from `useLanguage()`; `tx(en, ne)` inline bilingual helper (splashscreen.tsx:22-23).
- `scale`, `beamWidth`, `beamHeight`, `fieldHeight`, `centerCircleWidth` — responsive geometry from `useWindowDimensions()`.
- `useEffect` (168-191): guards on `isLoading`, 900ms `setTimeout`, then `.then(hasCompleted)` routes. Cleanup clears timer + `isActive` flag. **Behavior — do not change.**

## Existing states handled
- Loading: implicit — screen shows brand while `isLoading`; no spinner/skeleton.
- Empty / Error / Offline / Permission-denied / Success: **none** (splash has no data states; acceptable).

## Current UI problems
1. **Dead styles:** `logoTitle`, `logoSubtitle`, `shieldOuter`, `shieldInner` (splashscreen.tsx:71-112) are defined but never rendered (the actual mark is `<BrandLogo>`). Dead code.
2. **Fake pagination dots** (223-228): 3 dots, 1 active — splash is not a carousel; misleading decorative element.
3. **Hardcoded colors** not from tokens: `rgba(128,222,234,0.10)` beams (53,59), `rgba(255,255,255,0.08)` shield bg (82), `rgba(255,255,255,0.1)` field lines (130,136). Spec: all colors from tokens.
4. **No entrance motion:** logo/tagline appear instantly; a subtle fade/scale-in (respecting reduce-motion) would feel production-grade.
5. **No accessibility labels** on the brand text/tagline (decorative is fine, but tagline should be readable; BrandLogo already has an a11y label).
6. **Tagline contrast** relies on `colors.textMuted` over a gradient — verify AA in both themes.

## Constraint reminder
900ms timer, auth branching, AsyncStorage read, route targets/params = **frozen**. UI-layer only.

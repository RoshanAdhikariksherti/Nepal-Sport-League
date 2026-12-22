# Auditor-Nav — Phase-0 Baseline Audit: Navigation / Startup / Bundle / Config

**Branch:** `main` · **Repo root:** `C:\xampp\htdocs\AI_Project\nepal-sport-league`
**Auditor scope:** navigation structure, startup + splash, lazy routes / bundle, unused deps, Hermes/expo config.
**Stance:** STRICTLY READ-ONLY on source. This is the only file written.

---

## 1. Scope & method

Read (full): `app.config.js`, `app.json`, `babel.config.js`, `metro.config.js`, `package.json`,
`src/app/_layout.tsx`, `src/app/(tabs)/_layout.tsx`, `src/app/index.tsx`, `src/app/splashscreen.tsx`,
`src/app/+not-found.tsx`, `src/hooks/use-app-navigation.ts`, `src/components/ui/index.ts`,
`src/components/LazyBoundary.tsx`, `jest.config.js`, `docs/SCREEN_INVENTORY.md`, `(tabs)/home.tsx` (head),
`src/lib/supabase.ts` (line 2), `src/lib/storage.ts` (line 95), `src/lib/push-notifications.ts`.

Tools/queries used:
- `Get-ChildItem -Recurse src/app -Filter *.tsx` → enumerated all route files.
- `grep` for `router\.(push|replace|navigate)\(\s*['"]/ ` → raw literal navigation calls (44 hits).
- `grep` for `useRouter()` → 39 call sites.
- `grep` for `React\.lazy|lazy\(|import\(` → dynamic-import usage.
- `glob src/**/index.ts` → barrel files (only `src/components/ui/index.ts`).
- `node` script parsing the `routes` table → verified every route literal maps to a real file (98 literals, 0 real misses; 1 regex artifact `/(tabs)/`).
- `grep` for each `package.json` dep name across `src` → usage / non-usage.
- `grep` for `jsEngine|hermes|newArchEnabled` → engine/arch flags.

---

## 2. Findings

| ID | file:line | category | severity | finding | why |
|---|---|---|---|---|---|
| NAV-1 | `src/app/_layout.tsx:258-357`, `src/app/(tabs)/_layout.tsx:20-54` | navigation | — (GOOD) | Layout hierarchy is correct: root `Stack` (headerShown:false) with `Stack.Protected` guards for un-authenticated (`:267`) and authenticated (`:274`) route sets; `(tabs)` uses `Tabs` with `lazy:true` (`:23`). | Auth-gating via `Stack.Protected` is the modern expo-router pattern; tab screens are lazy. Already good. |
| NAV-2 | `src/app/bookgroundscreen.tsx:522,541,627,698,715`; `bracketscreen.tsx:443,444,477`; `matchdetailsscreen.tsx:499`; `tournamentdashboardscreen.tsx:258`; `tournamentdetailsscreen.tsx:379,380,415` (+ auth/* screens) | navigation | P2 | **44 raw `router.push/replace('/literal')` calls bypass `useAppNavigation`** (37 in `src/app/**`, 7 in `src/lib`/infra). Examples above. | `typedRoutes:true` (`app.json:61`) compile-checks these literals, so **no 404 risk**. But they bypass the helper's `navigationHistory.push` and, for `/(tabs)/…`, the `dismissAll`/`clearToTab` logic (`use-app-navigation.ts:141-160`) → inconsistent back-stack & history tracking. |
| NAV-3 | `src/app/locationselectscreen.tsx:210`; `onboardingscreen.tsx:171`; `splashscreen.tsx:183`; `src/app/auth/login.tsx:55` | navigation | P2 | Tab-home redirects use raw `router.replace('/(tabs)/home')` instead of `navigation.navigate('Home')`. | Skips `dismissAll()` + `clearToTab()` (`use-app-navigation.ts:141-153`); stale screen stack can persist behind the tab after onboarding/login. |
| NAV-4 | `src/app/_layout.tsx:95-98` | navigation | P2 | Deep-link redirect `router.replace({ pathname:'/auth/callback', params } as any)` casts away route typing. | `as any` defeats `typedRoutes`; a future route rename here fails silently. Low blast radius (single internal call). |
| NAV-5 | `docs/SCREEN_INVENTORY.md:15-112` vs `src/app/**` | navigation | — (GOOD) | Every inventory screen (SCR-001…SCR-099) exists on disk; every `routes`-table literal resolves to a real file. `SCR-078` is a numbering gap only (no missing file). | Route ↔ file ↔ map are consistent. No orphan/ghost routes found. |
| ST-1 | `src/app/_layout.tsx:26,396-399` | startup | — (GOOD) | Native splash held via `SplashScreen.preventAutoHideAsync()` at module load, hidden in `ThemedBackground.onLayout` after first paint. | Splash is tied to actual layout, not a fixed timer — correct. |
| ST-2 | `src/app/index.tsx:4` → `src/app/splashscreen.tsx:168-191` | startup | — (GOOD) | Entry `Redirect` → `/splashscreen`, which routes by session/onboarding state. | Single, predictable boot entry. |
| ST-3 | `src/app/splashscreen.tsx:185` | startup | P2 | Hard `setTimeout(..., 900)` before splash routes onward, on the cold-start critical path. | Adds ~0.9s perceived launch latency for every returning authenticated user before home renders. |
| ST-4 | `src/app/_layout.tsx:205-207` and `:233-239` | startup | P2 | Auth-gate uses `setTimeout(…,100)` replace, and sign-out uses a 4-step retry ladder `[0,200,500,1200]`. | Timer-based navigation races the navigator; multiple pending timers are fragile and hard to reason about (comments acknowledge the race). |
| ST-5 | `src/app/_layout.tsx:390-411` | startup | — (GOOD) | Provider tree: `SafeAreaProvider → ThemeProvider → NavigationThemeProvider → StatusBar → ThemedBackground → AuthSessionProvider → LanguageProvider → ToastProvider → OfflineGate → RootNavigator`. | Sensible ordering (theme before nav; auth inside background). `reporting.init()` runs at module scope (`:363`). |
| BUN-1 | `app.config.js:38` + `app.json:65-70` | bundle | P1 | `asyncRoutes: { web:true, default:false }` → **native routes are NOT code-split**; all ~94 screens (incl. `react-native-maps` via `mapviewscreen.tsx:10` → `live-map.native.tsx:1`) are bundled into the single initial native chunk. | Largest startup bundle-size lever. Web splits routes; native does not. Enabling native async routes (or lazy-importing heavy screens) reduces initial bundle / parse time. |
| BUN-2 | `src/components/LazyBoundary.tsx:17,51`; exported `src/components/ui/index.ts:49` | bundle | P2 | `withLazy`/`LazyBoundary` (React.lazy wrapper) is defined & exported but **used by zero screens**. | Lazy machinery exists but is dead; no screen actually defers a heavy import through it. |
| BUN-3 | `src/lib/storage.ts:95`; `src/lib/push-notifications.ts:19` | bundle | — (GOOD) | `expo-image-manipulator` is dynamic-`import()`-ed on demand; `expo-notifications` is `require()`-d lazily (Expo-Go safety). | Heavy/native modules already deferred off the eager path. |
| BUN-4 | `src/components/ui/index.ts:8-49`; e.g. `(tabs)/home.tsx:21` | bundle | P2 | `ui/index.ts` is a barrel re-exporting 20 components; screens import from the barrel, pulling the whole `ui/` subtree (incl. `expo-image`, `expo-linear-gradient`) into every importer's graph. | Metro/RN tree-shaking is limited; barrel imports widen per-screen graphs. Low severity (components are small) but worth noting for the ui-kit migration. |
| DEP-1 | `package.json:53` vs `jest.config.js:16` | deps | P2 | `ts-jest` is a devDependency but jest transform uses `babel-jest` (`'^.+\\.(ts|tsx|js|jsx)$': ['babel-jest', …]`). | Unused dependency; removable. |
| DEP-2 | `package.json:27` | deps | P2 | `expo-symbols` — zero imports across `src` (grep: no match). | Unused (template default); removable. |
| DEP-3 | `package.json:28` | deps | P2 | `expo-system-ui` — zero imports; not referenced in `app.json`/`app.config.js` plugins. | Unused as configured; removable (or wire up to control Android cold-start bg color). |
| DEP-4 | `package.json:15` | deps | UNVERIFIED | `expo-font` — no direct import in `src`. | `@expo/vector-icons` (`package.json:6`) depends on `expo-font` as a peer/runtime need for glyph loading. **Confirm** by checking `node_modules/@expo/vector-icons/package.json` before removing — likely must stay. |
| DEP-5 | `package.json:45` | deps | UNVERIFIED | `@expo/ngrok` (dev) — no import in `src`. | May be consumed by `expo start` tunneling. **Confirm** whether the dev workflow uses it before removing. |
| CFG-1 | `package.json:32` (`react-native@0.86.3`), `package.json:9` (`expo@~57`) | config | — (GOOD) | Hermes is the default and only JS engine in RN 0.86 / Expo 57; absence of a `jsEngine` key is correct (JSC was removed in RN 0.80+). | Hermes: **YES** (implicit default). No change needed. |
| CFG-2 | (absent `newArchEnabled`) | config | — (GOOD) | New Architecture (Fabric) is always-on in RN 0.86 / Expo 57; no flag required. Absence is correct, not a gap. | New Arch: **YES** (implicit). |
| CFG-3 | `app.json:62` | config | P2 | `reactCompiler: false` and `experiments.typedRoutes: true`. | React Compiler (memoization) is available in SDK 57 but disabled — a missed perf opportunity (verify compatibility before enabling). |
| CFG-4 | `metro.config.js:9-18` + `src/app/_layout.tsx:40-45` | config | — (GOOD) | `drop_console` in production Metro minifier + runtime `console.*` no-op (non-DEV). | Production logging stripped at two layers. Good. |
| CFG-5 | `app.config.js:3,26-58` + `app.json` | config | P2 | Two config sources coexist; `app.config.js` spreads `baseConfig` then re-declares `plugins`, and `asyncRoutes` is duplicated in both `extra.router` (`app.json:65-70`) and the expo-router plugin options (`app.config.js:38`). | Duplication risk: the two `asyncRoutes` definitions can drift. `extra.router.asyncRoutes` is legacy; the plugin value is authoritative. Consolidate to avoid confusion. |

---

## 3. Counts / metrics

- **Route/screen files on disk:** 94 (excluding `src/app/_layout.tsx`, `src/app/(tabs)/_layout.tsx`, `src/app/+not-found.tsx`). Inventory claims 94 → **matches**.
- **`routes` table literals:** 98 distinct path strings → **all resolve to real files** (0 real misses).
- **Raw literal `router.push/replace/navigate('/…')` calls:** **44 total** — 37 in `src/app/**` screens, 7 in `src/lib`/infra (`sign-out.ts:40,68`, `navigation-history.ts:31,43`, `auth.ts:369`, `use-app-navigation.ts:200`, `_layout.tsx:236`).
- **`useRouter()` call sites:** 39.
- **Barrel files:** 1 (`src/components/ui/index.ts`).
- **Dynamic imports / lazy:** 2 real (storage.ts:95, push-notifications.ts:19); `withLazy` helper: 0 usages.
- **Unused dependencies:** **3 clear** (`ts-jest`, `expo-symbols`, `expo-system-ui`) + **2 UNVERIFIED** (`expo-font`, `@expo/ngrok`).
- **Hermes:** YES (implicit default, RN 0.86). **New Architecture:** YES (implicit). **React Compiler:** NO (`app.json:62`).
- **Native async/lazy routes:** OFF (`default:false`) → eager native bundle.

---

## 4. Quick wins (low effort / high impact)

1. **Remove 3 confirmed-unused deps** (`ts-jest`, `expo-symbols`, `expo-system-ui`) — `package.json:53,27,28`. After verifying `expo-font`/`@expo/ngrok`, prune those too.
2. **Reduce splash delay** — `splashscreen.tsx:185` 900ms → make it conditional (only for first-run / brand reveal), or drive it from session-ready instead of a fixed timer.
3. **Consolidate duplicate `asyncRoutes`** — drop the legacy `extra.router.asyncRoutes` (`app.json:65-70`), keep the plugin value (`app.config.js:38`) as single source of truth.
4. **Adopt `useAppNavigation` in the highest-traffic screens** — start with the tab-home replaces (NAV-3: `locationselectscreen.tsx:210`, `onboardingscreen.tsx:171`, `splashscreen.tsx:183`, `auth/login.tsx:55`) to regain `dismissAll`/history behavior with minimal churn.
5. **Trial native async routes** (BUN-1) behind a build to measure initial-bundle/parse reduction — single highest bundle lever.

---

## 5. Open questions / shared-change requests (for orchestrator)

- **OQ-1 (BUN-1, P1):** Is the target that native ships one monolithic initial bundle, or was `asyncRoutes.default:false` a deliberate stability choice (Expo Go / known async-route bugs)? Decision gates the biggest bundle win. Needs product/owner input; I did not change config.
- **OQ-2 (NAV-2/3):** Confirm whether `navigationHistory` is a required UX contract (back-gesture stack). If yes, the 37 screen-level raw pushes are real behavioral gaps, not just style. If history is best-effort, downgrade to P3 cleanup.
- **OQ-3 (DEP-4/5):** Need to inspect `node_modules/@expo/vector-icons/package.json` peer deps and the dev tunnel workflow to confirm `expo-font` / `@expo/ngrok` before removal — both marked UNVERIFIED.
- **OQ-4 (CFG-3):** `reactCompiler:false` — is there a known incompatibility (reanimated / legacy context) blocking it, or simply not yet trialed? Shared config file — I left it unchanged.
- **SHARED-1:** `app.json` and `app.config.js` are touched by other auditors (splash, plugins). My findings CFG-5/ST-1 propose edits there — flagged as **read-only for me**; orchestrator should arbitrate who edits these shared config files.
- **SHARED-2:** `src/components/ui/index.ts` barrel — ui-kit migration auditor likely owns it; BUN-4 note is advisory only.

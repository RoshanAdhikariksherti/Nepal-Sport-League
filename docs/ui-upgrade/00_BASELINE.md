# 00_BASELINE — Phase 0 Consolidated Audit

**Orchestrator merge** of the 5 Phase-0 read-only auditors. Branch `main`, baseline commit `69e1589`, date 2026-12-22.
⚠️ **Point-in-time snapshot.** The working tree is edited concurrently by other sessions (e.g. `memory_realtime_images.md` grew 49→201 lines mid-round as a concurrent pass expanded it). Re-verify any `file:line` before acting on it in a later phase.

Sources: `docs/ui-upgrade/audit/{nav_startup_bundle,data_network,lists_rendering,style_a11y,memory_realtime_images}.md`

---

## 1. Auditor status table

| Auditor | Output file | P0 | P1 | P2 | Headline |
|---|---|---|---|---|---|
| Nav | `audit/nav_startup_bundle.md` | 0 | 1 | 12 | Native routes not code-split (BUN-1); 44 raw `router.push` literals; splash 900ms hard-wait |
| Data | `audit/data_network.md` | 0 | 0 | 9 | Real `cachedRpc` layer exists but hot screens bypass it (D-10); chatslist waterfall (D-01) |
| Lists | `audit/lists_rendering.md` | 0 | 0 | 11 | Only 1 `React.memo` in repo; inline `renderItem` in ~32 files; index-in-key ×5 |
| Style | `audit/style_a11y.md` | 0 | 12 | 18 | 208 TouchableOpacity w/o role, 29/101 screens no `accessibilityRole`; `width:160` repeated 33×/28 files |
| Runtime | `audit/memory_realtime_images.md` | 0 | 0 | 1 (+5 P3) | Lifecycle hygiene **strong** — 20/20 realtime channels paired, 0 leaks; only Avatar missing `onError` |
| **Total** | | **0** | **13** | **~51** | + several P3 cosmetic + UNVERIFIED items |

**No P0 (crash / leak-now) found by any auditor.** The app is functionally healthy; the debt is performance, consistency, and accessibility — not correctness.

---

## 2. Cross-cutting themes (what actually matters)

1. **Design-system foundation is not yet a package.** `src/design-system/**` does **not** exist. The "kit" today is `src/components/ui/**` + `src/theme/**` (which are good — full token ramps, dark mode, persistence). The problem is **adoption**, not absence: 30 screens on kit `Screen` vs 29 raw `SafeAreaView` + 41 raw `TextInput`; 1131 raw `TouchableOpacity` vs `<Button>`; 55 hardcoded hex + 39 hardcoded rgba.

2. **Biggest single perf win = cache adoption (not new code).** `src/lib/query-cache.ts` (`queryWithCache`: 45s TTL, in-flight dedup, SWR, offline fallback) + `cachedRpc` already exist and are wired to invalidation — but home/leaderboard/teamprofile/chatslist/myteams still call `supabase.rpc` directly and refetch fully on every focus (D-10). Drop-in, low-risk.

3. **Biggest startup lever = native async routes (owner decision).** `asyncRoutes.default:false` (`app.config.js:38`) → all ~94 screens (incl. `react-native-maps`) in one eager native bundle (BUN-1, P1). Gated on an Expo-Go/stability tradeoff — needs product input.

4. **Accessibility is the largest P1 cluster (12 of 13 P1s).** Sub-44pt touch targets (incl. kit `Button sm`/`iconOnly` and `Chip`), icon-only buttons without labels, `Select` trigger with no `accessibilityRole`, and **106 `numberOfLines={1}`** against **3306 bilingual (`tx()`) calls** → Nepali/Devanagari strings clip silently.

5. **Magic-number drift.** `width:160` dropdown row hand-copied 33× across 28 files; off-scale `fontSize` (13 used 171×, not a token), `radii` (8/10), `padding` (14/10/28). No single source of truth.

6. **List memoization is thin.** `keyExtractor` on 40/40 FlatLists (good) + shared `listPerfProps` windowing (good), but rows aren't `React.memo`'d, `renderItem` is inline in ~32 files, and 5 data lists use index-in-key.

7. **Realtime/lifecycle is a strength, not a risk.** 20/20 channels torn down, all timers/listeners/auth-subs cleaned, setState-after-unmount guarded, images sized + cached. The only proposal is a **central `useRealtimeChannel` manager** to dedupe 3 double-subscribed tables (challenges/spot_posts/messages) and collapse 20 hand-rolled blocks.

---

## 3. P1 register (must-fix tier going forward)

| ID | Area | file:line | one-liner |
|---|---|---|---|
| BUN-1 | Nav | `app.config.js:38` | Native bundle monolith — no code-split; largest startup lever (owner-gated) |
| E1 | Style | 208 sites | `TouchableOpacity` missing `accessibilityRole` (worst: matchchat 16, userprofile 15, calendar 13) |
| A8 | Style | 7 modal files | `rgba(0,0,0,0.45–0.65)` overlays while `colors.scrim` token sits unused |
| C1/C2 | Style | repo | Only 30 screens on kit `Screen`; 29 raw `SafeAreaView`, 41 raw `TextInput` |
| A1/A2/A4 | Style | matchhistory/bracketscreen etc. | Status hex (`#10b981/#ef4444/#f59e0b`, active-tab `#ffffff`) bypass `success/danger/live/warningAccent/onPrimary` |
| D1/D2 | Style | appsettings, send-invitation | Local `SettingSwitch`/segmented tabs duplicate kit `SwitchRow`/`Segmented` (latter also lacks selected a11y state) |
| + 6 more Style P1 | Style | — | sub-44pt targets, icon-only no label, `numberOfLines={1}` vs Devanagari, `Select` trigger a11y, `GlobalErrorBoundary` dark-only, `width:160` non-centralized |

*(Full P1 detail in `audit/style_a11y.md` §2 and `audit/nav_startup_bundle.md` BUN-1.)*

---

## 4. Consolidated shared-change requests (orchestrator-only; screen squads may not edit these)

These are the **foundation** work for Phase 1–2. Nothing below has been applied — Phase 0 was read-only.

**Design-system (Agent-DesignSystem candidate):**
- Control-size tokens: `selectRowWidth`, `touchTargetMin: 44`, icon sizes (kills `width:160`×33 and sub-44 targets).
- `<IconButton>` primitive (44pt min, required `accessibilityLabel`, default `hitSlop`) → replace 16 hand-rolled `backBtn`/`iconBtn`/`closeBtn`/`headerBtn`.
- `<StatusPill>` (or `<Pill>` translucent variant) → kill duplicated result/status chips.
- Add a11y to existing primitives: `Select` trigger role+label, modal close label, `Card onPress` role; fix `Button sm`/`iconOnly` + `Chip` min-height → 44.
- Decide `commonStyles`/`createGlassStyles` legacy → consolidate into token ramp or deprecate.
- Font-scaling policy: `minHeight` over fixed `height` on text rows; consider `maxFontSizeMultiplier` for Devanagari.

**Data layer (Agent-DataLayer candidate):**
- Route hot uncached reads through `cachedRpc` (home, leaderboard, teamprofiledetail, chatslist, myteams) — drop-in.
- TTL policy decision (live-score screens may want < 45s).

**Lists (Agent-ListsImages candidate):**
- Shared **memoized list-row primitive** (stable `item`, `useCallback` handler, theme style) → fix L-01/L-06/L-07/L-08/L-11 once.

**Realtime (Agent-Realtime candidate):**
- Central `useRealtimeChannel(name, handlers, { debounceMs })` / manager — dedupe challenges/spot_posts/messages, guarantee cleanup, collapse 20 blocks.

**Nav / config (orchestrator ONLY — dependency & shared-config changes, one at a time):**
- Remove confirmed-unused deps `ts-jest`, `expo-symbols`, `expo-system-ui` (after verifying `expo-font`/`@expo/ngrok`).
- Consolidate duplicate `asyncRoutes` (`app.json extra.router` vs `app.config.js` plugin).
- Splash 900ms → conditional/session-driven.
- Native async-routes trial (BUN-1) — pending owner go.

---

## 5. Open questions requiring owner / product input (block later phases)

1. **BUN-1** — Is the native monolithic bundle intentional (Expo Go / known async-route bugs), or should we enable native async routes? (biggest bundle win)
2. **NAV-2/3** — Is `navigationHistory` a required UX contract? If yes, 37 screen-level raw pushes are behavioral gaps; if best-effort, downgrade to cleanup.
3. **CFG-3** — `reactCompiler:false`: any known reanimated/legacy-context blocker, or just not trialed?
4. **DEP-4/5** — `expo-font` / `@expo/ngrok`: confirm before removing (peer/dev-tooling).
5. **D-10** — Deliberate freshness reason for uncached leaderboard/home (always-live ranks), or just not migrated?
6. **D-08** — `home.tsx:134` early `return` inside `if (isFresh)`: intentional cache-hit short-circuit or misplaced cleanup? (confirm intent before touching)
7. **L-09** — Are `matchhistory`/`postopenspots`/`results`/`openchallenges` API `p_limit` values hard caps or first-pages of an infinite feed? (decides FlatList migration)
8. **GlobalErrorBoundary** — Should it be theme-aware or intentionally a pre-theme crash screen?

---

## 6. Baseline metrics snapshot

| Metric | Value |
|---|---|
| Route/screen files on disk | 94 (matches `SCREEN_INVENTORY.md`) |
| `routes` literals resolving to real files | 98/98 (0 misses) |
| Raw `router.push/replace('/literal')` | 44 (37 in screens) |
| `supabase.rpc` / `.from` call sites | 245 / 65 |
| Real `select('*')` over-fetches | 3 (7 others are `head:true` count-only) |
| FlatList / SectionList / FlashList | 40 / 0 / 0 |
| FlatLists missing `keyExtractor` | 0 |
| Index-in-key (data lists) | 5 |
| `React.memo` usage | 1 file |
| Hardcoded hex / rgba | 55 / 39 |
| Screens on kit `Screen` vs raw `SafeAreaView` | 30 vs 29 |
| Raw `TouchableOpacity` / `Pressable` / `Button` | 1131 / 17 / kit |
| `accessibilityRole`-less app files | 29 / 101 |
| `numberOfLines={1}` vs `tx()` bilingual calls | 106 vs 3306 |
| Realtime channels paired (created/cleaned) | 20/20 ✅ |
| Cache present | YES (custom `queryWithCache`, no react-query/SWR) |
| Hermes / New Arch / React Compiler | YES / YES / NO |

---

## 7. Recommended Phase-1 sequencing (for approval, not yet started)

Order per addendum: **DesignSystem → DataLayer → ListsImages → Realtime**, each behind `docs/ui-upgrade/CONTRACTS.md`, each reviewed by Reviewer-Foundation before merge. Dependency/config changes (deps, asyncRoutes, splash) are orchestrator-only and land alongside DesignSystem.

**Awaiting orchestrator approval to proceed to Phase 1.** No source code was changed in Phase 0.

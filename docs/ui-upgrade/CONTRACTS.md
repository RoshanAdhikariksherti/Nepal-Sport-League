# CONTRACTS.md — UI Upgrade Interface Contract (LOCKED v1)

**Status:** ✅ LOCKED (owner approved "as drafted" 2026-12-22). §9 resolutions recorded in §10 below and cross-checked against the Phase-1 deliverables actually on disk.
**Snapshot:** branch `main`, commit `69e1589`, 2026-12-22. ⚠️ Tree is edited concurrently — re-verify any `file:line`/signature before relying on it in Phase 1.
**Purpose:** the single source of truth agents code against, so squads don't block on each other. Existing signatures below are **read from the current source** (not invented). Items marked **[PROPOSED]** are new and need your sign-off.

---

## 0. Reconcile the addendum's `src/design-system/**` (decision needed)

The addendum says "Agent-DesignSystem owns `src/design-system/**`". That directory **does not exist**. The real foundation is:
- **Theme tokens:** `src/theme/colors.ts` (canonical; `src/theme/tokens.ts` is a deprecated re-export; `src/theme/styles.ts` = legacy `commonStyles` proxy + `createGlassStyles`; `src/theme/theme-context.tsx` = `ThemeProvider`/`useTheme`/`useThemeColors`).
- **Kit components:** `src/components/ui/**` (barrel `src/components/ui/index.ts`).

**Recommendation (needs your OK):** keep the kit where it is. Phase 1 **adds** the missing primitives/tokens into `src/components/ui/**` + `src/theme/colors.ts` (no mass re-import of 90+ screens), and optionally adds a thin `src/design-system/index.ts` **re-export facade** so the addendum's name resolves without churn. Squads import from `@/components/ui` (existing convention). *This avoids a 90-file import rewrite that would be pure risk.*

---

## 1. Theme tokens (current shape)

### 1.1 Colors — `ThemeColors` (interface in `colors.ts:17`), 2 themes `white`/`black`
Access: `const { colors, isDark } = useTheme()` or `useThemeColors()`. Module `colors` singleton (`colors.ts:330`) is mutated by `applyLegacyTheme` for inline reads; **prefer the hook** for new code.

Semantic keys squads must use (never raw hex):
`primary` `primaryHover` `primaryLight` `primarySoft` `onPrimary` `secondary`
`accent` `accentSoft` `accentGreen` `accentDeep` `accentEmerald`
`success`/`successSoft` · `warning`/`warningSoft` · `warningAccent` · `danger`/`dangerSoft`/`dangerText`/`dangerBorder`/`dangerSurface` · `info`/`infoSoft` · `live`
`background` `backgroundDeep` `backgroundAlt` `surface` `surface2` `surface3` `surfaceAlt` `surfaceMuted` `surfaceActive` `surfaceNeutral` `elevated` `cardBg` `cardSubtle`
`text` `textSecondary` `textMuted` `textFaint` `textSoft` `textInverse` `textAccent` `textPlaceholder` `mutedText` `cardText`
`border` `borderStrong` `borderHairline` `borderMuted` `divider` `trackNeutral` `phoneBorder`
`scrim` (modal overlay — **currently under-used, see §7 A11Y-1**) `bgOverlay` `glow` `mapBackground`/`mapText`/`mapSurface`/`mapInk` `stadiumSky`/`stadiumGlow`
Legacy brand/ink ramps (`brand900…50`, `ink900…50`) exist for compat — **do not use in new code**.

**[PROPOSED] semantic aliases for status hex** (kills matchhistory/bracketscreen raw hex): result states map to `success`/`danger`/`warningAccent`/`live`; gender/division → shared `DivisionPill` (already exists in `src/components/teams/TeamSharedUI.tsx`) or `Pill` variants. Documented brand constant pattern: `WHATSAPP_GREEN = '#25D366'` (allowed, single source).

### 1.2 Non-color ramps (all `as const`, exported from `colors.ts`)
- **`spacing`** `xs:4 sm:8 md:12 base:16 lg:20 xl:24 xxl:32 xxxl:40 huge:48 section:32`
- **`radii`** `xs:6 sm:9 md:12 lg:16 xl:22 pill:999`
- **`shadows`** `none sm md lg xl` (each a full RN shadow+elevation object)
- **`fontSize`** `label:10.5 caption:11 small:12.5 body:14 h3:16 h2:19 h1:26 display:34`
- **`fontWeight`** `regular:'400' medium:'500' semibold:'600' bold:'700' extrabold:'800'`
- **`lineHeight`** `tight:1.15 snug:1.35 normal:1.55 relaxed:1.7`

**[PROPOSED] `control` token (new, in `colors.ts` or new `src/theme/sizes.ts`):**
```ts
export const control = {
  touchTargetMin: 44,   // enforceable min for any tappable
  selectRowWidth: 160,  // replaces the 33× hand-copied width:160
  iconSm: 16, iconMd: 20, iconLg: 24,
} as const;
```
**[PROPOSED] off-scale ramp decision:** `fontSize 12/13/15` and `radii 8/10` are used heavily (13 used 171×) but aren't tokens. Either add them to the ramp or codemod to nearest token. **Recommend: add `fontSize.note:13` + `radii.sm2:8`/`radii.md2:10`** rather than rewrite 900+ call sites. (Your call.)

### 1.3 Layout / responsive — `src/lib/responsive.ts`
`layout = { appMaxWidth:920, wideMaxWidth:880, contentMaxWidth:760, formMaxWidth:520, chatMaxWidth:760, breakpoints:{tablet:700,desktop:1024}, gutter:16, compactGutter:12 }`.
`useResponsive() → { width, height, isCompact(<360), isTablet, isDesktop, columns(1|2|3), gutter }`.
Helpers `screenColumn`/`wideColumn`/`formColumn`. **Grid convention:** FlatList → `numColumns={columns}` + `columnWrapperStyle` + `key={…-${columns}}`; `.map` → card `width: columns>1 ? '47%' : '100%'` in a `flexWrap` row.

---

## 2. Core component props (current, exact) — import from `@/components/ui`

| Component | Signature (key props) | file |
|---|---|---|
| `Screen` | `{ children, header?, contentStyle?, scrollViewProps?, scroll?=true }` — provides ThemedBackground + SafeArea + KeyboardAvoiding + `contentMaxWidth` centering | Screen.tsx |
| `ScreenHeader` | `{ title, subtitle?, left?, right?, style? }` | PageHead.tsx |
| `PageHead` | `{ title, subtitle?, eyebrow?, actions?, style? }` | PageHead.tsx |
| `ListRow` | `{ title, subtitle?, meta?, avatar?, actions?, onPress?, style? }` | PageHead.tsx |
| `Button` | `{ label?, onPress?, variant?:'primary'|'soft'|'outline'|'ghost'|'danger'|'warn', size?:'sm'|'md'|'lg', icon?, iconRight?, loading?, disabled?, block?, iconOnly?, style?, accessibilityLabel? }` — has `accessibilityRole="button"` + state | Button.tsx |
| `Card` | `{ children, variant?:'default'|'flush'|'accent', style?, onPress? }` | Card.tsx |
| `CardHead`/`SectionTitle`/`Divider` | title/subtitle/actions (SectionTitle also `titleColor?`) | Card.tsx |
| `Input`/`TextArea` | `{ value, onChangeText, placeholder?, label?, error?, required?, hint?, multiline, secureTextEntry?, keyboardType?, autoCapitalize?, autoComplete?, autoCorrect?, maxLength?, editable?, leftIcon?, rightIcon?, onRightIconPress?, onSubmitEditing?, returnKeyType?, style? }` — wraps `Field`, `minHeight:44` | Form.tsx |
| `SwitchRow` | `{ label, sublabel?, value, onValueChange, disabled?, style? }` | Form.tsx |
| `Select` | `{ value: string|null, options: SelectOption[], onChange:(v:string)=>void, placeholder?, label?, error?, searchable?, disabled?, style? }` — iOS ActionSheet / Android Modal; **value/onChange are strings** (coerce numeric ids) | Select.tsx |
| `SelectOption` | `{ value:string, label:string, sublabel?, icon? }` | Select.tsx |
| `Chip`/`ChipGroup`/`Segmented`/`Tabs` | Chip `{label,selected?,onPress?,disabled?}`; Segmented/Tabs `{options/tabs:{label,value}[], value, onChange}` | Chip.tsx |
| `Pill` | `{ label, variant?:'default'|'warn'|'danger'|'info'|'muted'|'live'|'success', icon?, style? }` | Pill.tsx |
| `Avatar` | `{ name, size?:'sm'|'md'|'lg'|'xl', imageUrl?, sport?, style? }` | Avatar.tsx |
| `EmptyState` | `{ emoji?, title, subtitle?, actions?, style? }` | Feedback.tsx |
| `ErrorState` | `{ title?='Something went wrong', message, retryLabel?='Try again', onRetry?, style? }` | Feedback.tsx |
| `Skeleton` | `{ lines?=1, variant?:'line'|'card'|'circle', width?, height?, style? }` | Feedback.tsx |
| `CachedImage` | `{ source: string|{uri}|number|null, style, containerStyle?, fallbackIcon?, fallbackStyle?, aspectRatio?, priority?, contentFit?, transition?, cachePolicy?, placeholder?, accessibilityLabel? }` | CachedImage.tsx |
| `MetricCard`/`StatInline`/`KeyValue` | metric display | Metric.tsx |
| `Toast` | `useToast()`/`showToast()` — non-interactive feedback standard | Toast.tsx |

### [PROPOSED] additions (Phase 1, DesignSystem)
- **`IconButton`** — `{ icon, onPress, accessibilityLabel (required), size?:'sm'|'md'|'lg', variant?, hitSlop?=8 }`, min **44×44**, `accessibilityRole="button"`. Replaces 16 hand-rolled `backBtn`/`closeBtn`/`iconBtn`.
- **`StatusPill`** — OR extend `Pill` with a translucent-bg variant for result/live chips. Kills duplicated pills.
- **a11y deltas on existing primitives:** `Select` trigger → `accessibilityRole="button"` + label announcing selected value; `Select` modal close → `accessibilityLabel="Close"`; `Card onPress` → `accessibilityRole="button"`; raise `Button sm`/`iconOnly` and `Chip` to `touchTargetMin`.
- **`MemoListRow`** — see §4.

---

## 3. Query-key conventions (current, from `queries.ts`/`query-cache.ts`)

- **Cache engine:** `queryWithCache<T>(key, fetcher, { ttlMs?, staleWhileRevalidate?, offlineFallback?=true })` — Map-backed, **default TTL 45s** (`DEFAULT_CACHE_TTL_MS`), in-flight dedup, SWR, offline stale fallback. `getCached`/`getStale`/`setCached`/`invalidateCache(prefix)`/`clearQueryCache`.
- **RPC read:** `cachedRpc<T>(fn, params?, ttlMs?, keyOverride?, forceFresh?) → Promise<{data,error}>` — **drop-in for `supabase.rpc(...).then()`**. Key = `rpc:${fn}:${sortedParams}` (`rpcKey`). `forceFresh` invalidates that key first.
- **Key namespaces (convention):**
  - `rpc:<fn>:<k=v&…>` — every cached RPC (auto).
  - `nearby:grounds` — custom geo cache (see `invalidateGrounds`).
  - Prefix invalidation via `invalidateCache('rpc:<fn>')`.
- **Named invalidators** (call at mutation sites): `invalidateMatches/Leagues/Teams/Challenges/Players/LiveScores/Home/Grounds` + broad `invalidateBrowse()`. Wired into `rpc.ts` mutation sites.
- **Session wipe:** `session-caches.ts` clears all caches on sign-out.
- **Convention for squads:** reads that can repeat on focus SHOULD go through `cachedRpc`; direct `supabase.rpc` stays legal (repo norm) but must justify freshness. **Never cache errors** (engine already throws-through). **Never change RPC names/args/schemas** — caching is transport only.

---

## 4. List wrapper API [PROPOSED]

Current building blocks (keep): `listPerfProps` (`initialNumToRender:10, maxToRenderPerBatch:10, updateCellsBatchingPeriod:50, windowSize:7, removeClippedSubviews:android`) + `listEndReachedThreshold:0.6` from `src/lib/list-perf.ts`; `usePaginatedList` hook (`src/hooks/use-paginated-list.ts`); `useResponsive` columns.

Proposed thin wrapper (additive, adoptable screen-by-screen):
```ts
// stable, memoized row + windowing + key rules in one place
export const MemoListRow = React.memo(function MemoListRow(props: ListRowProps) { … });

export type ListSpec<T> = {
  data: T[]; loading: boolean; error: unknown;
  keyOf: (item: T) => string;                 // STABLE id, never index
  renderItem: (item: T) => ReactNode;         // must be useCallback'd
  extraData?: unknown;                        // trigger re-render on state it reads
  numColumns?: number;                        // from useResponsive().columns
  onEndReached?: () => void;                  // infinite scroll
  skeleton?: number;                          // rows to show while loading
};
```
**Rules:** FlatList for growable lists; `.map` only when hard-capped ≤ ~50 (then still stable keys + memo rows); `keyExtractor` = entity id (drop `-${index}`); `renderItem` via `useCallback`; row components `React.memo`; inline object styles inside items hoisted to `useMemo`/StyleSheet.

---

## 5. Image wrapper API (current — enforce, don't reinvent)

- **All network images** → `CachedImage` (or `Avatar` for avatars/logos). Both are `expo-image` with `cachePolicy='memory-disk'`, blurhash placeholder, `recyclingKey`, `transition`, `onError` fallback (CachedImage; **[PROPOSED]** add same `onError`→initials to `Avatar`).
- **Fixed dimensions required** — pass `style={{width,height}}` or `aspectRatio`; no unbounded network images.
- **URLs** via `storage.ts` `getImageUrl(path)` — a **pure synchronous** Cloudinary builder (`f_auto,q_auto`), returns stable public URLs, **not** signed/expiring. So per-row `getImageUrl` is **not** N+1 (auditor D-09) — do not "fix" it.
- **Uploads** already resize+compress client-side (`storage.ts` `compressImage`).
- **[PROPOSED]** optional `thumb` size preset so feeds request small Cloudinary transforms instead of full images.

---

## 6. Realtime manager API [PROPOSED]

Current pattern (works, but hand-rolled 20×): `supabase.channel(name).on('postgres_changes', {event,schema:'public',table,filter?}, cb).subscribe(realtimeStatusLogger(name))` inside `useFocusEffect`, cleanup `scheduled.cancel(); supabase.removeChannel(channel)`, debounce 900ms (`src/lib/realtime-service.ts:183-193`).

Proposed central hook (Phase 1 Realtime deliverable):
```ts
export function useRealtimeChannel(opts: {
  name: string;                    // unique per mount (StrictMode-safe suffix)
  table: string;
  event?: '*' | 'INSERT' | 'UPDATE' | 'DELETE';
  filter?: string;                 // e.g. `conversation_id=eq.${id}`
  onEvent: (payload) => void;
  debounceMs?: number;             // default 900
  enabled?: boolean;               // gate on isSupabaseConfigured + focus
}): void;                          // owns subscribe + guaranteed removeChannel
```
**Rules:** focus-gated subscribe/unsubscribe; AppState pause; merge events into cache (call the matching `invalidate*`), never refetch whole list per event; dedupe same-table channels where two screens mount together (challenges/spot_posts/messages — auditor R-01/02/03). **No backend/schema change** — publication membership is DB-side, out of scope.

---

## 7. Performance budgets [PROPOSED — needs your sign-off; Phase 4 fills real numbers]

Grounded in the repo's existing 2G / low-end-Android intent (`network-resilience-2g.test.ts`, `list-perf` rationale). All runtime numbers **not yet measured** — Phase 4 Measure agent records actuals or marks "not measured" if no device.

**Startup**
- Cold start (app launch → splash hidden → first interactive home): target **≤ 4.0s** low-end Android, **≤ 2.0s** warm/reload.
- Splash onward: remove fixed 900ms wait → session-ready driven (NAV ST-3).

**Per-screen open**
- Network round-trips on open: **≤ 5** for heavy list/detail screens; **0** on a warm cache hit within TTL.
- No waterfall deeper than **2 sequential stages** (parallelize independent calls — auditor D-01).
- No N+1 (per-row network). Per-row `getImageUrl` exempt (sync, D-09).
- First contentful (skeleton → data): **≤ 1.5s** cached, **≤ 3s** cold on 2G.

**Scroll / render**
- **≥ 55 FPS** sustained on a 50-row list (target 60); no JS frame > **16ms** during scroll.
- `renderItem` stable + rows memoized; inline object styles in items = **0**.
- Mount-time synchronous loops ≤ **8ms**.

**Memory / lifecycle**
- **0 leaked** realtime channels / timers / listeners / auth-subs after unmount (currently 20/20 paired — keep it).
- After 20 back-and-forth navigations: heap growth **≤ 30MB**, no retained closed channels.

**Images**
- Fixed dimensions; delivered **≤ 200KB** each on 2G (`f_auto,q_auto` + [PROPOSED] thumb preset); blurhash placeholder so no layout shift.

**Bundle**
- Initial native JS bundle: measure baseline, target **−20%** via native async routes (BUN-1) + removing dead `withLazy`/unused deps — **pending your async-routes decision**.

**Cache**
- Hot reads (`list_my_matches`, `search_teams`, `search_players`, `player/team_leaderboard`, `get_my_home`) served from `cachedRpc` within TTL; live-score/challenge paths keep short TTL (10s, already used).

**A11Y budgets**
- Touch targets **≥ 44×44** (0 sub-44 named buttons).
- `accessibilityRole` on **100%** of interactive elements; icon-only **100%** labelled.
- `numberOfLines={1}` on translatable strings → **0** (use 2 or wrap + `minHeight`); Devanagari-safe.
- Modal overlays use `colors.scrim`, not raw `rgba(0,0,0,…)`.

---

## 8. Squad rules (binding)

- Squads own **only their screen files + screen-specific components**. Shared files (this contract's owners: `src/theme/**`, `src/components/ui/**`, `src/lib/{queries,query-cache,list-perf,realtime-service,storage,supabase}.ts`, `package.json`, `app.json`, `app.config.js`, configs, `_layout.tsx`) are **READ-ONLY** for squads → request via `docs/ui-upgrade/SHARED_CHANGE_REQUESTS.md`.
- **Same route, same behavior, same RPC names/args/schemas/RLS** — no backend contract changes.
- Dependency/config changes: **orchestrator only**, one at a time, after Expo SDK 57 / Expo Go compatibility check.
- No agent certifies itself — every squad output passes the 4 reviewers (Contract / Perf / UX-A11y / QA) before merge.
- **Definition of Done** per screen = the 10-item §Phase-3 checklist in the addendum, evaluated against the APIs above.

---

## 9. Open decisions I need from you before Phase 1

1. **§0 location** — keep kit at `src/components/ui` + optional `src/design-system` re-export facade? (recommended) or a real move?
2. **§1.2 off-scale ramp** — add `fontSize.note:13`/`radii.sm2:8`/`radii.md2:10` tokens (cheap) vs codemod to existing ramp (cleaner, riskier)?
3. **§7 budgets** — approve the proposed numbers, or adjust targets?
4. **BUN-1 native async routes** — enable (bundle win) or keep off (Expo Go stability)?
5. **navigationHistory** — hard contract (→ fix 37 raw pushes) or best-effort (→ downgrade)?
6. **cachedRpc on leaderboard/home** — always-live ranks requirement, or cache within TTL OK?
7. **reactCompiler** — trial-enable in Phase 1, or leave off?

---

## 10. LOCKED decisions (approved "as drafted" — recommended defaults) & Phase-1 reality

Owner approved the contract as drafted. The §9 decisions are resolved to the **recommended** options, and Phase 1 was executed against them. Verified on disk (this orchestrator, 2026-12-22): `tsc --noEmit` = 0 · `jest` = **503 passed / 45 suites** (baseline was 455/37 → +48 tests, 0 regressions) · foundation barrels wired.

| # | §9 decision | Locked resolution | Evidence on disk |
|---|---|---|---|
| 1 | §0 kit location | **Keep `src/components/ui`** + thin `src/design-system/index.ts` re-export facade (no 90-file move). | `src/design-system/index.ts` re-exports `@/components/ui` + `@/theme/colors` |
| 2 | §1.2 off-scale ramp | **Added tokens** (no codemod): `fontSize.note:13`, `radii.sm2:8`, `radii.md2:10`. | present in `colors.ts` ramp |
| — | §1.2 `control` token | **Added** `{ touchTargetMin:44, selectRowWidth:160, iconSm/Md/Lg }`. | `colors.ts:385` |
| — | §2 proposed additions | **Shipped:** `IconButton`, `StatusPill`, a11y deltas, `MemoListRow`. | `ui/IconButton.tsx:39`, `ui/StatusPill.tsx:21`, `ui/VirtualizedList.tsx:65`, all exported from barrel |
| 3 | §7 budgets | **Approved as targets**, recorded in `BUDGETS.md`. All runtime numbers **UNMEASURED** (no device) — Phase 4 fills actuals or marks "not measured". | `docs/ui-upgrade/BUDGETS.md` |
| 4 | BUN-1 native async routes | **KEPT OFF** — needs device smoke test; not enabled blind. | `app.config.js` unchanged for this |
| 5 | navigationHistory | **Best-effort** (not a hard gate) → 37 raw pushes are Phase-3 cleanup. | — |
| 6 | cachedRpc on leaderboard/home | **Cache within TTL OK** (DataLayer extended `query-cache`, opt-in persistence OFF). | `src/lib/{queries,query-cache}.ts` |
| 7 | reactCompiler | **LEFT OFF** — Phase-4 trial only, after device tests. | — |

**§4/§5/§6 foundation APIs shipped (additive, adoptable screen-by-screen):** `VirtualizedList`+`MemoListRow`+`ListSpec` (`ui/VirtualizedList.tsx`), `useRealtimeChannel`+refcounted `realtime-manager` (`hooks/use-realtime-channel.ts`, `lib/realtime-manager.ts`), `useNetworkStatus`/`prefetch`/`optimisticCall` (`hooks/use-network-status.ts`, `lib/prefetch.ts`, `lib/optimistic.ts`).

**Binding for Phase 3:** the per-screen Definition-of-Done is §7 budgets + §2/§4/§5/§6 APIs. Squads stay inside their owned screen files; shared foundation files above are READ-ONLY → request via `SHARED_CHANGE_REQUESTS.md`. No backend contract changes.

> ⚠️ Orchestrator note: Phase 1 was **already complete on disk** when this turn's approval arrived (concurrent-session execution). The foundation agents were **not re-dispatched** — doing so would have clobbered verified work. This lock reflects the shipped reality, not a fresh run.

# ListsImages — Phase 1 foundation report

**Agent:** Agent-ListsImages (3rd Phase-1 foundation agent)
**Decision honored:** tuned `FlatList` only — **no FlashList dependency added** (dependency changes are orchestrator-only, pending device/Expo-Go compat check).

## Files created / changed

- **CREATE** `src/components/ui/VirtualizedList.tsx`
  - `MemoListRow` (memoized generic row) — `VirtualizedList.tsx:65`
  - `ListSpec<T>` (the CONTRACTS §4 prop contract) — `VirtualizedList.tsx:68`
  - `VirtualizedList<T>` (the wrapper) — `VirtualizedList.tsx:116`
- **CHANGE (additive)** `src/lib/list-perf.ts`
  - `getItemLayout(height, separatorLength?)` — fixed-height row layout helper — `list-perf.ts:36`
  - `buildKeyExtractor<T>(keyOf)` — id-based keyExtractor factory (ignores index) — `list-perf.ts:56`
  - Existing exports (`listPerfProps`, `listEndReachedThreshold`) untouched.
- **CHANGE (additive)** `src/components/ui/index.ts` — export `VirtualizedList`, `MemoListRow`, type `ListSpec`.
- **UNCHANGED** `src/components/ui/CachedImage.tsx` — see "Shared request" below (a `thumb` prop needs the storage.ts URL transform, so it was left untouched to avoid a misleading no-op).
- **CREATE** `src/components/ui/VirtualizedList.test.tsx` — 6 tests.

## API

### `MemoListRow`
`React.memo` row honoring CONTRACTS §4. Generic so the item type flows through.
```ts
MemoListRow<T>({ item, renderItem, onPress?, style? })
```
Re-renders only when `item` or a stable callback changes. `renderItem`/`onPress` must be `useCallback`'d by the caller (the wrapper already stabilizes `renderItem` internally).

### `VirtualizedList<T>` (implements `ListSpec<T>`)
```ts
{
  data: T[]; loading: boolean; error?: unknown;
  keyOf: (item: T) => string;          // STABLE id — never index (enforced)
  renderItem: (item: T) => ReactNode;  // wrapped in a stable useCallback internally
  extraData?: unknown;                 // trigger row re-render on state a row reads
  numColumns?: number;                 // from useResponsive().columns
  columnWrapperStyle?; contentContainerStyle?; style?;
  onEndReached?: () => void;           // infinite scroll, debounced (fires once)
  skeleton?: number;                   // rows while loading first page (default 6)
  skeletonVariant?: 'line' | 'card';   // default 'line'
  ListHeaderComponent?; ListEmptyComponent?;  // element or component
  onRetry?: () => void;                // shown on ErrorState
  getItemLayout?;                      // from list-perf getItemLayout (fixed rows only)
}
```
Behavior:
- Always spreads `listPerfProps` + `listEndReachedThreshold` from `list-perf.ts`.
- `keyExtractor` = `buildKeyExtractor(keyOf)` → returns `keyOf(item)` and **ignores the index argument** (index keys are the root cause of the app's blank/janky cells; documented in `buildKeyExtractor`).
- `renderItem` is wrapped in an internal `useCallback` keyed on the caller's `renderItem`, so callers don't have to.
- `loading && data.length === 0` → renders `skeleton` `Skeleton` rows (variant `line`/`card`), **no spinner**.
- `error && data.length === 0` → renders `ErrorState` with `onRetry`.
- empty (not loading) → provided `ListEmptyComponent` or a default `EmptyState title="Nothing here yet"`.
- `numColumns` + `columnWrapperStyle` supported; FlatList `key={`vl-${columns}`}` forces a clean remount when the responsive column count changes (CONTRACTS §1.3 grid convention).
- `onEndReached` debounced 250ms via `@/lib/debounce`, cancelled on unmount / callback change.
- **No data fetching inside** — screens keep owning fetch via `cachedRpc`. Thin, typed, additive.

### Copy-paste usage for squads (Phase 3 adoption)
```tsx
import { useCallback } from 'react';
import { VirtualizedList } from '@/components/ui';
import { getItemLayout } from '@/lib/list-perf';
import { useResponsive } from '@/lib/responsive';

const ROW_H = 74; // only pass getItemLayout for uniform rows

function SquadsList({ data, loading, error, onEndReached, onRetry, onPressSquad }) {
  const { columns, gutter } = useResponsive();
  const renderItem = useCallback(
    (s: Squad) => <SquadRow squad={s} onPress={onPressSquad} />,
    [onPressSquad],
  );
  return (
    <VirtualizedList<Squad>
      data={data}
      loading={loading}
      error={error}
      keyOf={(s) => s.id}
      renderItem={renderItem}
      numColumns={columns}
      columnWrapperStyle={{ gap: gutter, paddingHorizontal: gutter }}
      onEndReached={onEndReached}
      onRetry={onRetry}
      skeleton={8}
      skeletonVariant="card"
      getItemLayout={getItemLayout(ROW_H)}
    />
  );
}
```

## Shared request raised
`docs/ui-upgrade/SHARED_CHANGE_REQUESTS.md` → **OPEN** request for `src/lib/storage.ts`: add a pure sync `getThumbUrl(path, widthPx)` (Cloudinary `w_,c_limit,q_auto,f_auto` on top of `getImageUrl`). Needed before a meaningful `CachedImage thumb?: boolean` prop exists (CONTRACTS §5 [PROPOSED]). CachedImage was intentionally left untouched so no misleading no-op lands.

## Skipped / notes
- **FlashList:** not added (orchestrator decision — dependency + Expo-Go compat).
- **CachedImage `thumb`:** skipped — requires the storage.ts helper above; would be a no-op otherwise.
- **Test approach:** `jest.setup.js` globally stubs `react-native` to only `{ Platform }` (node env, no jest-expo preset). The test file overrides that mock locally with minimal host components (`View`/`Text`/`Pressable`/`FlatList` via `jest.requireActual('react')` + `displayName`) and renders with `react-test-renderer`. Asserts: (1) `buildKeyExtractor` returns the entity id and ignores the index; (2) the `keyExtractor` handed to `FlatList` is id-based (same item at different indices → same key); (3) `loading` with empty data renders N `Skeleton` rows and mounts **no** `FlatList`; (4) loaded-empty renders a `ListEmptyComponent`; (5) `getItemLayout` math.

## Verification
- `npx tsc --noEmit` → **0 errors**.
- `npx eslint src/components/ui src/lib/list-perf.ts` → **0 errors** (0 new warnings on my files).
- `npx jest --runInBand` → **492 passed / 44 suites** (was 486 / 43; +6 from `VirtualizedList.test.tsx`, no regressions).

import {
  isValidElement,
  memo,
  useCallback,
  useEffect,
  useMemo,
  type ComponentType,
  type ReactElement,
  type ReactNode,
} from 'react';
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import {
  buildKeyExtractor,
  listEndReachedThreshold,
  listPerfProps,
} from '@/lib/list-perf';
import { debounce } from '@/lib/debounce';

import { EmptyState, ErrorState, Skeleton } from './Feedback';

/** Anything FlatList accepts for ListHeaderComponent / ListEmptyComponent. */
type ListSlot = ReactElement | ComponentType<unknown> | null | undefined;

/**
 * Default number of skeleton rows shown while a list is loading its first page.
 * Roughly one screen of content so the layout doesn't jump when data arrives.
 */
const DEFAULT_SKELETON_ROWS = 6;

/** Multi-column cell child must flex to share the row width equally. */
const FLEX_ROW: ViewStyle = { flex: 1 };

/**
 * Memoized list row. Wrap each item's content in this so a parent re-render
 * (e.g. `extraData` churn, a single row updating) does NOT re-render every row.
 *
 * CONTRACTS §4: `renderItem` and `onPress` must be stable (a `useCallback`'d
 * function); when they are, `React.memo`'s shallow compare skips the row.
 * Generic, so squads keep their item type through to the render function.
 */
interface MemoListRowProps<T> {
  item: T;
  renderItem: (item: T) => ReactNode;
  onPress?: (item: T) => void;
  onLongPress?: (item: T) => void;
  accessibilityLabel?: (item: T) => string;
  style?: StyleProp<ViewStyle>;
}

function MemoListRowInner<T>({
  item,
  renderItem,
  onPress,
  onLongPress,
  accessibilityLabel,
  style,
}: MemoListRowProps<T>) {
  const content = renderItem(item);
  const interactive = Boolean(onPress || onLongPress);
  if (!interactive) {
    return <View style={style}>{content}</View>;
  }
  return (
    <Pressable
      onPress={onPress ? () => onPress(item) : undefined}
      onLongPress={onLongPress ? () => onLongPress(item) : undefined}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={accessibilityLabel ? accessibilityLabel(item) : undefined}
      style={style}
    >
      {content}
    </Pressable>
  );
}

export const MemoListRow = memo(MemoListRowInner) as typeof MemoListRowInner;

/** The prop contract the wrapper implements (CONTRACTS §4). */
export interface ListSpec<T> {
  data: T[];
  loading: boolean;
  error?: unknown;
  /** Stable entity id — NEVER the array index (CONTRACTS §4). */
  keyOf: (item: T) => string;
  renderItem: (item: T) => ReactNode;
  /** Pass any state a row reads so the list knows to re-render rows. */
  extraData?: unknown;
  /** From `useResponsive().columns`. */
  numColumns?: number;
  columnWrapperStyle?: StyleProp<ViewStyle>;
  contentContainerStyle?: StyleProp<ViewStyle>;
  /** Forwarded to FlatList — search screens set 'handled' to tap a result with the keyboard open. */
  keyboardShouldPersistTaps?: 'never' | 'always' | 'handled';
  /** Infinite-scroll callback; debounced internally so it fires once. */
  onEndReached?: () => void;
  /** Pull-to-refresh (screen owns the fetch); renders an RN RefreshControl. */
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Accent colour for the RefreshControl spinner (defaults to a neutral tint). */
  refreshTintColor?: string;
  /** Rows to render while loading the first page (default 6). */
  skeleton?: number;
  skeletonVariant?: 'line' | 'card';
  ListHeaderComponent?: ListSlot;
  ListFooterComponent?: ListSlot;
  ListEmptyComponent?: ListSlot;
  onRetry?: () => void;
  /** Long-press a row (e.g. mute a chat). Keep it stable (useCallback). */
  onLongPress?: (item: T) => void;
  /** Per-row screen-reader label; keep it stable. */
  rowAccessibilityLabel?: (item: T) => string;
  /** Fixed-height layout from `getItemLayout` — only for uniform rows. */
  getItemLayout?: (data: unknown, index: number) => { length: number; offset: number; index: number };
  /**
   * Style applied to each row wrapper. When `numColumns > 1` the wrapper
   * automatically gets `flex: 1` so cards share the row width equally (the
   * standard RN multi-column fix) — this prop adds to it (e.g. margins).
   */
  rowStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
}

function renderSlot(slot: ListSlot): ReactNode {
  if (!slot) return null;
  if (isValidElement(slot)) return slot;
  const Slot = slot as ComponentType<unknown>;
  return <Slot />;
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  return 'Could not load this list. Check your connection and try again.';
}

/**
 * Thin, typed FlatList wrapper that bakes in the list-performance contract:
 * virtualization tuning, stable id-based keys, memoized rows, skeleton-on-load,
 * error/empty states and a debounced infinite-scroll handler.
 *
 * It does NOT fetch data — screens keep owning their fetch (via `cachedRpc`) and
 * pass `data` / `loading` / `error` / `onEndReached` in. Adoptable screen by
 * screen; nothing here changes an existing screen until it opts in.
 */
const DefaultEmpty = () => <EmptyState title="Nothing here yet" />;

export function VirtualizedList<T>({
  data,
  loading,
  error,
  keyOf,
  renderItem,
  extraData,
  numColumns,
  columnWrapperStyle,
  contentContainerStyle,
  keyboardShouldPersistTaps,
  onEndReached,
  refreshing,
  onRefresh,
  refreshTintColor,
  skeleton = DEFAULT_SKELETON_ROWS,
  skeletonVariant = 'line',
  ListHeaderComponent,
  ListFooterComponent,
  ListEmptyComponent,
  onRetry,
  onLongPress,
  rowAccessibilityLabel,
  getItemLayout: rowLayout,
  rowStyle,
  style,
}: ListSpec<T>) {
  const keyExtractor = useMemo(() => buildKeyExtractor(keyOf), [keyOf]);

  // Column count drives the per-row flex (multi-column grids need flex:1 on the
  // cell child). Computed before renderRow so the row wrapper style is stable.
  const columns = numColumns ?? 1;

  const computedRowStyle = useMemo(
    () => (columns > 1 ? [FLEX_ROW, rowStyle] : rowStyle),
    [columns, rowStyle],
  );

  // Stable renderItem for FlatList: recreates only when the caller's renderItem
  // changes, so memoized rows keep their identity across unrelated re-renders.
  const renderRow = useCallback(
    ({ item }: { item: T; index: number }) => (
      <MemoListRow
        item={item}
        renderItem={renderItem}
        onLongPress={onLongPress}
        accessibilityLabel={rowAccessibilityLabel}
        style={computedRowStyle}
      />
    ),
    [renderItem, onLongPress, rowAccessibilityLabel, computedRowStyle],
  );

  // Debounce infinite-scroll so a fast fling fires the page fetch once. Rebuilt
  // only when the screen's onEndReached changes (it should be useCallback'd).
  const debouncedEnd = useMemo(
    () => (onEndReached ? debounce(() => onEndReached(), 250) : null),
    [onEndReached],
  );
  useEffect(() => () => debouncedEnd?.cancel(), [debouncedEnd]);
  const handleEndReached = useCallback(
    () => debouncedEnd?.run(),
    [debouncedEnd],
  );

  // Pull-to-refresh: build an RN RefreshControl only when the screen opts in.
  const refreshControl = onRefresh ? (
    <RefreshControl
      refreshing={Boolean(refreshing)}
      onRefresh={onRefresh}
      tintColor={refreshTintColor}
      colors={refreshTintColor ? [refreshTintColor] : undefined}
    />
  ) : undefined;

  // First-page loading with nothing cached yet → skeleton rows, not a spinner.
  if (loading && data.length === 0) {
    return (
      <View style={[styles.skeletonWrap, style]}>
        {renderSlot(ListHeaderComponent)}
        {Array.from({ length: Math.max(1, skeleton) }).map((_, i) => (
          <Skeleton key={`skeleton-${i}`} variant={skeletonVariant} />
        ))}
      </View>
    );
  }

  // Error (and no data to show) → ErrorState with retry.
  if (error && data.length === 0) {
    return (
      <View style={style}>
        <ErrorState message={errorMessage(error)} onRetry={onRetry} />
      </View>
    );
  }

  return (
    <FlatList
      // Remount when the column count changes so numColumns/columnWrapperStyle
      // recompute cleanly (responsive grid convention, CONTRACTS §1.3).
      key={`vl-${columns}`}
      data={data}
      renderItem={renderRow}
      keyExtractor={keyExtractor}
      extraData={extraData}
      numColumns={columns}
      columnWrapperStyle={columns > 1 ? columnWrapperStyle : undefined}
      contentContainerStyle={contentContainerStyle}
      keyboardShouldPersistTaps={keyboardShouldPersistTaps}
      onEndReached={onEndReached ? handleEndReached : undefined}
      onEndReachedThreshold={listEndReachedThreshold}
      getItemLayout={rowLayout}
      ListHeaderComponent={ListHeaderComponent ?? null}
      ListFooterComponent={ListFooterComponent ?? null}
      refreshControl={refreshControl}
      ListEmptyComponent={ListEmptyComponent ?? DefaultEmpty}
      style={style}
      {...listPerfProps}
    />
  );
}

const styles = StyleSheet.create({
  skeletonWrap: {
    padding: 16,
    gap: 12,
  },
});

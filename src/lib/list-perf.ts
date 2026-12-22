import { Platform } from 'react-native';

/**
 * Shared virtualization tuning for long lists.
 *
 * Defaults in FlatList are tuned for short demo lists: 10 rows per batch with a
 * 21-screen window. On a low-end Android device that means mounting far more
 * rows than fit on screen, which is the main cause of janky scrolling on this
 * app's directories, chat list and notifications.
 *
 * These values keep roughly two screens of content mounted and render in small
 * batches so a scroll never blocks the JS thread for a whole frame budget.
 */
export const listPerfProps = {
  initialNumToRender: 10,
  maxToRenderPerBatch: 10,
  updateCellsBatchingPeriod: 50,
  windowSize: 7,
  // Detaches rows that scrolled far out of view. Android only: on iOS this
  // interacts badly with absolutely positioned overlays and can blank rows
  // during fast flings.
  removeClippedSubviews: Platform.OS === 'android',
} as const;

/** Threshold that starts the next page slightly before the user hits the end. */
export const listEndReachedThreshold = 0.6;

/**
 * Build a `getItemLayout` for FlatList/ VirtualizedList rows of a FIXED height.
 *
 * Supplying this lets the list skip measuring every row and makes
 * `scrollToIndex` instant, which is the biggest cheap win on long directories.
 * Pure helper — only use it when every row is exactly `height` tall (plus any
 * `separatorLength` you pass to the list). Skip it for variable-height rows.
 */
export function getItemLayout(height: number, separatorLength = 0) {
  const rowHeight = height + separatorLength;
  return (
    _data: unknown,
    index: number,
  ): { length: number; offset: number; index: number } => ({
    length: rowHeight,
    offset: rowHeight * index,
    index,
  });
}

/**
 * Build a stable `keyExtractor` from an entity-id selector.
 *
 * CONTRACTS §4: keys must be the entity id, NEVER the array index — index keys
 * make React reuse the wrong row when items are inserted, removed or reordered,
 * which is the root cause of the janky/blank cells this app saw on its lists.
 * The returned function ignores the index argument entirely.
 */
export function buildKeyExtractor<T>(keyOf: (item: T) => string) {
  return (item: T, _index: number): string => keyOf(item);
}

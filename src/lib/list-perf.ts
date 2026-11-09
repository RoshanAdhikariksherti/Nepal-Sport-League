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

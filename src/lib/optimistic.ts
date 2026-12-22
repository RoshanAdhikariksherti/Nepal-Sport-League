/**
 * Optimistic UI writes against the *existing* shared query cache.
 *
 * Use for fast, user-triggered mutations (like / follow / join) where you want
 * the UI to reflect the change immediately and reconcile with the server after.
 * It patches the same cache key `cachedRpc` reads, so any screen showing that
 * data updates on the next cache read without a second cache or a store.
 *
 * Flow:
 *  1. Snapshot the current cached value (even if expired — for faithful rollback).
 *  2. Write `optimisticValue` into the cache.
 *  3. Await the real `run()`.
 *  4. Success → write the authoritative result (or invalidate when `run()` returns
 *     nothing meaningful) so the next read refetches truth.
 *  5. Failure → restore the snapshot, call `onRollback`, and `console.error`.
 *
 * It returns a discriminated result and never throws, so callers can branch.
 */
import { getCached, getStale, setCached, invalidateCache } from './query-cache';

export interface OptimisticCallOptions<T> {
  /** Exact cache key to patch — use `rpcCacheKey(fn, params)` to match `cachedRpc`. */
  cacheKey: string;
  /** The value to show immediately while the request is in flight. */
  optimisticValue: T;
  /** Performs the real mutation; its resolved value becomes the authoritative cache. */
  run: () => Promise<T>;
  /** Optional TTL for the optimistic write (defaults to the cache default). */
  ttlMs?: number;
  /** Called only when `run()` rejects, after the cache is restored. */
  onRollback?: (error: unknown) => void;
}

export type OptimisticResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: unknown };

/**
 * @example
 * // like a post:
 * const key = rpcCacheKey('get_post', { p_id: postId });
 * const prev = getCached<Post>(key);
 * await optimisticCall<Post>({
 *   cacheKey: key,
 *   optimisticValue: { ...prev!, liked: true, like_count: prev!.like_count + 1 },
 *   run: () => toggleLike(postId).then(() => ({ ...prev!, liked: true })),
 *   onRollback: () => showToast('Could not like — try again'),
 * });
 */
export async function optimisticCall<T>({
  cacheKey,
  optimisticValue,
  run,
  ttlMs,
  onRollback,
}: OptimisticCallOptions<T>): Promise<OptimisticResult<T>> {
  // Capture the prior entry (stale read so we can faithfully restore even an
  // expired value). `null` means there was nothing → rollback removes the key.
  const previous = getStale<T>(cacheKey);

  setCached<T>(cacheKey, optimisticValue, ttlMs);

  try {
    const result = await run();
    if (result === undefined) {
      // Mutation returned no usable payload — drop the optimistic entry so the
      // next read fetches authoritative data fresh.
      invalidateCache(cacheKey);
    } else {
      setCached<T>(cacheKey, result, ttlMs);
    }
    return { ok: true, data: result };
  } catch (error) {
    // Restore exactly what was there before, or remove if there was nothing.
    if (previous !== null && previous !== undefined) {
      setCached<T>(cacheKey, previous, ttlMs);
    } else {
      invalidateCache(cacheKey);
    }
    console.error(`[optimistic] rollback for "${cacheKey}"`, error);
    if (onRollback) {
      try {
        onRollback(error);
      } catch (rollbackError) {
        console.error(`[optimistic] onRollback handler threw for "${cacheKey}"`, rollbackError);
      }
    }
    return { ok: false, error };
  }
}

/**
 * Convenience: build the optimistic value from whatever is currently cached,
 * so callers don't have to null-check. `updater` receives the cached value (or
 * `null` if absent) and returns the value to show immediately.
 */
export function optimisticFromCache<T>(cacheKey: string, updater: (current: T | null) => T): T {
  return updater(getCached<T>(cacheKey));
}

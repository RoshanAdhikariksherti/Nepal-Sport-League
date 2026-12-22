/**
 * Fire-and-forget cache warming for the read layer.
 *
 * Squads call these from list-row `onPress` / screen focus to pre-populate the
 * shared `query-cache` for a route that is about to mount, so the destination
 * renders instantly from cache instead of waiting on a 2G round-trip.
 *
 * Contract:
 *  - Every helper is `void` and NEVER rejects the caller — prefetching is best
 *    effort. A failure is logged (repo rule: no silent failure) and swallowed.
 *  - `prefetchRpc` warms through `cachedRpc`, so it shares the exact cache key
 *    the destination's own `cachedRpc` call will read (dedup + SWR included).
 */
import { cachedRpc, rpcCacheKey } from './queries';
import { queryWithCache } from './query-cache';

export interface RpcPrefetch {
  fn: string;
  params?: Record<string, unknown>;
  ttlMs?: number;
  keyOverride?: string;
}

/**
 * Warm the cache for a single read RPC. Never throws / never rejects.
 *
 * @example
 * // on a squad list row press, before navigating to the detail screen:
 * prefetchRpc('get_squad_detail', { p_squad_id: squad.id });
 */
export function prefetchRpc(
  fn: string,
  params?: Record<string, unknown>,
  ttlMs?: number,
  keyOverride?: string,
): void {
  void cachedRpc(fn, params, ttlMs, keyOverride).catch((error) => {
    console.error(`[prefetch] prefetchRpc("${fn}") failed`, error);
  });
}

/**
 * Prefetchers registered for arbitrary cache keys (not just RPCs). Squads can
 * register a one-off warm (e.g. a nearby-grounds compute) and trigger it later
 * by key via {@link prefetchKeys}.
 */
const registry = new Map<string, { fetcher: () => Promise<unknown>; ttlMs?: number }>();

export function registerPrefetch(key: string, fetcher: () => Promise<unknown>, ttlMs?: number): void {
  registry.set(key, { fetcher, ttlMs });
}

export function unregisterPrefetch(key: string): void {
  registry.delete(key);
}

/**
 * Warm a batch of already-registered cache keys. Keys with no registered
 * fetcher are skipped (logged) — useful when a route shares some prefetchers
 * that are only meaningful once a fetcher exists.
 *
 * @example
 * prefetchKeys(['nearby:grounds', 'rpc:list_leagues:']);
 */
export function prefetchKeys(keys: string[]): void {
  for (const key of keys) {
    const entry = registry.get(key);
    if (!entry) {
      console.error(`[prefetch] no fetcher registered for key "${key}" — skipped`);
      continue;
    }
    void queryWithCache(key, entry.fetcher, entry.ttlMs ? { ttlMs: entry.ttlMs } : {}).catch(
      (error) => {
        console.error(`[prefetch] prefetchKeys("${key}") failed`, error);
      },
    );
  }
}

export interface PrefetchSpec {
  /** Route/screen label — only used for log context. */
  screen?: string;
  /** RPC reads to warm (the common case for detail screens). */
  rpcs?: RpcPrefetch[];
  /** Extra registered keys to warm alongside the RPCs. */
  keys?: string[];
}

/**
 * Batch-warm everything an upcoming route needs. Call from the navigation
 * trigger (row `onPress`, or a focus handler) so the destination is cached by
 * the time it mounts.
 *
 * @example
 * // squad list → detail:
 * prefetchScreen({
 *   screen: 'squad-detail',
 *   rpcs: [
 *     { fn: 'get_squad_detail', params: { p_squad_id: id } },
 *     { fn: 'list_squad_members', params: { p_squad_id: id } },
 *   ],
 * });
 */
export function prefetchScreen(spec: PrefetchSpec): void {
  const label = spec.screen ?? 'screen';
  if (spec.rpcs) {
    for (const rpc of spec.rpcs) {
      void cachedRpc(rpc.fn, rpc.params, rpc.ttlMs, rpc.keyOverride).catch((error) => {
        console.error(`[prefetch] prefetchScreen("${label}") rpc "${rpc.fn}" failed`, error);
      });
    }
  }
  if (spec.keys) {
    prefetchKeys(spec.keys);
  }
}

export { rpcCacheKey };

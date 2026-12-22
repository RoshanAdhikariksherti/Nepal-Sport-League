/**
 * Centralized cached read layer for the app's hot, repeated Supabase RPCs.
 *
 * Rationale: several list/search RPCs (list_my_matches, list_leagues,
 * search_teams, search_challenges) are re-fetched on every screen focus across
 * many screens, multiplying Postgres load and 2G latency. Wrapping them in
 * `queryWithCache` gives request de-duplication + a short memory cache, while
 * the `invalidateRpc*` helpers drop the cache at mutation sites so users never
 * see stale data after their own actions.
 *
 * Drop-in contract: `cachedRpc` resolves to `{ data, error }` exactly like
 * `supabase.rpc(...).then(...)`, so call sites only change the function name.
 * Errors are never cached; on network failure `queryWithCache` falls back to
 * stale data (offline resilience) rather than surfacing a spurious error.
 */
import { supabase } from './supabase';
import { queryWithCache, invalidateCache } from './query-cache';

export interface CachedRpcResult<T> {
  data: T | null;
  error: unknown;
}

/** Stable key so identical (fn, params) calls share one cache entry regardless of param order. */
function rpcKey(fn: string, params?: Record<string, unknown>): string {
  if (!params) return `rpc:${fn}:`;
  const normalized = Object.keys(params)
    .sort()
    .map((k) => `${k}=${JSON.stringify(params[k])}`)
    .join('&');
  return `rpc:${fn}:${normalized}`;
}

/**
 * Public mirror of the internal cache-key scheme so prefetch/optimistic helpers
 * (and squads) warm or patch the *exact* entry `cachedRpc` reads/writes.
 * Pass the same `keyOverride` you would give `cachedRpc` to target a stable key.
 */
export function rpcCacheKey(
  fn: string,
  params?: Record<string, unknown>,
  keyOverride?: string,
): string {
  return keyOverride ?? rpcKey(fn, params);
}

/**
 * Calls a read RPC through the shared cache.
 * @param fn         RPC name (also the invalidation namespace).
 * @param params     RPC parameters (part of the cache key unless overridden).
 * @param ttlMs      freshness window; defaults to query-cache's 45s.
 * @param keyOverride stable key to use instead of the params-derived one. Needed
 *                   when a param is volatile (e.g. `p_from: new Date()`) but the
 *                   result is acceptable to cache briefly — the live value is
 *                   still sent to the RPC, only the cache key is stabilized.
 */
export function cachedRpc<T = any>(
  fn: string,
  params?: Record<string, unknown>,
  ttlMs?: number,
  keyOverride?: string,
  forceFresh?: boolean,
): Promise<CachedRpcResult<T>> {
  const key = keyOverride ?? rpcKey(fn, params);
  if (forceFresh) invalidateCache(key);
  return queryWithCache<T>(
    key,
    async () => {
      const { data, error } = await supabase.rpc(fn, params);
      if (error) throw error;
      return data as T;
    },
    ttlMs ? { ttlMs } : {},
  )
    .then((data) => ({ data: (data ?? null) as T | null, error: null }))
    .catch((error) => ({ data: null, error }));
}

/** Drop every cached call of a given RPC (e.g. after a mutation to that dataset). */
export function invalidateRpc(fn: string): void {
  invalidateCache(`rpc:${fn}`);
}

// Named invalidators keep mutation sites readable and self-documenting.
export const invalidateMatches = () => invalidateRpc('list_my_matches');
export const invalidateLeagues = () => invalidateRpc('list_leagues');
export const invalidateTeams = () => invalidateRpc('search_teams');
export const invalidateChallenges = () => invalidateRpc('search_challenges');
export const invalidatePlayers = () => invalidateRpc('search_players');
export const invalidateLiveScores = () => invalidateRpc('list_live_matches');
export const invalidateHome = () => invalidateRpc('get_my_home');
/** Clears the nearby grounds cache (custom key) plus any rpc:search_grounds entries. */
export function invalidateGrounds(): void {
  invalidateCache('nearby:grounds');
  invalidateRpc('search_grounds');
}

/** Broad invalidation for actions that can touch several browse datasets at once. */
export function invalidateBrowse(): void {
  invalidateMatches();
  invalidateLeagues();
  invalidateTeams();
  invalidateChallenges();
  invalidatePlayers();
}

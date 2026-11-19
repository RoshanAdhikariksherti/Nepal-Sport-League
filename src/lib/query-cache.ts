import { registerSessionCacheReset } from './session-caches';

export interface CacheEntry<T> {
  data: T;
  timestamp: number;
  ttlMs: number;
}

const cacheStore = new Map<string, CacheEntry<unknown>>();
const pendingFetches = new Map<string, Promise<unknown>>();

// Default cache TTL: 45 seconds (ideal for mobile 2G, balances freshness with data saving)
export const DEFAULT_CACHE_TTL_MS = 45_000;

// Wipe all in-memory user/query caches on sign-out
export function clearAllCaches(): void {
  cacheStore.clear();
  pendingFetches.clear();
}
export const clearQueryCache = clearAllCaches;

registerSessionCacheReset(clearAllCaches);

/**
 * Retrieves a cached value if it exists and has not expired.
 */
export function getCached<T>(key: string): T | null {
  const entry = cacheStore.get(key) as CacheEntry<T> | undefined;
  if (!entry) return null;
  if (Date.now() - entry.timestamp > entry.ttlMs) {
    return null;
  }
  return entry.data;
}

/**
 * Retrieves any cached value regardless of whether it's expired (useful for offline fallback).
 */
export function getStale<T>(key: string): T | null {
  const entry = cacheStore.get(key) as CacheEntry<T> | undefined;
  return entry ? entry.data : null;
}

/**
 * Stores a value in the memory cache with a specific TTL.
 */
export function setCached<T>(key: string, data: T, ttlMs: number = DEFAULT_CACHE_TTL_MS): void {
  cacheStore.set(key, {
    data,
    timestamp: Date.now(),
    ttlMs,
  });
}

/**
 * Invalidates cache keys matching a prefix or pattern.
 */
export function invalidateCache(keyPrefix?: string): void {
  if (!keyPrefix) {
    cacheStore.clear();
    return;
  }
  for (const key of cacheStore.keys()) {
    if (key.startsWith(keyPrefix)) {
      cacheStore.delete(key);
    }
  }
}

export interface QueryCacheOptions {
  ttlMs?: number;
  staleWhileRevalidate?: boolean;
  offlineFallback?: boolean;
}

/**
 * Wraps a fetcher with request deduplication, memory caching, stale-while-revalidate,
 * and offline/error fallback. Perfect for 2G network resilience.
 */
export async function queryWithCache<T>(
  key: string,
  fetcher: () => Promise<T>,
  options: QueryCacheOptions = {},
): Promise<T> {
  const {
    ttlMs = DEFAULT_CACHE_TTL_MS,
    staleWhileRevalidate = false,
    offlineFallback = true,
  } = options;

  const cached = getCached<T>(key);
  if (cached !== null) {
    return cached;
  }

  const stale = getStale<T>(key);
  if (staleWhileRevalidate && stale !== null) {
    // Return stale data immediately, revalidate in background without blocking
    void (async () => {
      try {
        const fresh = await fetcher();
        setCached(key, fresh, ttlMs);
      } catch {
        // Background revalidation failed; keep stale data
      }
    })();
    return stale;
  }

  // Deduplicate concurrent in-flight requests for the same key
  const existing = pendingFetches.get(key) as Promise<T> | undefined;
  if (existing) {
    return existing;
  }

  const fetchPromise = (async () => {
    try {
      const fresh = await fetcher();
      setCached(key, fresh, ttlMs);
      return fresh;
    } catch (error) {
      // Offline / network failure fallback: if we have stale data, serve it rather than crashing
      if (offlineFallback && stale !== null) {
        return stale;
      }
      throw error;
    } finally {
      pendingFetches.delete(key);
    }
  })();

  pendingFetches.set(key, fetchPromise as Promise<unknown>);
  return fetchPromise;
}

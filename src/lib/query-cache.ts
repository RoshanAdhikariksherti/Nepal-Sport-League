import AsyncStorage from '@react-native-async-storage/async-storage';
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
// Cap in-memory cache entries so long sessions never leak unbounded memory.
export const MAX_CACHE_ENTRIES = 200;

/* ------------------------------------------------------------------ *
 * OPT-IN cache persistence (default OFF — inert unless configured).
 *
 * Nothing here runs unless a squad explicitly calls
 * `configureCachePersistence({ keys })` and then `initQueryCache()`.
 * When off, `persistConfig` stays null and `setCached` / `initQueryCache`
 * behave exactly as before (zero added storage traffic, zero behavior change).
 * ------------------------------------------------------------------ */
const PERSIST_STORAGE_KEY = 'qcache:snapshot:v1';

interface PersistConfig {
  /** Cache-key prefixes to snapshot (e.g. `rpc:list_leagues:`). */
  keys: string[];
  /** Max age of a restored snapshot entry before it is ignored. */
  ttlMs: number;
}

let persistConfig: PersistConfig | null = null;
let persistTimer: ReturnType<typeof setTimeout> | null = null;

const PERSIST_DEBOUNCE_MS = 500;

interface PersistedEntry {
  data: unknown;
  timestamp: number;
  ttlMs: number;
}

/**
 * Enable persistence for the given cache-key prefixes. Calling this is what
 * opts a squad in; without it the persistence code paths never activate.
 */
export function configureCachePersistence(options: { keys: string[]; ttlMs?: number }): void {
  persistConfig = {
    keys: options.keys,
    ttlMs: options.ttlMs ?? DEFAULT_CACHE_TTL_MS,
  };
}

/** Whether persistence is currently enabled (useful for tests / diagnostics). */
export function isPersistenceEnabled(): boolean {
  return persistConfig !== null;
}

function matchesPersistRule(key: string): boolean {
  if (!persistConfig) return false;
  return persistConfig.keys.some((prefix) => key.startsWith(prefix));
}

function collectPersistable(): Record<string, PersistedEntry> {
  const snapshot: Record<string, PersistedEntry> = {};
  if (!persistConfig) return snapshot;
  const now = Date.now();
  for (const [key, entry] of cacheStore.entries()) {
    if (matchesPersistRule(key) && now - entry.timestamp <= entry.ttlMs) {
      snapshot[key] = { data: entry.data, timestamp: entry.timestamp, ttlMs: entry.ttlMs };
    }
  }
  return snapshot;
}

function schedulePersist(): void {
  if (!persistConfig) return;
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    try {
      const snapshot = collectPersistable();
      void AsyncStorage.setItem(PERSIST_STORAGE_KEY, JSON.stringify(snapshot)).catch((error) => {
        console.error('[query-cache] failed to persist cache snapshot', error);
      });
    } catch (error) {
      console.error('[query-cache] failed to serialize cache snapshot', error);
    }
  }, PERSIST_DEBOUNCE_MS);
  // Let the timer not keep a Node process alive in tests / SSR.
  if (typeof persistTimer === 'object' && 'unref' in persistTimer) {
    (persistTimer as { unref?: () => void }).unref?.();
  }
}

/**
 * Restore any persisted snapshot into the in-memory cache. Safe to call on app
 * start. When persistence was never configured this is a no-op, so wiring it
 * globally changes nothing until a squad opts in.
 */
export async function initQueryCache(): Promise<void> {
  if (!persistConfig) return;
  try {
    const raw = await AsyncStorage.getItem(PERSIST_STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, PersistedEntry>;
    const now = Date.now();
    for (const [key, entry] of Object.entries(parsed)) {
      if (!matchesPersistRule(key)) continue;
      if (now - entry.timestamp > entry.ttlMs) continue;
      // Only fill gaps — never overwrite fresher in-memory data.
      if (!cacheStore.has(key)) {
        cacheStore.set(key, { data: entry.data, timestamp: entry.timestamp, ttlMs: entry.ttlMs });
      }
    }
  } catch (error) {
    console.error('[query-cache] failed to restore persisted cache snapshot', error);
  }
}

// Wipe all in-memory user/query caches on sign-out
export function clearAllCaches(): void {
  cacheStore.clear();
  pendingFetches.clear();
  if (persistConfig) {
    // Drop the persisted snapshot too so the next account never restores the
    // previous user's cache. Fire-and-forget; a storage failure must not abort sign-out.
    void AsyncStorage.removeItem(PERSIST_STORAGE_KEY).catch((error) => {
      console.error('[query-cache] failed to clear persisted cache snapshot', error);
    });
  }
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
  // Re-insert so Map iteration order reflects most-recently-written (LRU).
  if (cacheStore.has(key)) {
    cacheStore.delete(key);
  }
  cacheStore.set(key, {
    data,
    timestamp: Date.now(),
    ttlMs,
  });
  if (cacheStore.size > MAX_CACHE_ENTRIES) {
    const now = Date.now();
    // First pass: drop expired entries.
    for (const [entryKey, entry] of cacheStore.entries()) {
      if (cacheStore.size <= MAX_CACHE_ENTRIES) break;
      if (now - entry.timestamp > entry.ttlMs) {
        cacheStore.delete(entryKey);
      }
    }
    // Second pass: evict oldest entries if still over the cap.
    for (const entryKey of cacheStore.keys()) {
      if (cacheStore.size <= MAX_CACHE_ENTRIES) break;
      cacheStore.delete(entryKey);
    }
  }
  if (persistConfig && matchesPersistRule(key)) {
    schedulePersist();
  }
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

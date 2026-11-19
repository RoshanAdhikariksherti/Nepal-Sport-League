import {
  getCached,
  setCached,
  getStale,
  invalidateCache,
  queryWithCache,
  DEFAULT_CACHE_TTL_MS,
} from './query-cache';
import { clearSessionCaches } from './session-caches';

describe('query-cache', () => {
  beforeEach(() => {
    invalidateCache();
  });

  it('stores and retrieves cached data within TTL', () => {
    setCached('test:1', { foo: 'bar' }, 10_000);
    expect(getCached('test:1')).toEqual({ foo: 'bar' });
  });

  it('returns null when cache entry is expired', () => {
    setCached('test:expired', 'val', -100);
    expect(getCached('test:expired')).toBeNull();
    // Stale still returns it
    expect(getStale('test:expired')).toBe('val');
  });

  it('invalidates cache by prefix or completely', () => {
    setCached('teams:1', 'team1');
    setCached('teams:2', 'team2');
    setCached('matches:1', 'match1');

    invalidateCache('teams:');
    expect(getCached('teams:1')).toBeNull();
    expect(getCached('teams:2')).toBeNull();
    expect(getCached('matches:1')).toBe('match1');

    invalidateCache();
    expect(getCached('matches:1')).toBeNull();
  });

  it('clears caches on session reset (sign out)', () => {
    setCached('user:profile', { name: 'Player' });
    expect(getCached('user:profile')).toBeDefined();

    clearSessionCaches();
    expect(getCached('user:profile')).toBeNull();
  });

  it('deduplicates concurrent in-flight requests', async () => {
    let callCount = 0;
    const fetcher = async () => {
      callCount++;
      await new Promise((r) => setTimeout(r, 10));
      return { result: 'ok' };
    };

    const [res1, res2] = await Promise.all([
      queryWithCache('dedup:key', fetcher),
      queryWithCache('dedup:key', fetcher),
    ]);

    expect(res1).toEqual({ result: 'ok' });
    expect(res2).toEqual({ result: 'ok' });
    expect(callCount).toBe(1);
  });

  it('serves stale data when network throws and offlineFallback is true', async () => {
    setCached('stale:key', { old: 'data' }, -100);

    const failingFetcher = async () => {
      throw new Error('Network timeout (2G drop)');
    };

    const data = await queryWithCache('stale:key', failingFetcher, { offlineFallback: true });
    expect(data).toEqual({ old: 'data' });
  });

  it('serves stale data immediately with staleWhileRevalidate', async () => {
    setCached('swr:key', 'initial', -100);

    let revalidated = false;
    const slowFetcher = async () => {
      await new Promise((r) => setTimeout(r, 20));
      revalidated = true;
      return 'revalidated';
    };

    const immediate = await queryWithCache('swr:key', slowFetcher, { staleWhileRevalidate: true });
    expect(immediate).toBe('initial');

    await new Promise((r) => setTimeout(r, 30));
    expect(revalidated).toBe(true);
    expect(getCached('swr:key')).toBe('revalidated');
  });
});

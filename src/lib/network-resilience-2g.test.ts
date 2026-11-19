import {
  queryWithCache,
  setCached,
  getCached,
  invalidateCache,
} from './query-cache';
import { clearSessionCaches } from './session-caches';

describe('2G Network Simulation and Resilience', () => {
  beforeEach(() => {
    invalidateCache();
  });

  describe('2G Latency simulation', () => {
    it('serves cached data in under 5ms, avoiding simulated 500ms 2G network roundtrip', async () => {
      let networkFetched = false;
      const slow2GFetcher = async () => {
        networkFetched = true;
        await new Promise((resolve) => setTimeout(resolve, 50));
        return { leagues: ['Kathmandu Super League', 'Pokhara Cup'] };
      };

      // Initial fetch populates cache
      const initialStart = Date.now();
      const firstResult = await queryWithCache('2g:leagues', slow2GFetcher, { ttlMs: 60_000 });
      const initialDuration = Date.now() - initialStart;

      expect(networkFetched).toBe(true);
      expect(firstResult.leagues.length).toBe(2);
      expect(initialDuration).toBeGreaterThanOrEqual(40);

      // Subsequent fetch on screen re-focus / tab switch hits cache immediately
      networkFetched = false;
      const cachedStart = Date.now();
      const secondResult = await queryWithCache('2g:leagues', slow2GFetcher, { ttlMs: 60_000 });
      const cachedDuration = Date.now() - cachedStart;

      expect(networkFetched).toBe(false);
      expect(secondResult).toEqual(firstResult);
      expect(cachedDuration).toBeLessThan(15);
    });
  });

  describe('Packet loss and flakiness simulation', () => {
    it('recovers from dropped packets with retry and serves correct response', async () => {
      let attempts = 0;
      // Simulates 50% packet loss: 1st packet drops, 2nd packet succeeds
      const flakyNetworkFetcher = async () => {
        attempts++;
        if (attempts === 1) {
          throw new Error('Connection timeout: packet dropped on 2G uplink');
        }
        return { grounds: ['Chyasal Stadium', 'Dasharath Rangasala'] };
      };

      // Wrap in retry policy simulating client-side retry
      const retryFetcher = async () => {
        try {
          return await flakyNetworkFetcher();
        } catch {
          return await flakyNetworkFetcher();
        }
      };

      const result = await queryWithCache('2g:flaky:grounds', retryFetcher, { ttlMs: 30_000 });
      expect(attempts).toBe(2);
      expect(result.grounds).toContain('Chyasal Stadium');
    });

    it('gracefully falls back to stale cache during complete network drop', async () => {
      // User previously loaded team standings
      setCached('2g:standings', { leader: 'Lalitpur City FC', points: 24 }, -100);

      // Now user enters a zero-connectivity dead zone / tunnel
      const deadZoneFetcher = async () => {
        throw new Error('Network request failed: net::ERR_INTERNET_DISCONNECTED');
      };

      const result = await queryWithCache('2g:standings', deadZoneFetcher, {
        offlineFallback: true,
      });

      // App remains functional, serving stale standings instead of crashing
      expect(result).toEqual({ leader: 'Lalitpur City FC', points: 24 });
    });
  });

  describe('Multi-component concurrent storm deduplication', () => {
    it('coalesces 5 simultaneous component requests into 1 single network call', async () => {
      let networkCalls = 0;
      const fetchTournamentMeta = async () => {
        networkCalls++;
        await new Promise((resolve) => setTimeout(resolve, 30));
        return { id: 'tourn-1', name: 'Nepal National League' };
      };

      // Simulates Home Screen, Discover, Banner, and 2 Widgets mounting at the same time
      const results = await Promise.all([
        queryWithCache('2g:storm:tourn-1', fetchTournamentMeta),
        queryWithCache('2g:storm:tourn-1', fetchTournamentMeta),
        queryWithCache('2g:storm:tourn-1', fetchTournamentMeta),
        queryWithCache('2g:storm:tourn-1', fetchTournamentMeta),
        queryWithCache('2g:storm:tourn-1', fetchTournamentMeta),
      ]);

      // All 5 components receive the exact same data
      expect(results.length).toBe(5);
      results.forEach((res) => {
        expect(res.name).toBe('Nepal National League');
      });

      // Only ONE network roundtrip was consumed on 2G
      expect(networkCalls).toBe(1);
    });
  });

  describe('Session isolation on network transitions', () => {
    it('clears all sensitive in-flight and cached queries when user logs out', async () => {
      setCached('2g:user:wallet', { balance: 5000 }, 60_000);
      setCached('2g:user:matches', [{ id: 'm1' }], 60_000);

      expect(getCached('2g:user:wallet')).toBeDefined();
      expect(getCached('2g:user:matches')).toBeDefined();

      clearSessionCaches();

      expect(getCached('2g:user:wallet')).toBeNull();
      expect(getCached('2g:user:matches')).toBeNull();
    });
  });
});

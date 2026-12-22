import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  clearQueryCache,
  getCached,
  isPersistenceEnabled,
  configureCachePersistence,
  initQueryCache,
} from './query-cache';

const mockGetItem = AsyncStorage.getItem as jest.Mock;

describe('query-cache persistence (opt-in)', () => {
  beforeEach(() => {
    clearQueryCache();
    mockGetItem.mockReset();
    mockGetItem.mockResolvedValue(null);
  });

  it('is inert by default — initQueryCache is a no-op and touches no storage', async () => {
    expect(isPersistenceEnabled()).toBe(false);
    await initQueryCache();
    expect(mockGetItem).not.toHaveBeenCalled();
  });

  it('restores fresh persisted entries into the in-memory cache when enabled', async () => {
    configureCachePersistence({ keys: ['rpc:persisted:'] });
    expect(isPersistenceEnabled()).toBe(true);

    mockGetItem.mockResolvedValue(
      JSON.stringify({
        'rpc:persisted:a': { data: [{ id: 1 }], timestamp: Date.now(), ttlMs: 60_000 },
        'rpc:persisted:expired': { data: [9], timestamp: Date.now() - 120_000, ttlMs: 60_000 },
        'rpc:other:b': { data: ['nope'], timestamp: Date.now(), ttlMs: 60_000 },
      }),
    );

    await initQueryCache();

    expect(getCached('rpc:persisted:a')).toEqual([{ id: 1 }]);
    // Expired entry ignored.
    expect(getCached('rpc:persisted:expired')).toBeNull();
    // Key outside the configured prefixes ignored.
    expect(getCached('rpc:other:b')).toBeNull();
  });
});

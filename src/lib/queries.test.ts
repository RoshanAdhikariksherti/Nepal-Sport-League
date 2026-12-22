import { clearQueryCache } from './query-cache';

const mockRpc = jest.fn();
jest.mock('./supabase', () => ({
  supabase: { rpc: (...args: unknown[]) => mockRpc(...args) },
  isSupabaseConfigured: true,
}));

// eslint-disable-next-line import/first -- must import after the hoisted jest.mock of ./supabase
import { cachedRpc, invalidateRpc } from './queries';

describe('cachedRpc (H4 read cache)', () => {
  beforeEach(() => {
    clearQueryCache();
    mockRpc.mockReset();
  });

  it('returns a drop-in { data, error } shape on success', async () => {
    mockRpc.mockResolvedValueOnce({ data: [{ id: 1 }], error: null });
    const res = await cachedRpc('list_my_matches', { p_tab: 'played', p_limit: 50, p_offset: 0 }, 12000);
    expect(res).toEqual({ data: [{ id: 1 }], error: null });
    expect(mockRpc).toHaveBeenCalledTimes(1);
  });

  it('serves a second identical call from cache (no extra round-trip)', async () => {
    mockRpc.mockResolvedValue({ data: [{ id: 1 }], error: null });
    await cachedRpc('list_leagues', { p_sport: null, p_status: null }, 20000);
    await cachedRpc('list_leagues', { p_sport: null, p_status: null }, 20000);
    expect(mockRpc).toHaveBeenCalledTimes(1);
  });

  it('keys by params so different tabs are cached separately', async () => {
    mockRpc.mockResolvedValue({ data: [], error: null });
    await cachedRpc('list_my_matches', { p_tab: 'upcoming' });
    await cachedRpc('list_my_matches', { p_tab: 'played' });
    expect(mockRpc).toHaveBeenCalledTimes(2);
  });

  it('does not cache errors, and surfaces { data: null, error }', async () => {
    mockRpc.mockResolvedValueOnce({ data: null, error: { message: 'boom' } });
    const res = await cachedRpc('search_teams', { p_sort: 'top' });
    expect(res.data).toBeNull();
    expect(res.error).toBeTruthy();
    // A retry must hit the network again (error was not cached).
    mockRpc.mockResolvedValueOnce({ data: [{ id: 9 }], error: null });
    const retry = await cachedRpc('search_teams', { p_sort: 'top' });
    expect(retry.data).toEqual([{ id: 9 }]);
    expect(mockRpc).toHaveBeenCalledTimes(2);
  });

  it('invalidateRpc drops all cached calls for a dataset', async () => {
    mockRpc.mockResolvedValue({ data: [{ id: 1 }], error: null });
    await cachedRpc('list_my_matches', { p_tab: 'played' });
    await cachedRpc('list_my_matches', { p_tab: 'played' });
    expect(mockRpc).toHaveBeenCalledTimes(1);
    invalidateRpc('list_my_matches');
    await cachedRpc('list_my_matches', { p_tab: 'played' });
    expect(mockRpc).toHaveBeenCalledTimes(2);
  });

  it('keyOverride caches despite a volatile param, while still sending the live param', async () => {
    mockRpc.mockResolvedValue({ data: [{ id: 1 }], error: null });
    const stableKey = 'rpc:search_challenges:football|27.70|85.31';
    await cachedRpc('search_challenges', { p_from: '2026-01-01T00:00:00.000Z', p_sport: 'football' }, 15000, stableKey);
    await cachedRpc('search_challenges', { p_from: '2026-01-01T00:00:30.000Z', p_sport: 'football' }, 15000, stableKey);
    // Second call hits cache (stable key) even though p_from differs.
    expect(mockRpc).toHaveBeenCalledTimes(1);
    // But the live p_from value was still passed to the RPC on the real call.
    expect(mockRpc.mock.calls[0][1].p_from).toBe('2026-01-01T00:00:00.000Z');
  });

  it('forceFresh bypasses the cache and refetches', async () => {
    mockRpc.mockResolvedValue({ data: [{ id: 1 }], error: null });
    await cachedRpc('search_challenges', { p_limit: 50 }, 10000, undefined, false); // cached
    await cachedRpc('search_challenges', { p_limit: 50 }, 10000, undefined, false); // cache hit
    expect(mockRpc).toHaveBeenCalledTimes(1);
    await cachedRpc('search_challenges', { p_limit: 50 }, 10000, undefined, true); // force fresh
    expect(mockRpc).toHaveBeenCalledTimes(2);
  });
});

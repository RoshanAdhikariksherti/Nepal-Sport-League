import { clearQueryCache, getCached } from './query-cache';
import { rpcCacheKey } from './queries';

const mockRpc = jest.fn();
jest.mock('./supabase', () => ({
  supabase: { rpc: (...args: unknown[]) => mockRpc(...args) },
  isSupabaseConfigured: true,
}));

// eslint-disable-next-line import/first -- must import after the hoisted jest.mock of ./supabase
import { prefetchRpc } from './prefetch';

// Flush the fire-and-forget prefetch promise chain (queryWithCache + cachedRpc).
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('rpcCacheKey', () => {
  it('matches the key cachedRpc derives from (fn, params) regardless of param order', () => {
    const a = rpcCacheKey('list_my_matches', { p_tab: 'played', p_limit: 50 });
    const b = rpcCacheKey('list_my_matches', { p_limit: 50, p_tab: 'played' });
    expect(a).toBe(b);
  });

  it('honors a keyOverride', () => {
    expect(rpcCacheKey('x', { a: 1 }, 'stable')).toBe('stable');
  });
});

describe('prefetchRpc', () => {
  beforeEach(() => {
    clearQueryCache();
    mockRpc.mockReset();
  });

  it('warms the shared cache under the same key cachedRpc reads', async () => {
    mockRpc.mockResolvedValue({ data: [{ id: 1 }], error: null });
    prefetchRpc('get_squad_detail', { p_squad_id: 42 });
    await flush();

    const key = rpcCacheKey('get_squad_detail', { p_squad_id: 42 });
    expect(getCached(key)).toEqual([{ id: 1 }]);
    expect(mockRpc).toHaveBeenCalledTimes(1);
  });

  it('never throws the caller when the underlying RPC errors', async () => {
    mockRpc.mockResolvedValue({ data: null, error: { message: 'boom' } });
    expect(() => prefetchRpc('get_squad_detail', { p_squad_id: 1 })).not.toThrow();
    await flush();
    // Errors are not cached; the destination will simply refetch normally.
    expect(getCached(rpcCacheKey('get_squad_detail', { p_squad_id: 1 }))).toBeNull();
  });
});

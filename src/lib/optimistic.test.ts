import { clearQueryCache, setCached, getCached } from './query-cache';
import { optimisticCall } from './optimistic';

describe('optimisticCall', () => {
  beforeEach(() => {
    clearQueryCache();
  });

  it('writes the optimistic value immediately, then the authoritative result on success', async () => {
    setCached('k1', { liked: false, count: 1 });

    let seenDuringRun: unknown;
    const res = await optimisticCall<{ liked: boolean; count: number }>({
      cacheKey: 'k1',
      optimisticValue: { liked: true, count: 2 },
      run: async () => {
        // The optimistic value must be visible to concurrent reads mid-flight.
        seenDuringRun = getCached('k1');
        return { liked: true, count: 2 };
      },
    });

    expect(res).toEqual({ ok: true, data: { liked: true, count: 2 } });
    expect(seenDuringRun).toEqual({ liked: true, count: 2 });
    expect(getCached('k1')).toEqual({ liked: true, count: 2 });
  });

  it('restores the previous cached value and calls onRollback when run() fails', async () => {
    const original = { liked: false, count: 7 };
    setCached('k2', original);
    const onRollback = jest.fn();
    const failure = new Error('network down');

    const res = await optimisticCall<{ liked: boolean; count: number }>({
      cacheKey: 'k2',
      optimisticValue: { liked: true, count: 8 },
      run: async () => {
        throw failure;
      },
      onRollback,
    });

    expect(res).toEqual({ ok: false, error: failure });
    expect(getCached('k2')).toEqual(original);
    expect(onRollback).toHaveBeenCalledTimes(1);
    expect(onRollback).toHaveBeenCalledWith(failure);
  });

  it('invalidates the key on success when run() returns undefined', async () => {
    setCached('k3', { liked: false });
    const res = await optimisticCall<{ liked: boolean } | undefined>({
      cacheKey: 'k3',
      optimisticValue: { liked: true },
      run: async () => undefined,
    });
    expect(res.ok).toBe(true);
    // Nothing usable to cache → key dropped so the next read refetches.
    expect(getCached('k3')).toBeNull();
  });

  it('removes the key on failure when there was no prior cached value', async () => {
    const onRollback = jest.fn();
    const res = await optimisticCall<{ liked: boolean }>({
      cacheKey: 'k4',
      optimisticValue: { liked: true },
      run: async () => {
        throw new Error('boom');
      },
      onRollback,
    });
    expect(res.ok).toBe(false);
    expect(getCached('k4')).toBeNull();
    expect(onRollback).toHaveBeenCalledTimes(1);
  });
});

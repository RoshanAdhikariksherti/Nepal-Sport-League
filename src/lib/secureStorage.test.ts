jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'afterFirstUnlockThisDeviceOnly',
  isAvailableAsync: jest.fn(),
  getItemAsync: jest.fn(),
  setItemAsync: jest.fn(),
  deleteItemAsync: jest.fn(),
}));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
}));
jest.mock('expo-crypto', () => ({ randomUUID: jest.fn() }));
jest.mock('./diagnostics', () => ({ writeDiagnosticLog: jest.fn(async () => undefined) }));

const KEY = 'auth-token';
const CHUNK = 1800;
const GENERATION = '00000000-0000-4000-8000-000000000001';
type Event = { operation: 'set' | 'del'; key: string; value?: string };
type MockBackend = { get: jest.Mock; set: jest.Mock; del: jest.Mock };

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => { resolve = done; });
  return { promise, resolve };
}

describe.each(['SecureStore', 'AsyncStorage'] as const)('secureStorage with %s', (backendName) => {
  let storage: typeof import('./secureStorage').secureStorage;
  let resetCache: typeof import('./session-caches').clearSessionCaches;
  let backend: MockBackend;
  let unusedBackend: MockBackend;
  let data: Map<string, string>;
  let events: Event[];
  let persistSet: (key: string, value: string) => Promise<void>;
  let persistDelete: (key: string) => Promise<void>;

  beforeEach(() => {
    jest.resetModules();
    data = new Map();
    events = [];
    const secure = jest.requireMock('expo-secure-store');
    const asyncStorage = jest.requireMock('@react-native-async-storage/async-storage');
    secure.isAvailableAsync.mockResolvedValue(backendName === 'SecureStore');
    const secureBackend = { get: secure.getItemAsync, set: secure.setItemAsync, del: secure.deleteItemAsync };
    const asyncBackend = { get: asyncStorage.getItem, set: asyncStorage.setItem, del: asyncStorage.removeItem };
    backend = backendName === 'SecureStore' ? secureBackend : asyncBackend;
    unusedBackend = backendName === 'SecureStore' ? asyncBackend : secureBackend;
    backend.get.mockImplementation(async (key: string) => data.get(key) ?? null);
    persistSet = async (key, value) => {
      events.push({ operation: 'set', key, value });
      data.set(key, value);
    };
    persistDelete = async (key) => {
      events.push({ operation: 'del', key });
      data.delete(key);
    };
    backend.set.mockImplementation(persistSet);
    backend.del.mockImplementation(persistDelete);
    let generation = 0;
    jest.requireMock('expo-crypto').randomUUID.mockImplementation(() =>
      `00000000-0000-4000-8000-${String(++generation).padStart(12, '0')}`
    );
    storage = jest.requireActual('./secureStorage').secureStorage;
    resetCache = jest.requireActual('./session-caches').clearSessionCaches;
  });

  function seedLegacy(format: 'numeric' | 'unchunked', value = 'previous session') {
    if (format === 'unchunked') {
      data.set(KEY, value);
    } else {
      data.set(`${KEY}.n`, '2');
      data.set(`${KEY}.0`, value.slice(0, 5));
      data.set(`${KEY}.1`, value.slice(5));
    }
  }

  it.each([
    { name: 'empty value', value: '' },
    { name: 'small session', value: 'small session' },
    { name: 'multichunk Unicode and newlines', value: 'session\nनमस्ते ⚽'.repeat(500) },
  ])('round-trips $name across cache resets', async ({ value }) => {
    await storage.setItem(KEY, value);
    const manifest = JSON.parse(data.get(`${KEY}.n`)!);
    expect(manifest).toEqual({
      version: 1, generation: GENERATION,
      count: Math.max(1, Math.ceil(value.length / CHUNK)), length: value.length,
    });
    const writes = events.filter((event) => event.operation === 'set');
    expect(writes[writes.length - 1].key).toBe(`${KEY}.n`);
    expect(writes.slice(0, -1).map((event) => event.key)).toEqual(
      Array.from({ length: manifest.count }, (_, i) => `${KEY}.g.${manifest.generation}.${i}`)
    );
    backend.get.mockClear();
    expect(await storage.getItem(KEY)).toBe(value);
    expect(backend.get).not.toHaveBeenCalled();
    resetCache();
    expect(await storage.getItem(KEY)).toBe(value);
    expect(backend.get).toHaveBeenCalledWith(`${KEY}.n`, ...(backendName === 'SecureStore' ? [{
      keychainAccessible: 'afterFirstUnlockThisDeviceOnly',
    }] : []));
    expect(unusedBackend.get).not.toHaveBeenCalled();
    expect(unusedBackend.set).not.toHaveBeenCalled();
  });

  it.each(['numeric', 'unchunked'] as const)('reads existing %s sessions without rewriting them', async (format) => {
    seedLegacy(format);
    expect(await storage.getItem(KEY)).toBe('previous session');
    resetCache();
    expect(await storage.getItem(KEY)).toBe('previous session');
    expect(backend.set).not.toHaveBeenCalled();
    expect(backend.del).not.toHaveBeenCalled();
  });

  it('reads an empty old unchunked value', async () => {
    data.set(KEY, '');
    expect(await storage.getItem(KEY)).toBe('');
    resetCache();
    expect(await storage.getItem(KEY)).toBe('');
  });

  it.each(['numeric', 'unchunked'] as const)('migrates %s storage and cleans legacy keys only after publication', async (format) => {
    seedLegacy(format);
    data.set(`${KEY}.19`, 'stale legacy chunk');
    await storage.setItem(KEY, 'replacement');
    const publication = events.findIndex((event) => event.operation === 'set' && event.key === `${KEY}.n`);
    expect(events.slice(0, publication).every((event) => event.operation === 'set')).toBe(true);
    expect(events.slice(publication + 1).every((event) => event.operation === 'del')).toBe(true);
    expect(data.has(KEY)).toBe(false);
    for (let i = 0; i < 20; i++) expect(data.has(`${KEY}.${i}`)).toBe(false);
    resetCache();
    expect(await storage.getItem(KEY)).toBe('replacement');
  });

  it('uses fresh generations and cleans a larger superseded generation after publishing', async () => {
    await storage.setItem(KEY, 'old'.repeat(CHUNK));
    const previous = JSON.parse(data.get(`${KEY}.n`)!);
    events.length = 0;
    await storage.setItem(KEY, 'new');
    const current = JSON.parse(data.get(`${KEY}.n`)!);
    expect(current.generation).not.toBe(previous.generation);
    const publication = events.findIndex((event) => event.key === `${KEY}.n`);
    for (let i = 0; i < previous.count; i++) {
      const oldKey = `${KEY}.g.${previous.generation}.${i}`;
      expect(data.has(oldKey)).toBe(false);
      expect(events.findIndex((event) => event.operation === 'del' && event.key === oldKey)).toBeGreaterThan(publication);
    }
    resetCache();
    expect(await storage.getItem(KEY)).toBe('new');
  });

  describe.each(['generation', 'numeric', 'unchunked'] as const)('interrupted replacement of %s', (format) => {
    it.each(['chunk', 'manifest'] as const)('preserves durable and cached session when a %s write fails', async (failure) => {
      const previousValue = 'previous session'.repeat(300);
      if (format === 'generation') await storage.setItem(KEY, previousValue);
      else seedLegacy(format, previousValue);
      expect(await storage.getItem(KEY)).toBe(previousValue);
      const previousData = new Map(data);
      events.length = 0;
      backend.set.mockImplementation(async (key: string, value: string) => {
        if ((failure === 'manifest' && key === `${KEY}.n`) ||
          (failure === 'chunk' && key.includes('.g.') && key.endsWith('.1'))) {
          throw new Error('interrupted');
        }
        await persistSet(key, value);
      });
      await expect(storage.setItem(KEY, 'replacement'.repeat(400))).rejects.toThrow('interrupted');
      expect(await storage.getItem(KEY)).toBe(previousValue);
      for (const [key, value] of previousData) expect(data.get(key)).toBe(value);
      expect(events.some((event) => event.operation === 'del')).toBe(false);
      resetCache();
      expect(await storage.getItem(KEY)).toBe(previousValue);
      backend.set.mockImplementation(persistSet);
      await storage.setItem(KEY, 'successful retry');
      resetCache();
      expect(await storage.getItem(KEY)).toBe('successful retry');
    });
  });

  it.each(['chunk', 'manifest'] as const)('does not cache a failed initial %s write', async (failure) => {
    backend.set.mockImplementation(async (key: string, value: string) => {
      if (failure === 'chunk' || key === `${KEY}.n`) throw new Error('interrupted');
      await persistSet(key, value);
    });
    await expect(storage.setItem(KEY, 'uncommitted session')).rejects.toThrow('interrupted');
    expect(await storage.getItem(KEY)).toBeNull();
    resetCache();
    expect(await storage.getItem(KEY)).toBeNull();
  });

  it('accepts 20 chunks and rejects 21 before any persistence or cache mutation', async () => {
    const maximum = 'x'.repeat(CHUNK * 20);
    await storage.setItem(KEY, maximum);
    resetCache();
    expect(await storage.getItem(KEY)).toBe(maximum);
    backend.set.mockClear();
    backend.del.mockClear();
    await expect(storage.setItem(KEY, `${maximum}x`)).rejects.toThrow('20 chunks');
    expect(backend.set).not.toHaveBeenCalled();
    expect(backend.del).not.toHaveBeenCalled();
    expect(await storage.getItem(KEY)).toBe(maximum);
    resetCache();
    expect(await storage.getItem(KEY)).toBe(maximum);
  });

  it.each([
    '0', '-1', '21', '1.5', 'not-json', '{}', 'null',
    JSON.stringify({ version: 2, generation: GENERATION, count: 1, length: 1 }),
    JSON.stringify({ version: 1, generation: '../old', count: 1, length: 1 }),
    JSON.stringify({ version: 1, generation: GENERATION, count: 21, length: CHUNK * 21 }),
    JSON.stringify({ version: 1, generation: GENERATION, count: 1.5, length: 1 }),
    JSON.stringify({ version: 1, generation: GENERATION, count: 1, length: -1 }),
    JSON.stringify({ version: 1, generation: GENERATION, count: 1, length: CHUNK + 1 }),
    JSON.stringify({ version: 1, generation: GENERATION, count: 1, length: '1' }),
  ])('rejects invalid manifest %p without reviving the unchunked fallback', async (raw) => {
    data.set(`${KEY}.n`, raw);
    data.set(KEY, 'stale fallback');
    expect(await storage.getItem(KEY)).toBeNull();
    expect(backend.get.mock.calls.map((call) => call[0])).toEqual([`${KEY}.n`]);
  });

  it.each(['missing', 'truncated'] as const)('rejects a generation with a %s chunk', async (failure) => {
    await storage.setItem(KEY, 'session'.repeat(400));
    const manifest = JSON.parse(data.get(`${KEY}.n`)!);
    const chunk = `${KEY}.g.${manifest.generation}.1`;
    if (failure === 'missing') data.delete(chunk);
    else data.set(chunk, 'truncated');
    data.set(KEY, 'stale fallback');
    resetCache();
    expect(await storage.getItem(KEY)).toBeNull();
  });

  it('rejects a missing legacy chunk rather than returning a partial session', async () => {
    seedLegacy('numeric');
    data.delete(`${KEY}.1`);
    expect(await storage.getItem(KEY)).toBeNull();
  });

  it('serializes two overlapping writes and leaves the second session durable', async () => {
    await storage.setItem(KEY, 'previous');
    backend.set.mockClear();
    const started = deferred();
    const release = deferred();
    backend.set.mockImplementationOnce(async (key: string, value: string) => {
      started.resolve();
      await release.promise;
      await persistSet(key, value);
    });
    const first = storage.setItem(KEY, 'first'.repeat(500));
    await started.promise;
    const second = storage.setItem(KEY, 'second'.repeat(500));
    // Let unrelated operations finish while the first write is suspended.
    // This exposes races rather than asserting before queued microtasks run.
    await storage.getItem('unrelated-key');
    expect(backend.set).toHaveBeenCalledTimes(1);
    release.resolve();
    await Promise.all([first, second]);
    expect(await storage.getItem(KEY)).toBe('second'.repeat(500));
    resetCache();
    expect(await storage.getItem(KEY)).toBe('second'.repeat(500));
  });

  it('does not expose a pending write and runs queued removal even after it fails', async () => {
    await storage.setItem(KEY, 'previous');
    const started = deferred();
    const release = deferred();
    backend.set.mockImplementationOnce(async () => {
      started.resolve();
      await release.promise;
      throw new Error('interrupted');
    });
    const write = storage.setItem(KEY, 'uncommitted');
    const failed = expect(write).rejects.toThrow('interrupted');
    await started.promise;
    const read = storage.getItem(KEY);
    const removal = storage.removeItem(KEY);
    let readSettled = false;
    void read.then(() => { readSettled = true; });
    await storage.getItem('unrelated-key');
    expect(readSettled).toBe(false);
    release.resolve();
    await failed;
    expect(await read).toBe('previous');
    await removal;
    expect(await storage.getItem(KEY)).toBeNull();
    resetCache();
    expect(await storage.getItem(KEY)).toBeNull();
  });

  it('serializes concurrent writes, removal and a read in invocation order', async () => {
    await storage.setItem(KEY, 'previous');
    const oldManifest = data.get(`${KEY}.n`);
    backend.set.mockClear();
    backend.del.mockClear();
    const started = deferred();
    const release = deferred();
    backend.set.mockImplementationOnce(async (key: string, value: string) => {
      started.resolve();
      await release.promise;
      await persistSet(key, value);
    });
    const first = storage.setItem(KEY, 'first'.repeat(500));
    await started.promise;
    const second = storage.setItem(KEY, 'second');
    const removal = storage.removeItem(KEY);
    const read = storage.getItem(KEY);
    expect(backend.set).toHaveBeenCalledTimes(1);
    expect(backend.del).not.toHaveBeenCalled();
    expect(data.get(`${KEY}.n`)).toBe(oldManifest);
    release.resolve();
    await Promise.all([first, second, removal]);
    expect(await read).toBeNull();
    expect(data.size).toBe(0);
    resetCache();
    expect(await storage.getItem(KEY)).toBeNull();
  });

  it('serializes a queued write after removal and preserves that newer session', async () => {
    await storage.setItem(KEY, 'previous');
    backend.set.mockClear();
    const started = deferred();
    const release = deferred();
    backend.del.mockImplementation(async (key: string) => {
      if (key === `${KEY}.n`) {
        started.resolve();
        await release.promise;
      }
      await persistDelete(key);
    });
    const removal = storage.removeItem(KEY);
    await started.promise;
    const write = storage.setItem(KEY, 'newer session');
    const read = storage.getItem(KEY);
    expect(backend.set).not.toHaveBeenCalled();
    release.resolve();
    await Promise.all([removal, write]);
    expect(await read).toBe('newer session');
    resetCache();
    expect(await storage.getItem(KEY)).toBe('newer session');
  });

  it('does not resurrect the cache when removal races an in-flight read', async () => {
    await storage.setItem(KEY, 'previous');
    resetCache();
    const started = deferred();
    const release = deferred();
    backend.get.mockImplementation(async (key: string) => {
      const value = data.get(key) ?? null;
      if (key.includes('.g.')) {
        started.resolve();
        await release.promise;
      }
      return value;
    });
    const read = storage.getItem(KEY);
    await started.promise;
    const removal = storage.removeItem(KEY);
    release.resolve();
    expect(await read).toBe('previous');
    await removal;
    expect(await storage.getItem(KEY)).toBeNull();
    resetCache();
    expect(await storage.getItem(KEY)).toBeNull();
  });

  it('does not block an unrelated key behind a pending write', async () => {
    const started = deferred();
    const release = deferred();
    backend.set.mockImplementationOnce(async (key: string, value: string) => {
      started.resolve();
      await release.promise;
      await persistSet(key, value);
    });
    const first = storage.setItem(KEY, 'first');
    await started.promise;
    await storage.setItem('other-key', 'independent');
    expect(await storage.getItem('other-key')).toBe('independent');
    release.resolve();
    await first;
  });

  it.each(['generation', 'numeric', 'unchunked'] as const)('deletes %s sessions and all reachable old storage', async (format) => {
    if (format === 'generation') await storage.setItem(KEY, 'session'.repeat(500));
    else seedLegacy(format);
    data.set(KEY, 'old fallback');
    data.set(`${KEY}.19`, 'stale chunk');
    await storage.getItem(KEY);
    events.length = 0;
    await storage.removeItem(KEY);
    expect(events[0]).toEqual({ operation: 'del', key: KEY });
    expect(events[1]).toEqual({ operation: 'del', key: `${KEY}.n` });
    expect(data.size).toBe(0);
    expect(await storage.getItem(KEY)).toBeNull();
    resetCache();
    expect(await storage.getItem(KEY)).toBeNull();
    await storage.removeItem(KEY);
    expect(await storage.getItem(KEY)).toBeNull();
  });

  it.each([KEY, `${KEY}.n`])('reports deletion failure at %s and permits a successful retry', async (failedKey) => {
    await storage.setItem(KEY, 'previous');
    data.set(KEY, 'stale fallback');
    backend.del.mockImplementation(async (key: string) => {
      if (key === failedKey) throw new Error('deletion failed');
      await persistDelete(key);
    });
    await expect(storage.removeItem(KEY)).rejects.toThrow('deletion failed');
    resetCache();
    expect(await storage.getItem(KEY)).toBe('previous');
    backend.del.mockImplementation(persistDelete);
    await storage.removeItem(KEY);
    expect(await storage.getItem(KEY)).toBeNull();
    resetCache();
    expect(await storage.getItem(KEY)).toBeNull();
  });

  it('keeps committed writes and deletions successful if unreachable chunk cleanup fails', async () => {
    await storage.setItem(KEY, 'previous');
    const previous = JSON.parse(data.get(`${KEY}.n`)!);
    backend.del.mockImplementation(async (key: string) => {
      if (key.includes('.g.') || /\.\d+$/.test(key)) throw new Error('cleanup failed');
      await persistDelete(key);
    });
    await expect(storage.setItem(KEY, 'replacement')).resolves.toBeUndefined();
    expect(data.has(`${KEY}.g.${previous.generation}.0`)).toBe(true);
    resetCache();
    expect(await storage.getItem(KEY)).toBe('replacement');
    await expect(storage.removeItem(KEY)).resolves.toBeUndefined();
    expect(await storage.getItem(KEY)).toBeNull();
    resetCache();
    expect(await storage.getItem(KEY)).toBeNull();
  });

  it('bounds cleanup even when legacy metadata is corrupt', async () => {
    data.set(`${KEY}.n`, '-100');
    data.set(KEY, 'stale fallback');
    data.set(`${KEY}.19`, 'stale chunk');
    await storage.removeItem(KEY);
    expect(backend.del).toHaveBeenCalledTimes(22);
    expect(data.size).toBe(0);
    resetCache();
    expect(await storage.getItem(KEY)).toBeNull();
  });
});

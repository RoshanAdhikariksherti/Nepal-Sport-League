// Session storage for supabase-js on Expo.
// Preferred backend: SecureStore (Keychain / Android Keystore) with the session
// JSON chunked to stay under the ~2KB value limit.
// Fallback: AsyncStorage — unencrypted, used when the running native SecureStore
// module is older than the JS API. Update Expo Go or use a development build
// to restore SecureStore support.
import * as SecureStore from 'expo-secure-store';
import { randomUUID } from 'expo-crypto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { writeDiagnosticLog } from './diagnostics';
import { registerSessionCacheReset } from './session-caches';

const CHUNK = 1800;
const MAX_CHUNKS = 20;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const opts: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
const safeKey = (k: string) => k.replace(/[^A-Za-z0-9._-]/g, '_');

type Backend = {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  del(key: string): Promise<void>;
};

type Manifest = {
  version: 1;
  generation: string;
  count: number;
  length: number;
};
type LegacyManifest = { count: number };

const secureBackend: Backend = {
  async get(key) {
    return SecureStore.getItemAsync(key, opts);
  },
  async set(key, value) {
    await SecureStore.setItemAsync(key, value, opts);
  },
  async del(key) {
    await SecureStore.deleteItemAsync(key, opts);
  },
};

const asyncBackend: Backend = {
  async get(key) {
    return AsyncStorage.getItem(key);
  },
  async set(key, value) {
    await AsyncStorage.setItem(key, value);
  },
  async del(key) {
    await AsyncStorage.removeItem(key);
  },
};

let backendPromise: Promise<Backend> | null = null;
const memoryCache = new Map<string, string>();
const queues = new Map<string, Promise<void>>();
registerSessionCacheReset(() => { memoryCache.clear(); });

// Include reads so cleanup cannot race an in-flight read and repopulate the
// cache with a superseded or deleted session. A failed operation never jams a key.
function serialize<T>(key: string, operation: () => Promise<T>): Promise<T> {
  const result = (queues.get(key) ?? Promise.resolve()).then(operation);
  const tail = result.then(() => undefined, () => undefined);
  queues.set(key, tail);
  void tail.then(() => {
    if (queues.get(key) === tail) queues.delete(key);
  });
  return result;
}

function getBackend(): Promise<Backend> {
  backendPromise ??= (async () => {
    try {
      // isAvailableAsync() is false when the native module predates the current
      // JS API (or when SecureStore does not exist on this platform).
      if (await SecureStore.isAvailableAsync()) return secureBackend;
      void writeDiagnosticLog(
        'auth.secure-storage.fallback',
        new Error('SecureStore native API unavailable; falling back to unencrypted AsyncStorage.'),
      );
    } catch (error) {
      void writeDiagnosticLog('auth.secure-storage.detect', error);
    }
    return asyncBackend;
  })();
  return backendPromise;
}

function parseManifest(raw: string | null): Manifest | LegacyManifest | null {
  if (raw === null) return null;
  if (/^\d+$/.test(raw)) {
    const count = Number(raw);
    return Number.isInteger(count) && count >= 1 && count <= MAX_CHUNKS ? { count } : null;
  }
  try {
    const value = JSON.parse(raw);
    if (
      value && value.version === 1 &&
      typeof value.generation === 'string' && UUID.test(value.generation) &&
      Number.isInteger(value.count) && value.count >= 1 && value.count <= MAX_CHUNKS &&
      Number.isInteger(value.length) && value.length >= 0 && value.length <= CHUNK * MAX_CHUNKS &&
      value.count === Math.max(1, Math.ceil(value.length / CHUNK))
    ) return value;
  } catch {
    // Invalid metadata must not revive an old unchunked session.
  }
  return null;
}

function chunkKey(key: string, manifest: Manifest | LegacyManifest, index: number): string {
  return 'generation' in manifest
    ? `${key}.g.${manifest.generation}.${index}`
    : `${key}.${index}`;
}

// Only called after replacing/removing the manifest. Cleanup failures must not
// turn an already committed write or deletion into a reported failure.
async function cleanup(backend: Backend, key: string, previous: Manifest | LegacyManifest | null): Promise<void> {
  const keys = Array.from({ length: MAX_CHUNKS }, (_, i) => `${key}.${i}`);
  if (previous && 'generation' in previous) {
    keys.push(...Array.from({ length: previous.count }, (_, i) => chunkKey(key, previous, i)));
  }
  await Promise.all(keys.map(async (chunk) => {
    try {
      await backend.del(chunk);
    } catch (error) {
      void writeDiagnosticLog('auth.secure-storage.cleanup', error);
    }
  }));
}

export const secureStorage = {
  getItem(key: string): Promise<string | null> {
    const k = safeKey(key);
    return serialize(k, async () => {
      if (memoryCache.has(k)) return memoryCache.get(k) ?? null;
      try {
        const backend = await getBackend();
        const raw = await backend.get(`${k}.n`);
        const manifest = parseManifest(raw);
        if (raw === null) {
          const unchunked = await backend.get(k);
          if (unchunked !== null) memoryCache.set(k, unchunked);
          return unchunked;
        }
        if (!manifest) return null;
        const parts = await Promise.all(
          Array.from({ length: manifest.count }, (_, i) => backend.get(chunkKey(k, manifest, i)))
        );
        if (parts.some((part, i) => part === null || (
          'generation' in manifest && part.length !== Math.min(CHUNK, manifest.length - i * CHUNK)
        ))) return null;
        const full = parts.join('');
        memoryCache.set(k, full);
        return full;
      } catch (error) {
        void writeDiagnosticLog('auth.secure-storage.read', error);
        return null;
      }
    });
  },

  setItem(key: string, value: string): Promise<void> {
    const k = safeKey(key);
    return serialize(k, async () => {
      const count = Math.max(1, Math.ceil(value.length / CHUNK));
      if (count > MAX_CHUNKS) throw new Error(`Session storage exceeds ${MAX_CHUNKS} chunks.`);
      const backend = await getBackend();
      const previous = parseManifest(await backend.get(`${k}.n`));
      const manifest: Manifest = { version: 1, generation: randomUUID(), count, length: value.length };
      // Never reuse chunk keys: an interrupted write leaves the previous
      // manifest and its entire generation untouched. Publish the pointer last.
      for (let i = 0; i < count; i++) {
        await backend.set(chunkKey(k, manifest, i), value.slice(i * CHUNK, (i + 1) * CHUNK));
      }
      await backend.set(`${k}.n`, JSON.stringify(manifest));
      memoryCache.set(k, value);
      await cleanup(backend, k, previous);
      try {
        await backend.del(k);
      } catch (error) {
        void writeDiagnosticLog('auth.secure-storage.cleanup', error);
      }
    });
  },

  removeItem(key: string): Promise<void> {
    const k = safeKey(key);
    return serialize(k, async () => {
      try {
        const backend = await getBackend();
        const previous = parseManifest(await backend.get(`${k}.n`));
        // Remove the legacy fallback first, so deleting the manifest cannot
        // reveal an older session. Failures are reported, not silent successes.
        await backend.del(k);
        await backend.del(`${k}.n`);
        memoryCache.delete(k);
        await cleanup(backend, k, previous);
      } catch (error) {
        void writeDiagnosticLog('auth.secure-storage.remove', error);
        throw error;
      }
    });
  },
};

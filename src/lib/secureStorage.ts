// Session storage for supabase-js on Expo.
// Preferred backend: SecureStore (Keychain / Android Keystore) with the session
// JSON chunked to stay under the ~2KB value limit.
// Fallback: AsyncStorage — used when the running native SecureStore module is
// older than the JS API (seen with outdated Expo Go builds, where the login
// otherwise crashes with "setValueWithKeyAsync is not a function"). Update
// Expo Go or use a development build to restore encrypted storage.
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { writeDiagnosticLog } from './diagnostics';
import { registerSessionCacheReset } from './session-caches';

const CHUNK = 1800;
const opts: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
const safeKey = (k: string) => k.replace(/[^A-Za-z0-9._-]/g, '_');

type Backend = {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  del(key: string): Promise<void>;
};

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
registerSessionCacheReset(() => { memoryCache.clear(); });

function getBackend(): Promise<Backend> {
  backendPromise ??= (async () => {
    try {
      // isAvailableAsync() is false when the native module predates the current
      // JS API (or when SecureStore does not exist on this platform).
      if (await SecureStore.isAvailableAsync()) return secureBackend;
      void writeDiagnosticLog(
        'auth.secure-storage.fallback',
        new Error('SecureStore native API unavailable; falling back to AsyncStorage.'),
      );
    } catch (error) {
      void writeDiagnosticLog('auth.secure-storage.detect', error);
    }
    return asyncBackend;
  })();
  return backendPromise;
}

export const secureStorage = {
  async getItem(key: string): Promise<string | null> {
    const k = safeKey(key);
    if (memoryCache.has(k)) {
      return memoryCache.get(k) ?? null;
    }
    try {
      const backend = await getBackend();
      const nStr = await backend.get(`${k}.n`);
      const n = Number(nStr);
      if (!Number.isInteger(n) || n < 1 || n > 20) {
        const unchunked = await backend.get(k);
        if (unchunked) {
          memoryCache.set(k, unchunked);
          return unchunked;
        }
        return null;
      }
      const parts = await Promise.all(
        Array.from({ length: n }, (_, i) => backend.get(`${k}.${i}`))
      );
      if (parts.some((part) => part == null)) return null;
      const full = parts.join('');
      memoryCache.set(k, full);
      return full;
    } catch (error) {
      void writeDiagnosticLog('auth.secure-storage.read', error);
      return null;
    }
  },

  async setItem(key: string, value: string): Promise<void> {
    const k = safeKey(key);
    memoryCache.set(k, value);
    const backend = await getBackend();
    const parts = value.match(new RegExp(`.{1,${CHUNK}}`, 'gs')) ?? [''];
    await Promise.all([
      ...parts.map((part, i) => backend.set(`${k}.${i}`, part)),
      backend.set(`${k}.n`, String(parts.length)),
    ]);
  },

  async removeItem(key: string): Promise<void> {
    const k = safeKey(key);
    memoryCache.delete(k);
    try {
      const backend = await getBackend();
      const n = Number(await backend.get(`${k}.n`)) || 0;
      await Promise.all([
        ...Array.from({ length: Math.min(n, 20) }, (_, i) => backend.del(`${k}.${i}`)),
        backend.del(`${k}.n`),
        backend.del(k),
      ]);
    } catch (error) {
      void writeDiagnosticLog('auth.secure-storage.remove', error);
    }
  },
};

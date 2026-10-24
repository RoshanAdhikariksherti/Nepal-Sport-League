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
    try {
      const backend = await getBackend();
      const k = safeKey(key);
      const n = Number(await backend.get(`${k}.n`));
      if (!Number.isInteger(n) || n < 1 || n > 20) return null;
      let out = '';
      for (let i = 0; i < n; i++) {
        const part = await backend.get(`${k}.${i}`);
        if (part == null) return null; // corrupted -> behave as signed-out instead of crashing
        out += part;
      }
      return out;
    } catch (error) { void writeDiagnosticLog('auth.secure-storage.read', error); return null; }
  },
  async setItem(key: string, value: string): Promise<void> {
    const backend = await getBackend();
    const k = safeKey(key);
    const parts = value.match(new RegExp(`.{1,${CHUNK}}`, 'gs')) ?? [''];
    for (let i = 0; i < parts.length; i++) await backend.set(`${k}.${i}`, parts[i]);
    await backend.set(`${k}.n`, String(parts.length));
  },
  async removeItem(key: string): Promise<void> {
    try {
      const backend = await getBackend();
      const k = safeKey(key);
      const n = Number(await backend.get(`${k}.n`)) || 0;
      for (let i = 0; i < Math.min(n, 20); i++) await backend.del(`${k}.${i}`);
      await backend.del(`${k}.n`);
    } catch (error) { void writeDiagnosticLog('auth.secure-storage.remove', error); }
  },
};

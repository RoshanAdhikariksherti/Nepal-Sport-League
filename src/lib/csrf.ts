import * as Crypto from 'expo-crypto';
import { Platform } from 'react-native';
import { registerSessionCacheReset } from './session-caches';

const CSRF_STORAGE_KEY = 'nsl_anti_csrf_token';
let inMemoryCsrfToken: string | null = null;

/**
 * Generates a cryptographically strong pseudo-random CSRF token (32 bytes hex).
 */
export function generateCsrfToken(): string {
  try {
    if (typeof Crypto.getRandomBytes === 'function') {
      const bytes = Crypto.getRandomBytes(32);
      return Array.from(bytes)
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Proceed to Web Crypto CSPRNG fallback
  }

  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const bytes = new Uint8Array(32);
    globalThis.crypto.getRandomValues(bytes);
    return Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }

  throw new Error('Cryptographically secure random generator unavailable.');
}

/**
 * Returns the current active CSRF token for the session, generating a new one if missing.
 */
export function getCsrfToken(): string {
  if (inMemoryCsrfToken) return inMemoryCsrfToken;

  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.sessionStorage) {
    try {
      const stored = window.sessionStorage.getItem(CSRF_STORAGE_KEY);
      if (stored && stored.length >= 24) {
        inMemoryCsrfToken = stored;
        return stored;
      }
    } catch {
      // Storage access restricted in private mode
    }
  }

  const newToken = generateCsrfToken();
  inMemoryCsrfToken = newToken;

  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.sessionStorage) {
    try {
      window.sessionStorage.setItem(CSRF_STORAGE_KEY, newToken);
    } catch {
      // Ignore
    }
  }

  return newToken;
}

/**
 * Regenerates the CSRF token upon sign-in or session invalidation to prevent session fixation.
 */
export function rotateCsrfToken(): string {
  inMemoryCsrfToken = null;
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.sessionStorage) {
    try {
      window.sessionStorage.removeItem(CSRF_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }
  return getCsrfToken();
}

// Rotate CSRF token automatically whenever session caches are cleared on sign-out.
registerSessionCacheReset(() => {
  try {
    rotateCsrfToken();
  } catch {
    inMemoryCsrfToken = null;
  }
});

/**
 * Header generator for state-changing HTTP requests (POST, PUT, PATCH, DELETE, RPC).
 */
export function getCsrfProtectionHeaders(): Record<string, string> {
  const token = getCsrfToken();
  return {
    'X-CSRF-Token': token,
    'X-Requested-With': 'XMLHttpRequest',
  };
}

/**
 * Server/Edge Function verification helper: checks if the incoming request has valid anti-CSRF headers.
 */
export function verifyCsrfHeaders(headers: Record<string, string | undefined> | Headers): boolean {
  let csrfHeader: string | null = null;
  let requestedWith: string | null = null;

  if (typeof (headers as Headers).get === 'function') {
    csrfHeader = (headers as Headers).get('x-csrf-token');
    requestedWith = (headers as Headers).get('x-requested-with');
  } else {
    const raw = headers as Record<string, string | undefined>;
    csrfHeader = raw['x-csrf-token'] || raw['X-CSRF-Token'] || null;
    requestedWith = raw['x-requested-with'] || raw['X-Requested-With'] || null;
  }

  // Cross-site HTML forms cannot set custom headers without triggering preflight
  if (!csrfHeader || csrfHeader.length < 16) return false;
  if (requestedWith !== 'XMLHttpRequest') return false;

  return true;
}

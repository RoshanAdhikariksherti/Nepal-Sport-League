import './supabase-crypto-polyfill';
import 'react-native-url-polyfill/auto';

import { createClient } from '@supabase/supabase-js';
import { secureStorage } from './secureStorage';
import { writeDiagnosticLog } from './diagnostics';
import { getCsrfProtectionHeaders } from './csrf';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? '';
const key =
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ?? '';

export const isSupabaseConfigured =
  (/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url) ||
    /^http:\/\/(localhost|127\.0\.0\.1):54321$/i.test(url)) &&
  (key.startsWith('sb_publishable_') || key.startsWith('eyJ')) &&
  !/placeholder|your[_ -]?project|your[_ -]?(public|anon)[_ -]?key/i.test(
    url + ' ' + key,
  );

if (!isSupabaseConfigured) {
  void writeDiagnosticLog('supabase.configuration', new Error('Supabase project URL or publishable key is missing or invalid.'));
}

// Keep the app bootable when a developer has not configured Supabase yet.
// Auth actions are disabled by `isSupabaseConfigured` until real values exist.
const clientUrl = isSupabaseConfigured ? url : 'https://placeholder.supabase.co';
const clientKey = isSupabaseConfigured ? key : 'sb_publishable_placeholder';

export const supabase = createClient(clientUrl, clientKey, {
  auth: {
    storage: secureStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
    storageKey: 'auth-token',
  },
  global: {
    headers: {
      'x-supabase-authorization': `Bearer ${clientKey}`,
    },
  },
});

// NOTE: There is intentionally no service-role / admin client here. The
// service-role key must never ship inside the app bundle (EXPO_PUBLIC_* vars
// are inlined into client JS and readable by anyone) — privileged operations
// belong in Supabase Edge Functions, which hold the key as a server secret.

// Slow-connection resilience: every request gets a hard timeout so screens
// fail fast instead of hanging, and connection-level failures retry once.
// Timeouts never retry (the request may have reached the server).
const REQUEST_TIMEOUT_MS = 12_000;
const UPLOAD_TIMEOUT_MS = 45_000;
const originalFetch = globalThis.fetch;

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const method = (init?.method ?? 'GET').toUpperCase();
  const hasBody = init?.body != null;
  const timeoutMs = hasBody ? UPLOAD_TIMEOUT_MS : REQUEST_TIMEOUT_MS;
  const retryable = method === 'GET' || method === 'HEAD' || method === 'OPTIONS';
  const callerSignal = init?.signal ?? null;
  let lastError: unknown = null;

  // CSRF protection: Attach anti-forgery tokens to state-changing operations
  let effectiveInit = init;
  if (!retryable) {
    const csrfHeaders = getCsrfProtectionHeaders();
    effectiveInit = {
      ...init,
      headers: {
        ...(init?.headers instanceof Headers ? Object.fromEntries((init.headers as any).entries()) : (init?.headers ?? {})),
        ...csrfHeaders,
      },
    };
  }

  if (callerSignal?.aborted) {
    const abortError = new Error('Request aborted');
    abortError.name = 'AbortError';
    throw abortError;
  }

  for (let attempt = 0; attempt < (retryable ? 2 : 1); attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const onCallerAbort = () => controller.abort();
    callerSignal?.addEventListener('abort', onCallerAbort, { once: true });
    try {
      return await originalFetch(input, { ...effectiveInit, signal: controller.signal });
    } catch (error) {
      lastError = error;
      if (controller.signal.aborted) break;
      // Genuine connection failure on an idempotent request (e.g. flaky
      // mobile data) — safe to retry once. Writes never auto-retry: the
      // first attempt may have reached the server.
      void writeDiagnosticLog('supabase.fetch_retry', error instanceof Error ? error : new Error(String(error)), {
        method,
        attempt,
      });
    } finally {
      clearTimeout(timer);
      callerSignal?.removeEventListener('abort', onCallerAbort);
    }
  }
  throw lastError;
}) as typeof fetch;
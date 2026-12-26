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

// Slow-connection resilience: tuned for 2G mobile networks with high latency and packet loss.
// Idempotent reads (GET/HEAD/OPTIONS and read-only RPCs) retry up to 2 times with exponential backoff.
// Timeouts are set to 22s for 2G cellular handshakes and 60s for uploads.
const REQUEST_TIMEOUT_MS = 22_000;
const UPLOAD_TIMEOUT_MS = 60_000;

// Capture and bind the host fetch implementation without mutating globalThis.fetch
// (window.fetch is a getter-only property in sandboxed/proxy web environments).
function getNativeFetch(): typeof fetch | undefined {
  if (typeof globalThis.fetch !== 'function') return undefined;
  return globalThis.fetch.bind(globalThis);
}

// Helper to determine if an RPC method is an idempotent read query
function isReadRpc(urlStr: string): boolean {
  const match = urlStr.match(/\/rest\/v1\/rpc\/([a-zA-Z0-9_-]+)/);
  if (!match) return false;
  const rpcName = match[1];
  return (
    rpcName.startsWith('get_') ||
    rpcName.startsWith('list_') ||
    rpcName.startsWith('search_') ||
    rpcName.startsWith('admin_list_') ||
    rpcName.startsWith('am_i_') ||
    rpcName.includes('leaderboard') ||
    rpcName === 'verify_invitation_code' ||
    rpcName === 'export_my_account_data'
  );
}

// In-flight request deduplication map for idempotent read queries
const inFlightRequests = new Map<string, Promise<Response>>();

export const resilientFetch: typeof fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const baseFetch = getNativeFetch();
  if (!baseFetch) {
    throw new Error('Fetch API is not available in this runtime.');
  }

  const request = typeof Request !== 'undefined' && input instanceof Request ? input : null;
  const method = (init?.method ?? request?.method ?? 'GET').toUpperCase();
  const urlStr = typeof input === 'string' ? input : input instanceof URL ? input.toString() : (input as Request).url ?? '';

  const isRead = isReadRpc(urlStr);
  const rawBody = init?.body ?? request?.body ?? null;
  const isBinaryUpload =
    rawBody != null &&
    typeof rawBody !== 'string' &&
    !(rawBody instanceof URLSearchParams);
  const timeoutMs = isBinaryUpload ? UPLOAD_TIMEOUT_MS : REQUEST_TIMEOUT_MS;
  const retryable = method === 'GET' || method === 'HEAD' || method === 'OPTIONS' || (method === 'POST' && isRead);
  const callerSignal = init?.signal ?? request?.signal ?? null;
  let lastError: unknown = null;

  // CSRF protection: Attach anti-forgery tokens to state-changing non-Edge-Function requests.
  // Supabase Edge Functions authenticate via Bearer JWT + apikey and do not allow custom
  // x-csrf-token / x-requested-with / x-supabase-authorization headers in CORS preflight.
  const requestHeaders = new Headers(init?.headers ?? request?.headers);
  const isEdgeFunction = /\/functions\/v1\//.test(urlStr);
  if (isEdgeFunction) {
    requestHeaders.delete('x-csrf-token');
    requestHeaders.delete('x-requested-with');
    requestHeaders.delete('x-supabase-authorization');
  } else if (!retryable) {
    for (const [headerKey, headerVal] of Object.entries(getCsrfProtectionHeaders())) {
      requestHeaders.set(headerKey, headerVal);
    }
  }
  const effectiveInit = { ...init, headers: requestHeaders };

  if (callerSignal?.aborted) {
    const abortError = new Error('Request aborted');
    abortError.name = 'AbortError';
    throw abortError;
  }

  // Request deduplication: Coalesce concurrent in-flight read requests for the same URL + body
  const bodyString = typeof init?.body === 'string' ? init.body : '';
  const identity = `${requestHeaders.get('authorization') ?? ''}:${requestHeaders.get('apikey') ?? ''}:${requestHeaders.get('x-supabase-authorization') ?? ''}`;
  const dedupeKey = retryable && !callerSignal ? `${method}:${urlStr}:${bodyString}:${identity}` : null;

  if (dedupeKey && inFlightRequests.has(dedupeKey)) {
    try {
      const response = await inFlightRequests.get(dedupeKey)!;
      return response.clone();
    } catch {
      // If the in-flight request failed, fall through to fresh execution
    }
  }

  const executeFetch = async (): Promise<Response> => {
    const maxAttempts = retryable ? 3 : 1;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      if (attempt > 0) {
        // Exponential backoff with jitter for 2G radio channel fading
        const backoffMs = Math.min(300 * Math.pow(1.5, attempt) + Math.random() * 150, 1500);
        await new Promise((resolve) => setTimeout(resolve, backoffMs));
      }

      let timedOut = false;
      const controller = new AbortController();
      const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);
      const onCallerAbort = () => controller.abort();
      callerSignal?.addEventListener('abort', onCallerAbort, { once: true });
      try {
        const signal =
          callerSignal && typeof AbortSignal !== 'undefined' && typeof AbortSignal.any === 'function'
            ? AbortSignal.any([controller.signal, callerSignal])
            : controller.signal;
        const response = await baseFetch(input, { ...effectiveInit, signal });
        if (
          retryable &&
          attempt < maxAttempts - 1 &&
          (response.status === 429 || response.status === 502 || response.status === 503 || response.status === 504)
        ) {
          void response.body?.cancel?.().catch(() => {});
          lastError = new Error(`Transient HTTP ${response.status}`);
          continue;
        }
        return response;
      } catch (error) {
        lastError = timedOut && !callerSignal?.aborted
          ? new Error(`Request timeout after ${timeoutMs}ms`)
          : error;
        if (callerSignal?.aborted) break;
        // Genuine connection failure on an idempotent request (e.g. flaky mobile data)
        void writeDiagnosticLog('supabase.fetch_retry', error instanceof Error ? error : new Error(String(error)), {
          method,
          attempt,
          url: urlStr.slice(0, 100),
        });
      } finally {
        clearTimeout(timer);
        callerSignal?.removeEventListener('abort', onCallerAbort);
      }
    }
    throw lastError;
  };

  if (dedupeKey) {
    const promise = executeFetch();
    inFlightRequests.set(dedupeKey, promise);
    try {
      const res = await promise;
      return res.clone();
    } finally {
      inFlightRequests.delete(dedupeKey);
    }
  }

  return executeFetch();
};

export const supabase = createClient(clientUrl, clientKey, {
  auth: {
    storage: secureStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
    storageKey: 'auth-token',
  },
  global: {
    fetch: resilientFetch,
    headers: {
      'x-supabase-authorization': `Bearer ${clientKey}`,
    },
  },
});

// NOTE: There is intentionally no service-role / admin client here. The
// service-role key must never ship inside the app bundle (EXPO_PUBLIC_* vars
// are inlined into client JS and readable by anyone) — privileged operations
// belong in Supabase Edge Functions, which hold the key as a server secret.
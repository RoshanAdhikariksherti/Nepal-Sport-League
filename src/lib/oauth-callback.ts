import { parseAuthUrlParams } from './auth-links';
import { supabase } from './supabase';

/**
 * Single-owner coordination for OAuth/email callback handling.
 *
 * The callback URL can arrive through several channels at once:
 * - the `WebBrowser.openAuthSessionAsync` result,
 * - a native deep link (`Linking` 'url' event),
 * - an initial URL when the app was cold-started by the link,
 * - a web page reload.
 *
 * This module makes the callback screen the only component that exchanges an
 * authorization code, and de-duplicates navigation for identical URLs.
 */

/** URL fragments that identify a link as an authentication callback. */
const AUTH_URL_HINTS = [
  '/auth/callback',
  'type=recovery',
  'flow=recovery',
  'type=signup',
  'type=invite',
  'type=email_change',
  'access_token=',
  'code=',
] as const;

export function isAuthCallbackUrl(url: string): boolean {
  return AUTH_URL_HINTS.some((hint) => url.includes(hint));
}

/**
 * In-flight PKCE code exchanges, keyed by authorization code. The same code
 * must only ever be exchanged once: Supabase rejects a replayed code with
 * "flow state not found", which is what turned duplicate callbacks into a
 * login-failure loop.
 */
const inFlightExchanges = new Map<string, Promise<void>>();

/**
 * Exchanges an OAuth authorization code for a session exactly once, no matter
 * how many components observe the same callback. A failed exchange is removed
 * from the map so a genuinely new attempt (fresh code) is not blocked.
 */
export function exchangeOAuthCodeOnce(code: string): Promise<void> {
  let exchange = inFlightExchanges.get(code);
  if (!exchange) {
    exchange = supabase.auth.exchangeCodeForSession(code).then(({ error }) => {
      if (error) throw error;
    });
    inFlightExchanges.set(code, exchange);
    exchange.catch(() => {
      // Let a later attempt retry a failed code instead of caching rejection.
      if (inFlightExchanges.get(code) === exchange) {
        inFlightExchanges.delete(code);
      }
    });
  }
  return exchange;
}

/**
 * Recently consumed callback URLs. Duplicate `Linking` events, the auth-tab
 * result plus a deep link, or a web reload can all surface the same URL; the
 * TTL bounds memory and lets a deliberately re-opened link work later.
 */
const handledUrls = new Map<string, number>();

const DEDUPE_WINDOW_MS = 15_000;

/**
 * Returns the parsed parameters the first time a callback URL is seen and
 * `null` for duplicates within the de-duplication window.
 */
export function consumeAuthCallbackUrl(url: string): Record<string, string> | null {
  const now = Date.now();
  for (const [key, seenAt] of handledUrls) {
    if (now - seenAt > DEDUPE_WINDOW_MS) handledUrls.delete(key);
  }
  if (handledUrls.has(url)) return null;
  handledUrls.set(url, now);
  return parseAuthUrlParams(url);
}

/** Test hook: resets the shared guards between test cases. */
export function __resetAuthCallbackGuardsForTests(): void {
  inFlightExchanges.clear();
  handledUrls.clear();
}

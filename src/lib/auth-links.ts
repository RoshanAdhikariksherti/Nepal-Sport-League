import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

export function authCallbackUrl(
  flow?: 'signup' | 'recovery',
): string {
  if (Platform.OS === 'web') {
    const configuredOrigin =
      process.env.EXPO_PUBLIC_WEB_URL?.trim();

    const currentOrigin =
      typeof window !== 'undefined'
        ? window.location.origin
        : '';

    const baseUrl = (
      configuredOrigin || currentOrigin
    ).replace(/\/$/, '');

    if (!baseUrl) {
      throw new Error(
        'The web authentication callback URL is not configured.',
      );
    }

    const url = new URL('/auth/callback', baseUrl);

    if (flow) {
      url.searchParams.set('flow', flow);
    }

    return url.toString();
  }

  // For mobile apps, Supabase email links contain the token in the URL fragment
  // (e.g., #access_token=...&refresh_token=...&type=recovery). We need to ensure
  // the base callback URL is registered so Supabase can append these parameters.
  // The deep link scheme must match what's configured in Supabase dashboard.
  return Linking.createURL('auth/callback', {
    queryParams: flow ? { flow } : undefined,
  });
}

function parseKeyValues(str: string, out: Record<string, string>) {
  for (const pair of str.split('&')) {
    if (!pair) continue;
    const eqIdx = pair.indexOf('=');
    const rawKey = eqIdx === -1 ? pair : pair.slice(0, eqIdx);
    const rawVal = eqIdx === -1 ? '' : pair.slice(eqIdx + 1);
    try {
      out[decodeURIComponent(rawKey)] = decodeURIComponent(rawVal);
    } catch {
      out[rawKey] = rawVal;
    }
  }
}

/**
 * Extracts all parameters from both the search query string (?) and
 * fragment (#) of a deep link or web URL across native and web.
 */
export function parseAuthUrlParams(urlString?: string | null): Record<string, string> {
  if (!urlString) return {};
  const params: Record<string, string> = {};

  const queryIndex = urlString.indexOf('?');
  const hashIndex = urlString.indexOf('#');

  // Parse query part
  if (queryIndex !== -1) {
    const end = hashIndex !== -1 && hashIndex > queryIndex ? hashIndex : urlString.length;
    const queryString = urlString.slice(queryIndex + 1, end);
    parseKeyValues(queryString, params);
  }

  // Parse fragment part
  if (hashIndex !== -1) {
    const hashString = urlString.slice(hashIndex + 1);
    parseKeyValues(hashString, params);
  }

  return params;
}

/**
 * Reads parameters from the URL fragment (`#...`) directly. Supabase email
 * links deliver tokens in the fragment, which the router does not surface as
 * search params. Returns an empty object on native (no `window`).
 */
export function readHashParams(): Record<string, string> {
  if (typeof window === 'undefined' || !window.location.hash) return {};
  const result: Record<string, string> = {};
  for (const pair of window.location.hash.replace(/^#/, '').split('&')) {
    if (!pair) continue;
    const separator = pair.indexOf('=');
    const key = separator === -1 ? pair : pair.slice(0, separator);
    const value = separator === -1 ? '' : pair.slice(separator + 1);
    try {
      result[decodeURIComponent(key)] = decodeURIComponent(value);
    } catch {
      result[key] = value;
    }
  }
  return result;
}

/**
 * Reads initial URL parameters across platforms (window on web, Linking on native).
 */
export async function getInitialAuthUrlParams(): Promise<Record<string, string>> {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined') {
      const fromSearch = parseAuthUrlParams(window.location.search);
      const fromHash = parseAuthUrlParams(window.location.hash);
      return { ...fromSearch, ...fromHash };
    }
    return {};
  }

  try {
    const initialUrl = await Linking.getInitialURL();
    if (initialUrl) {
      return parseAuthUrlParams(initialUrl);
    }
  } catch {
    // Ignore error
  }
  return {};
}

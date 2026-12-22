import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import * as Network from 'expo-network';

export interface NetworkStatus {
  /** True when the OS reports an active network interface (WiFi / cellular / ethernet). */
  isOnline: boolean;
  /** True when the device can actually reach the internet (may be false while `isOnline`). */
  hasInternetAccess: boolean;
  /** Force an immediate re-check (e.g. after a user taps "Retry"). */
  refresh: () => void;
}

interface Snapshot {
  isOnline: boolean;
  hasInternetAccess: boolean;
}

/**
 * Web fallback for when `expo-network` cannot report state (its native module is
 * absent / limited under `expo-web`). Never throws — worst case we assume online
 * so the app still attempts requests and the existing offline cache fallbacks
 * handle real failures.
 */
function readBrowserOnline(): Snapshot {
  try {
    const nav = typeof navigator !== 'undefined' ? navigator : undefined;
    if (nav && typeof nav.onLine === 'boolean') {
      return { isOnline: nav.onLine, hasInternetAccess: nav.onLine };
    }
  } catch {
    // navigator unavailable — fall through to optimistic default.
  }
  return { isOnline: true, hasInternetAccess: true };
}

async function readNetworkState(): Promise<Snapshot> {
  try {
    // Guard for environments where the native module isn't wired up (web/SSR/tests).
    if (typeof Network?.getNetworkStateAsync !== 'function') {
      return readBrowserOnline();
    }
    const state = await Network.getNetworkStateAsync();
    const isOnline = state?.isConnected === true;
    // `isInternetReachable` can be null while still probing; treat null as online-but-unproven
    // and keep `hasInternetAccess` optimistic to avoid false "offline" flashes.
    const hasInternetAccess =
      state?.isInternetReachable === false ? false : isOnline;
    return { isOnline, hasInternetAccess };
  } catch (error) {
    console.error('[use-network-status] getNetworkStateAsync failed, falling back to navigator.onLine', error);
    return readBrowserOnline();
  }
}

/**
 * Tracks device connectivity for the data layer / offline UI.
 *
 * - Reads once on mount.
 * - Re-checks when the app returns to the foreground (`AppState` → `active`).
 * - Subscribes to `expo-network`'s push listener when available (no polling).
 * - Cleans up every subscription on unmount. Expo-Go safe and web-guarded.
 */
export function useNetworkStatus(): NetworkStatus {
  const [status, setStatus] = useState<Snapshot>(() => ({ isOnline: true, hasInternetAccess: true }));
  const mounted = useRef(true);

  const recheck = useCallback(() => {
    void readNetworkState().then((next) => {
      if (mounted.current) {
        setStatus((prev) =>
          prev.isOnline === next.isOnline && prev.hasInternetAccess === next.hasInternetAccess
            ? prev
            : next,
        );
      }
    });
  }, []);

  useEffect(() => {
    mounted.current = true;
    recheck();

    // Re-check on foreground resume (no polling interval).
    const appStateSub = AppState?.addEventListener?.('change', (nextState) => {
      if (nextState === 'active') {
        recheck();
      }
    });

    // Push updates when the OS reports a change (best-effort; may be absent on web).
    let networkSub: { remove?: () => void } | undefined;
    try {
      if (typeof Network?.addNetworkStateListener === 'function') {
        networkSub = Network.addNetworkStateListener((state) => {
          if (!mounted.current) return;
          const isOnline = state?.isConnected === true;
          const hasInternetAccess =
            state?.isInternetReachable === false ? false : isOnline;
          setStatus((prev) =>
            prev.isOnline === isOnline && prev.hasInternetAccess === hasInternetAccess
              ? prev
              : { isOnline, hasInternetAccess },
          );
        });
      }
    } catch (error) {
      console.error('[use-network-status] network state listener unavailable', error);
    }

    return () => {
      mounted.current = false;
      appStateSub?.remove?.();
      networkSub?.remove?.();
    };
  }, [recheck]);

  return { isOnline: status.isOnline, hasInternetAccess: status.hasInternetAccess, refresh: recheck };
}

import { useCallback, useEffect, useMemo, useRef } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { debounce } from '@/lib/debounce';
import {
  realtimeManager,
  type RealtimeEvent,
  type RealtimePayload,
} from '@/lib/realtime-manager';

export interface UseRealtimeChannelOptions {
  /** Human-readable label for diagnostics; the physical channel name is managed internally. */
  name: string;
  table: string;
  event?: RealtimeEvent;
  /** Row filter, e.g. `conversation_id=eq.${id}`. */
  filter?: string;
  /** Called (debounced) when a matching row changes. Receives the latest payload. */
  onEvent: (payload?: RealtimePayload) => void;
  /** Coalesce a burst of row changes into one callback. Default 900ms. */
  debounceMs?: number;
  /** Gate the subscription (e.g. `isSupabaseConfigured`). No-op when false. */
  enabled?: boolean;
}

export interface RealtimeChannelHandle {
  /** Drop any pending debounced callback without unsubscribing. */
  cancelPending: () => void;
}

/**
 * Central, adoptable realtime subscription hook.
 *
 * Owns the full lifecycle so a screen cannot leak a channel: it subscribes while
 * the screen is focused AND the app is in the foreground, pauses (releases the
 * shared channel) on background, resumes on foreground, and guarantees cleanup
 * (release + debounce cancel) on blur/unmount via the effect return. Identical
 * `table+event+filter` subscriptions across simultaneously-mounted screens share
 * one underlying channel via `realtimeManager` (audit R-01/02/03 dedup).
 *
 * `onEvent` identity changes do NOT re-subscribe — the latest callback is held in
 * a ref — so consumers can pass inline closures without thrashing the channel.
 * Never throws; subscribe errors are logged by the manager.
 */
export function useRealtimeChannel(opts: UseRealtimeChannelOptions): RealtimeChannelHandle {
  const { name, table, event = '*', filter, onEvent, debounceMs = 900, enabled = true } = opts;

  const onEventRef = useRef(onEvent);
  useEffect(() => {
    onEventRef.current = onEvent;
  }, [onEvent]);

  const scheduledRef = useRef<{ run: (payload?: RealtimePayload) => void; cancel: () => void } | null>(null);

  const cancelPending = useCallback(() => {
    scheduledRef.current?.cancel();
  }, []);

  // Focus-gated: subscribe on focus, guaranteed unsubscribe on blur/unmount.
  useFocusEffect(
    useCallback(() => {
      if (!enabled) return;
      let cancelled = false;
      let lease: { release: () => void } | null = null;

      const scheduled = debounce((payload?: RealtimePayload) => {
        if (!cancelled) onEventRef.current(payload);
      }, debounceMs);
      scheduledRef.current = scheduled;

      const start = () => {
        if (lease || cancelled) return;
        try {
          lease = realtimeManager.acquire({
            table,
            event,
            filter,
            handler: (payload) => {
              if (!cancelled) scheduled.run(payload);
            },
          });
        } catch (cause) {
          console.error(`[useRealtimeChannel:${name}] acquire failed`, cause);
        }
      };

      const stop = () => {
        lease?.release();
        lease = null;
        scheduled.cancel();
      };

      // Only subscribe when foreground; pause on background, resume on foreground.
      let foreground = AppState?.currentState !== 'background';
      if (foreground) start();

      const appStateSub = AppState?.addEventListener?.('change', (state) => {
        foreground = state === 'active';
        if (foreground) start();
        else stop();
      });

      return () => {
        cancelled = true;
        appStateSub?.remove?.();
        stop();
        if (scheduledRef.current === scheduled) scheduledRef.current = null;
      };
    }, [enabled, table, event, filter, debounceMs, name]),
  );

  return useMemo(() => ({ cancelPending }), [cancelPending]);
}

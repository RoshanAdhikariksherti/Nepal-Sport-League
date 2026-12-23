import { Platform } from 'react-native';

import { supabase } from './supabase';

/**
 * Browser Back-Forward Cache (BFCache) recovery for Supabase Realtime.
 *
 * Root cause of the console message
 * `WebSocket ... failed: Page entered Back-Forward Cache`:
 * Chrome/Edge "freeze" the document and park it in the back/forward cache when
 * the user navigates away (back button, or a link that replaces the page). Any
 * open WebSocket must be torn down at that point, so the browser force-aborts
 * the Supabase Realtime socket and logs the abort. It is emitted by the browser
 * before app JS runs — it is NOT an application exception or a crash. The
 * accompanying `[boot-state]` line is just a `__DEV__` log from the root layout.
 *
 * While the tab is frozen, JS timers do not run, so Supabase's built-in
 * reconnect backoff cannot fire until the page is restored. This module makes
 * recovery deterministic and quiet:
 *  - on `freeze`  → gracefully `disconnect()` the socket ourselves, so the
 *    browser does not log a forced WS abort;
 *  - on `resume` / `pageshow(persisted)` → `connect()` again. Phoenix rejoins
 *    every still-registered channel on connection-up, so live subscriptions
 *    (both the `useRealtimeChannel` hook and the raw `supabase.channel()` ones)
 *    resume without a manual reload.
 *
 * Native (iOS/Android) has no BFCache, so this is a no-op there.
 */

/** The realtime client surface this recovery needs. */
export interface RealtimeRecoveryClient {
  isConnected(): boolean;
  connect(): void;
  disconnect(): void | Promise<unknown>;
}

export interface BfcacheRecoveryDeps {
  doc?: Pick<Document, 'addEventListener' | 'removeEventListener'>;
  win?: Pick<Window, 'addEventListener' | 'removeEventListener'>;
  log?: (message: string) => void;
}

/**
 * Pure, dependency-injected installer. Returns a disposer that removes every
 * listener it added. Safe to call with missing globals (no-op).
 */
export function installBfcacheRecovery(
  client: RealtimeRecoveryClient,
  deps: BfcacheRecoveryDeps,
): () => void {
  const { doc, win } = deps;
  const log = deps.log ?? ((message) => console.info(message));

  if (!doc && !win) return () => undefined;

  const attached: {
    target: Pick<Document, 'addEventListener' | 'removeEventListener'> | Pick<Window, 'addEventListener' | 'removeEventListener'>;
    type: string;
    handler: EventListener;
  }[] = [];
  const on = (
    target: BfcacheRecoveryDeps['doc'] | BfcacheRecoveryDeps['win'],
    type: string,
    handler: EventListener,
  ) => {
    if (!target) return;
    target.addEventListener(type, handler);
    attached.push({ target, type, handler });
  };

  const freeze = () => {
    if (!client.isConnected()) return;
    try {
      client.disconnect();
      log('[realtime] page frozen — realtime socket closed cleanly');
    } catch (cause) {
      console.error('[realtime] freeze disconnect failed', cause);
    }
  };

  const resume = () => {
    if (client.isConnected()) return;
    try {
      client.connect();
      log('[realtime] page resumed — realtime socket reconnecting');
    } catch (cause) {
      console.error('[realtime] resume connect failed', cause);
    }
  };

  const pageshow = ((event: PageTransitionEvent) => {
    // persisted === true means the page was restored from BFCache, i.e. the
    // socket was torn down while it was parked.
    if (event.persisted) resume();
  }) as EventListener;

  // Page Lifecycle `freeze`/`resume` fire on the document; `pageshow` on window.
  on(doc, 'freeze', freeze);
  on(doc, 'resume', resume);
  on(win, 'pageshow', pageshow);

  return () => {
    for (const { target, type, handler } of attached) {
      target.removeEventListener(type, handler);
    }
    attached.length = 0;
  };
}

/**
 * Wire the recovery to the live Supabase realtime client. Only active on web;
 * returns a no-op disposer on native. Call once at app root.
 */
export function installRealtimeBfcacheRecovery(): () => void {
  if (Platform.OS !== 'web' || typeof document === 'undefined' || typeof window === 'undefined') {
    return () => undefined;
  }
  return installBfcacheRecovery(supabase.realtime as unknown as RealtimeRecoveryClient, {
    doc: document,
    win: window,
  });
}

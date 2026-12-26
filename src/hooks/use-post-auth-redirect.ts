import { useEffect, useRef } from 'react';
import { useRouter, type Href } from 'expo-router';
import { useAuthSession } from '@/lib/auth-session';
import { writeDiagnosticLog } from '@/lib/diagnostics';

/**
 * Delays (ms) between redirect attempts.
 *
 * The authenticated routes live behind `Stack.Protected`, which removes them
 * from the navigator until a session exists. React Navigation silently drops
 * navigation actions that target a route that is not registered yet, so a
 * redirect issued in the same tick the session is created never happens and
 * the user stays on the auth screen. The redirect is therefore retried until
 * the navigator knows about the route.
 */
const RETRY_DELAYS_MS = [120, 240, 480, 960, 1500, 2500];

/**
 * Redirects to an authenticated route once the session has been published by
 * the auth provider.
 *
 * @param target Route to open, e.g. `/(tabs)/home`.
 * @param ready Set to `true` when the authentication step finished and the
 * redirect may run. Keeps the screen on the current route while the exchange
 * is still in flight.
 * @param requireSession Wait for a session before redirecting. Only turn this
 * off for routes that are reachable without a session, such as the password
 * recovery screen.
 */
export function usePostAuthRedirect(
  target: Href,
  ready: boolean,
  requireSession = true,
) {
  const router = useRouter();
  const { session } = useAuthSession();
  const started = useRef(false);
  const targetRef = useRef(target);
  const hasSession = Boolean(session);

  // Keep the latest target without making it a dependency of the redirect
  // effect, so a new target object never restarts (and cancels) the redirect.
  useEffect(() => {
    targetRef.current = target;
  }, [target]);

  useEffect(() => {
    if (!ready) return;
    if (requireSession && !hasSession) return;
    if (started.current) return;

    started.current = true;
    let cancelled = false;
    const timers: ReturnType<typeof setTimeout>[] = [];

    const run = async () => {
      for (const delay of RETRY_DELAYS_MS) {
        await new Promise<void>((resolve) => {
          timers.push(setTimeout(resolve, delay));
        });

        if (cancelled) return;

        void writeDiagnosticLog(
          'auth.redirect',
          new Error('Redirecting after authentication'),
          { target: typeof targetRef.current === 'string' ? targetRef.current : targetRef.current.pathname },
        );

        router.replace(targetRef.current);
      }
    };

    void run();

    return () => {
      cancelled = true;
      started.current = false;
      timers.forEach((timer) => clearTimeout(timer));
    };
  }, [hasSession, ready, requireSession, router]);
}

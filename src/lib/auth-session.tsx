import { createContext, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react';
import type { Session } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { writeDiagnosticLog } from '@/lib/diagnostics';
import { registerForPushNotificationsAsync, subscribeToPushTokenRefresh } from '@/lib/push-notifications';
import { reporting } from '@/lib/reporting';

type AuthSessionState = {
  session: Session | null;
  isLoading: boolean;
};

const AuthSessionContext = createContext<AuthSessionState | null>(null);

export function AuthSessionProvider({ children }: PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(isSupabaseConfigured);

  useEffect(() => {
    if (!isSupabaseConfigured) return;

    let active = true;
    // Ignore a slow initial storage read if a sign-in/sign-out event has
    // already delivered a newer session.
    let authEventVersion = 0;
    let lastRegisteredUserId: string | null = null;
    const maybeRegisterPushToken = (userId: string | undefined) => {
      if (!userId || lastRegisteredUserId === userId) return;
      lastRegisteredUserId = userId;
      void registerForPushNotificationsAsync();
    };

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      authEventVersion += 1;
      setSession(nextSession);
      reporting.setUserContext(nextSession?.user ? { id: nextSession.user.id } : null);
      setIsLoading(false);
      if (event === 'SIGNED_OUT') {
        lastRegisteredUserId = null;
      }
      // Register the push token on actual sign-in events only, not on every
      // token refresh. INITIAL_SESSION fires when the stored session is restored
      // at app launch; SIGNED_IN fires on new logins.
      const isSignInEvent =
        event === 'SIGNED_IN' ||
        event === 'INITIAL_SESSION';
      if (isSignInEvent && nextSession?.user) {
        maybeRegisterPushToken(nextSession.user.id);
      }
    });

    const initialEventVersion = authEventVersion;
    void supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) {
        void writeDiagnosticLog('auth.session.initialize', error);
      }
      if (authEventVersion === initialEventVersion) {
        setSession(error ? null : data.session);
        reporting.setUserContext(data?.session?.user ? { id: data.session.user.id } : null);
        if (data.session?.user) {
          maybeRegisterPushToken(data.session.user.id);
        }
      }
      setIsLoading(false);
    }).catch((error: unknown) => {
      if (!active) return;
      void writeDiagnosticLog('auth.session.initialize', error);
      if (authEventVersion === initialEventVersion) setSession(null);
      setIsLoading(false);
    });

    const unsubscribeTokenRefresh = subscribeToPushTokenRefresh();

    return () => {
      active = false;
      subscription.unsubscribe();
      unsubscribeTokenRefresh();
    };
  }, []);

  // Memoised so a provider re-render (theme change, hot reload) does not push a
  // new context value into every signed-in screen and re-render the whole tree.
  const value = useMemo<AuthSessionState>(() => ({ session, isLoading }), [session, isLoading]);

  return <AuthSessionContext.Provider value={value}>{children}</AuthSessionContext.Provider>;
}

export function useAuthSession() {
  const value = useContext(AuthSessionContext);
  if (!value) throw new Error('useAuthSession must be used inside AuthSessionProvider.');
  return value;
}

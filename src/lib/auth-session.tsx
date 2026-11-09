import { createContext, useContext, useEffect, useMemo, useState, type PropsWithChildren } from 'react';
import type { Session } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { writeDiagnosticLog } from '@/lib/diagnostics';
import { registerForPushNotificationsAsync } from '@/lib/push-notifications';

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
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      authEventVersion += 1;
      setSession(nextSession);
      setIsLoading(false);
      if (nextSession?.user) {
        void registerForPushNotificationsAsync();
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
        if (data.session?.user) {
          void registerForPushNotificationsAsync();
        }
      }
      setIsLoading(false);
    }).catch((error: unknown) => {
      if (!active) return;
      void writeDiagnosticLog('auth.session.initialize', error);
      if (authEventVersion === initialEventVersion) setSession(null);
      setIsLoading(false);
    });

    return () => {
      active = false;
      subscription.unsubscribe();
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

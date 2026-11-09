import { useEffect, useState } from 'react';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { registerSessionCacheReset } from '@/lib/session-caches';

export type PlatformAdminState = 'unknown' | 'yes' | 'no';

/**
 * Whether the signed-in user is a platform admin.
 *
 * Asks the `am_i_platform_admin` RPC (supabase/migrations/20261101000001). Until that
 * migration is applied the RPC is missing and PostgREST answers PGRST202; in that case
 * the state stays `unknown` so the UI keeps its previous behaviour instead of hiding
 * admin entry points from the real administrator.
 *
 * The answer is cached per user for the lifetime of the process: the profile tab and
 * the admin console both ask for it, and it cannot change without a new session.
 */
let cached: { userId: string; state: PlatformAdminState } | null = null;
registerSessionCacheReset(() => { cached = null; });

export function usePlatformAdmin(): PlatformAdminState {
  const [state, setState] = useState<PlatformAdminState>(cached?.state ?? 'unknown');

  useEffect(() => {
    let active = true;
    let userId = '';
    if (!isSupabaseConfigured) return () => { active = false; };
    void (async () => {
      // getSession reads the cached session; auth.getUser() would add a network
      // round-trip before the RPC could even start.
      const { data: auth } = await supabase.auth.getSession();
      if (!active) return;
      userId = auth.session?.user.id ?? '';
      if (!userId) { setState('no'); return; }
      if (cached?.userId === userId) { setState(cached.state); return; }
      const { data, error } = await supabase.rpc('am_i_platform_admin');
      if (!active) return;
      const next: PlatformAdminState = error ? 'unknown' : (data === true ? 'yes' : 'no');
      cached = { userId, state: next };
      setState(next);
    })();
    return () => { active = false; };
  }, []);

  return state;
}

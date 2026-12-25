import { useEffect, useState, useCallback, useMemo } from 'react';
import { AppState } from 'react-native';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { debounce } from '@/lib/debounce';

export type UnreadCounts = {
  unreadMessages: number;
  unreadNotifications: number;
  totalUnread: number;
  refresh: () => Promise<void>;
};

const refreshListeners = new Set<() => void>();

/**
 * Notify active `useUnreadCounts` hooks to re-fetch counts immediately
 * (for example, right after marking a conversation or notification read).
 */
export function notifyUnreadCountsChanged(): void {
  for (const listener of refreshListeners) {
    listener();
  }
}

export function useUnreadCounts(): UnreadCounts {
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  const fetchCounts = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const userId = sessionData.session?.user.id;
      if (!userId) {
        setUnreadMessages(0);
        setUnreadNotifications(0);
        return;
      }

      // Query unread notifications count
      const { count: notifCount, error: notifErr } = await supabase
        .from('notifications')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', userId)
        .is('read_at', null);

      if (!notifErr && typeof notifCount === 'number') {
        setUnreadNotifications(notifCount);
      }

      // Query unread messages: prefer the lightweight count RPC when it is
      // applied server-side; fall back to summing list_my_chats rows until then.
      try {
        const { data: totalUnread, error: countErr } = await supabase.rpc('get_total_unread_count');
        if (!countErr && typeof totalUnread === 'number') {
          setUnreadMessages(totalUnread);
        } else {
          const { data: chatsData, error: chatsErr } = await supabase.rpc('list_my_chats', {
            p_limit: 100,
            p_offset: 0,
          });
          if (!chatsErr && Array.isArray(chatsData)) {
            const totalUnreadChat = chatsData.reduce(
              (acc: number, c: { unread_count?: number | string | null }) => acc + (Number(c.unread_count) || 0),
              0,
            );
            setUnreadMessages(totalUnreadChat);
          }
        }
      } catch {
        // Fallback or guest
      }
    } catch {
      // Ignore network errors
    }
  }, []);

  const debouncedFetch = useMemo(() => debounce(fetchCounts, 600), [fetchCounts]);

  useEffect(() => {
    let cancelled = false;
    // Track foreground state so realtime-triggered count fetches are skipped while the
    // app is backgrounded (no unnecessary background network/battery use). The badge is
    // refreshed on resume by the 'active' branch of the AppState listener below.
    let foreground = true;
    const run = async () => {
      await Promise.resolve();
      if (!cancelled) {
        await fetchCounts();
      }
    };
    void run();

    const triggerRefresh = () => {
      if (!cancelled) void fetchCounts();
    };
    refreshListeners.add(triggerRefresh);

    const appStateSub = AppState?.addEventListener?.('change', (state) => {
      foreground = state === 'active';
      if (state === 'active' && !cancelled) {
        debouncedFetch.run();
      }
    });

    if (!isSupabaseConfigured) {
      return () => {
        cancelled = true;
        refreshListeners.delete(triggerRefresh);
        appStateSub?.remove?.();
      };
    }

    const { data: authSub } = supabase.auth.onAuthStateChange(() => {
      if (!cancelled) void fetchCounts();
    });

    // Realtime channel for notifications, messages, and conversation_members read-state updates
    // React Strict Mode and fast refresh can briefly overlap effect cleanup with
    // a new mount. A unique channel name prevents Supabase from handing the new
    // effect an already-subscribed channel (which rejects additional `.on()`s).
    const channel = supabase
      .channel(`unread_counters_global:${Date.now()}:${Math.random().toString(36).slice(2)}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications' },
        () => {
          if (!cancelled && foreground) debouncedFetch.run();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'messages' },
        () => {
          if (!cancelled && foreground) debouncedFetch.run();
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'conversation_members' },
        () => {
          if (!cancelled && foreground) debouncedFetch.run();
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      refreshListeners.delete(triggerRefresh);
      appStateSub?.remove?.();
      authSub?.subscription?.unsubscribe();
      debouncedFetch.cancel();
      void supabase.removeChannel(channel);
    };
  }, [fetchCounts, debouncedFetch]);

  return {
    unreadMessages,
    unreadNotifications,
    totalUnread: unreadMessages + unreadNotifications,
    refresh: fetchCounts,
  };
}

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
  const [userId, setUserId] = useState<string | null>(null);

  const fetchCounts = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const currentUserId = sessionData.session?.user.id ?? null;
      setUserId((prev) => (prev === currentUserId ? prev : currentUserId));
      if (!currentUserId) {
        setUnreadMessages(0);
        setUnreadNotifications(0);
        return;
      }

      // Query unread notifications count and unread messages count in parallel.
      const [notifRes, countRes] = await Promise.all([
        supabase
          .from('notifications')
          .select('*', { count: 'exact', head: true })
          .eq('user_id', currentUserId)
          .is('read_at', null),
        Promise.resolve(supabase.rpc('get_total_unread_count')).catch(() => ({
          data: null,
          error: new Error('rpc_failed'),
        })),
      ]);

      if (!notifRes.error && typeof notifRes.count === 'number') {
        setUnreadNotifications(notifRes.count);
      }

      // Prefer the lightweight count RPC; fall back to summing list_my_chats rows.
      try {
        if (!countRes.error && typeof countRes.data === 'number') {
          setUnreadMessages(countRes.data);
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

    const { data: authSub } = supabase.auth.onAuthStateChange((_event, session) => {
      if (cancelled) return;
      const nextUserId = session?.user?.id ?? null;
      setUserId((prev) => (prev === nextUserId ? prev : nextUserId));
      void fetchCounts();
    });

    return () => {
      cancelled = true;
      refreshListeners.delete(triggerRefresh);
      appStateSub?.remove?.();
      authSub?.subscription?.unsubscribe();
      debouncedFetch.cancel();
    };
  }, [fetchCounts, debouncedFetch]);

  useEffect(() => {
    if (!isSupabaseConfigured || !userId) return;
    let cancelled = false;
    let foreground = AppState?.currentState ? AppState.currentState === 'active' : true;

    const appStateSub = AppState?.addEventListener?.('change', (state) => {
      foreground = state === 'active';
    });

    // User-scoped realtime channel so notifications and read-state updates are
    // filtered server-side by user_id instead of broadcasting on a global channel.
    const channel = supabase
      .channel(`unread_counters:${userId}:${Date.now()}:${Math.random().toString(36).slice(2)}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
        () => {
          if (!cancelled && foreground) debouncedFetch.run();
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        () => {
          if (!cancelled && foreground) debouncedFetch.run();
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'conversation_members', filter: `user_id=eq.${userId}` },
        () => {
          if (!cancelled && foreground) debouncedFetch.run();
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      appStateSub?.remove?.();
      void supabase.removeChannel(channel);
    };
  }, [userId, debouncedFetch]);

  return {
    unreadMessages,
    unreadNotifications,
    totalUnread: unreadMessages + unreadNotifications,
    refresh: fetchCounts,
  };
}

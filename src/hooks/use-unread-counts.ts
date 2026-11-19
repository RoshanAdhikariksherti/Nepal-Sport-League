import { useEffect, useState, useCallback, useMemo } from 'react';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { debounce } from '@/lib/debounce';

export type UnreadCounts = {
  unreadMessages: number;
  unreadNotifications: number;
  totalUnread: number;
  refresh: () => Promise<void>;
};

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

      // Query unread messages from list_my_chats
      try {
        const { data: chatsData, error: chatsErr } = await supabase.rpc('list_my_chats');
        if (!chatsErr && Array.isArray(chatsData)) {
          const totalUnreadChat = chatsData.reduce((acc: number, c: any) => acc + (Number(c.unread_count) || 0), 0);
          setUnreadMessages(totalUnreadChat);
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

    if (!isSupabaseConfigured) {
      return () => { cancelled = true; };
    }

    // Realtime channel for notifications and messages with debounce to prevent 2G network flooding
    const channel = supabase
      .channel('unread_counters_global')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'notifications' },
        () => {
          if (!cancelled) debouncedFetch.run();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'messages' },
        () => {
          if (!cancelled) debouncedFetch.run();
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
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

import { friendlyError } from '@/lib/errors';
import { realtimeStatusLogger } from '@/lib/diagnostics';
import { useCallback, useMemo, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { screenColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';
import { Button, EmptyState, ErrorState, Screen, ScreenHeader, showToast } from '@/components/ui';
import { listEndReachedThreshold, listPerfProps } from '@/lib/list-perf';
import { usePaginatedList } from '@/hooks/use-paginated-list';
import { notifyUnreadCountsChanged } from '@/hooks/use-unread-counts';
import { resolveNotificationRoute } from '@/lib/notification-routing';
import { useLanguage } from '@/lib/i18n';

type NotificationItem = { id: number; kind: string; title: string; body: string; data: Record<string, string>; read_at: string | null; created_at: string };

export default function AppNotificationsScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({ filterBar: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 8 }, filterChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }, filterChipActive: { backgroundColor: colors.accent, borderColor: colors.accent }, filterText: { fontSize: 12, fontWeight: '600', color: colors.textSecondary }, filterTextActive: { color: colors.onPrimary, fontWeight: '700' }, content: { padding: 16, paddingBottom: 24, flexGrow: 1 }, notifCard: { backgroundColor: colors.surface, padding: 14, borderRadius: 10, marginBottom: 10 }, unreadCard: { borderLeftWidth: 3, borderLeftColor: colors.accent }, notifRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 }, unreadDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent, marginTop: 6 }, copy: { flex: 1 }, title: { color: colors.text, fontSize: 13, fontWeight: 'bold', marginBottom: 2 }, notifText: { color: colors.textSecondary, fontSize: 13, lineHeight: 18 }, cardBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }, timeText: { color: colors.textMuted, fontSize: 11 } }), [colors]);

  const navigation = useAppNavigation();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const fetchPage = useCallback(async (offset: number, limit: number) => {
    // getSession reads the cached session; it does not add a network round-trip
    // per page the way auth.getUser() does.
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user.id;
    if (!userId) throw new Error(tx('Sign in to view notifications.', 'सूचना हेर्न साइन इन गर्नुहोस्।'));
    const { data, error: queryError, count } = await supabase
      .from('notifications')
      .select('id, kind, title, body, data, read_at, created_at', { count: 'exact' })
      .eq('user_id', userId)
      .order('id', { ascending: false })
      .range(offset, offset + limit - 1);
    if (queryError) throw queryError;
    return { rows: (data ?? []) as NotificationItem[], total: count ?? null };
  }, []);

  const {
    items: notifications,
    setItems: setNotifications,
    status,
    error,
    loadingMore,
    loadMore,
    refresh,
  } = usePaginatedList<NotificationItem>({
    queryKey: 'notifications',
    fetchPage,
    getKey: (item) => String(item.id),
    pageSize: 25,
    enabled: isSupabaseConfigured,
  });
  const loading = status === 'loading';
  const listError = isSupabaseConfigured ? error : tx('Notifications are temporarily unavailable. Please try again later.', 'सूचनाहरू अहिलेका लागि उपलब्ध छैनन्। पछि फेरि प्रयास गर्नुहोस्।');

  // Realtime invalidates the first page; debounced so a burst of notifications
  // triggers one refetch instead of one per row.
  useFocusEffect(useCallback(() => {
    if (!isSupabaseConfigured) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let channel: ReturnType<typeof supabase.channel> | undefined;
    void supabase.auth.getSession().then(({ data }) => {
      if (!active || !data.session?.user.id) return;
      const userId = data.session.user.id;
      channel = supabase.channel(`notifications:${userId}`).on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` }, () => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => { refresh(); }, 700);
      }).subscribe(realtimeStatusLogger('notifications'));
    });
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [refresh]));

  const markAllRead = async () => {
    try {
      const { error: rpcError } = await supabase.rpc('mark_all_notifications_read');
      if (rpcError) { showToast.error(friendlyError(rpcError), tx('Could not update notifications', 'सूचनाहरू अद्यावधिक गर्न सकिएन')); return; }
      const now = new Date().toISOString();
      setNotifications((current) => current.map((item) => ({ ...item, read_at: item.read_at ?? now })));
      notifyUnreadCountsChanged();
    } catch (err) {
      showToast.error(friendlyError(err), tx('Could not update notifications', 'सूचनाहरू अद्यावधिक गर्न सकिएन'));
    }
  };

  const openNotification = async (item: NotificationItem) => {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const sessionUserId = sessionData.session?.user.id;
      if (!item.read_at && sessionUserId) {
        const { error: updateError } = await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', item.id).eq('user_id', sessionUserId);
        if (updateError) showToast.error(friendlyError(updateError), tx('Could not mark as read', 'पढिएको चिन्न लगाउन सकिएन'));
        else {
          setNotifications((current) => current.map((n) => n.id === item.id ? { ...n, read_at: new Date().toISOString() } : n));
          notifyUnreadCountsChanged();
        }
      }
    } catch (err) {
      showToast.error(friendlyError(err), tx('Error updating notification', 'सूचना अद्यावधिक गर्दा त्रुटि'));
    }
    const target = resolveNotificationRoute(item.kind, item.data ?? {});
    if (target.screen !== 'AppNotifications') {
      navigation.navigate(target.screen, target.params);
    }
  };

  const unreadCount = useMemo(() => notifications.filter((n) => !n.read_at).length, [notifications]);
  const visibleNotifications = useMemo(
    () => (filter === 'unread' ? notifications.filter((n) => !n.read_at) : notifications),
    [filter, notifications],
  );

  const hasUnread = notifications.some((n) => !n.read_at);

  return (
    <Screen
      scroll={false}
      header={
        <ScreenHeader
          title={tx(`Notifications${unreadCount > 0 ? ` (${unreadCount})` : ''}`, `सूचनाहरू${unreadCount > 0 ? ` (${unreadCount})` : ''}`)}
          left={
            <Button
              iconOnly
              variant="ghost"
              icon="chevron-back"
              accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')}
              onPress={navigation.goBack}
            />
          }
          right={
            <Button
              size="sm"
              variant="ghost"
              label={tx('Mark all read', 'सबै पढिएको चिन्ह लगाउनुहोस्')}
              disabled={!hasUnread}
              accessibilityLabel={tx('Mark all notifications as read', 'सबै सूचना पढिएको चिन्ह लगाउनुहोस्')}
              onPress={() => void markAllRead()}
            />
          }
        />
      }
    >
      <View style={[styles.filterBar, screenColumn]}>
        {(['all', 'unread'] as const).map((tab) => (
          <TouchableOpacity
            key={tab}
            accessibilityRole="button"
            accessibilityState={{ selected: filter === tab }}
            style={[styles.filterChip, filter === tab && styles.filterChipActive]}
            onPress={() => setFilter(tab)}
          >
            <Text style={[styles.filterText, filter === tab && styles.filterTextActive]}>
              {tab === 'all' ? tx(`All (${notifications.length})`, `सबै (${notifications.length})`) : tx(`Unread (${unreadCount})`, `नपढेका (${unreadCount})`)}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
      <FlatList
        data={visibleNotifications}
        keyExtractor={(item) => String(item.id)}
        contentContainerStyle={[styles.content, screenColumn]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={loading && notifications.length > 0} onRefresh={() => { void refresh(); }} />}
        {...listPerfProps}
        onEndReached={() => loadMore()}
        onEndReachedThreshold={listEndReachedThreshold}
        ListFooterComponent={loadingMore ? <ActivityIndicator size="small" color={colors.accent} style={{ paddingVertical: 16 }} /> : null}
        ListEmptyComponent={
          loading ? (
            <ListSkeleton rows={4} />
          ) : listError ? (
            <ErrorState title={tx("Couldn't load notifications", 'सूचनाहरू ल्याउन सकिएन')} message={listError} retryLabel={tx('Try again', 'फेरि प्रयास गर्नुहोस्')} onRetry={() => { void refresh(); }} />
          ) : (
            <EmptyState
              emoji="🔔"
              title={filter === 'unread' ? tx('No unread notifications', 'कुनै नपढेको सूचना छैन') : tx("You're all caught up", 'सबै हेरिसकियो')}
              subtitle={tx('New activity will appear here.', 'नयाँ गतिविधि यहाँ देखिनेछ।')}
            />
          )
        }
        renderItem={({ item }) => (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${item.title}. ${item.body}`} accessibilityState={{ selected: !item.read_at }} activeOpacity={0.8} style={[styles.notifCard, !item.read_at && styles.unreadCard]} onPress={() => void openNotification(item)}>
            <View style={styles.notifRow}>{!item.read_at && <View style={styles.unreadDot} />}<View style={styles.copy}><Text style={styles.title}>{item.title}</Text><Text style={styles.notifText}>{item.body}</Text></View></View>
            <View style={styles.cardBottom}><Text style={styles.timeText}>{new Date(item.created_at).toLocaleString()}</Text><Ionicons name="chevron-forward" size={14} color={colors.accent} /></View>
          </TouchableOpacity>
        )}
      />
    </Screen>
  );
}


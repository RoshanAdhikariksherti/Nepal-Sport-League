import { friendlyError } from '@/lib/errors';
import { realtimeStatusLogger } from '@/lib/diagnostics';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useMemo, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { ActivityIndicator, Alert, FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { screenColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';
import { listEndReachedThreshold, listPerfProps } from '@/lib/list-perf';
import { usePaginatedList } from '@/hooks/use-paginated-list';
import { notifyUnreadCountsChanged } from '@/hooks/use-unread-counts';
import { resolveNotificationRoute } from '@/lib/notification-routing';

type NotificationItem = { id: number; kind: string; title: string; body: string; data: Record<string, string>; read_at: string | null; created_at: string };

export default function AppNotificationsScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({ container: commonStyles.screenContainer, header: commonStyles.header, headerTitle: commonStyles.headerTitle, readAll: { color: colors.accent, fontSize: 12, fontWeight: '600' }, disabled: { opacity: 0.4 }, filterBar: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 8 }, filterChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }, filterChipActive: { backgroundColor: colors.accent, borderColor: colors.accent }, filterText: { fontSize: 12, fontWeight: '600', color: colors.textSecondary }, filterTextActive: { color: colors.background, fontWeight: '700' }, content: { padding: 16, paddingBottom: 24, flexGrow: 1 }, loader: commonStyles.loader, notifCard: { backgroundColor: colors.surface, padding: 14, borderRadius: 10, marginBottom: 10 }, unreadCard: { borderLeftWidth: 3, borderLeftColor: colors.accent }, notifRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 }, unreadDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent, marginTop: 6 }, copy: { flex: 1 }, title: { color: colors.text, fontSize: 13, fontWeight: 'bold', marginBottom: 2 }, notifText: { color: colors.textSecondary, fontSize: 13, lineHeight: 18 }, cardBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }, timeText: { color: colors.textMuted, fontSize: 11 }, empty: { color: colors.textMuted, textAlign: 'center', padding: 28 } }), [colors]);

  const navigation = useAppNavigation();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const fetchPage = useCallback(async (offset: number, limit: number) => {
    // getSession reads the cached session; it does not add a network round-trip
    // per page the way auth.getUser() does.
    const { data: sessionData } = await supabase.auth.getSession();
    const userId = sessionData.session?.user.id;
    if (!userId) throw new Error('Sign in to view notifications.');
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
  const listError = isSupabaseConfigured ? error : 'Notifications are temporarily unavailable. Please try again later.';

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
      if (rpcError) { Alert.alert('Could not update notifications', friendlyError(rpcError)); return; }
      const now = new Date().toISOString();
      setNotifications((current) => current.map((item) => ({ ...item, read_at: item.read_at ?? now })));
      notifyUnreadCountsChanged();
    } catch (err) {
      Alert.alert('Could not update notifications', friendlyError(err));
    }
  };

  const openNotification = async (item: NotificationItem) => {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const sessionUserId = sessionData.session?.user.id;
      if (!item.read_at && sessionUserId) {
        const { error: updateError } = await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', item.id).eq('user_id', sessionUserId);
        if (updateError) Alert.alert('Could not mark as read', friendlyError(updateError));
        else {
          setNotifications((current) => current.map((n) => n.id === item.id ? { ...n, read_at: new Date().toISOString() } : n));
          notifyUnreadCountsChanged();
        }
      }
    } catch (err) {
      Alert.alert('Error updating notification', friendlyError(err));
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

  return <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
    <View style={[styles.header, screenColumn]}><TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={navigation.goBack}><Ionicons name="chevron-back" size={24} color={colors.accent} /></TouchableOpacity><Text style={styles.headerTitle}>Notifications{unreadCount > 0 ? ` (${unreadCount})` : ''}</Text><TouchableOpacity accessibilityRole="button" accessibilityLabel="Mark all notifications as read" onPress={() => void markAllRead()} disabled={!notifications.some((n) => !n.read_at)}><Text style={[styles.readAll, !notifications.some((n) => !n.read_at) && styles.disabled]}>Mark all read</Text></TouchableOpacity></View>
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
            {tab === 'all' ? `All (${notifications.length})` : `Unread (${unreadCount})`}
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
      ListEmptyComponent={loading ? <ListSkeleton rows={4} /> : <Text style={styles.empty}>{listError || (filter === 'unread' ? 'No unread notifications.' : 'You’re all caught up. New activity will appear here.')}</Text>}
      renderItem={({ item }) => (
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${item.title}. ${item.body}`} accessibilityState={{ selected: !item.read_at }} activeOpacity={0.8} style={[styles.notifCard, !item.read_at && styles.unreadCard]} onPress={() => void openNotification(item)}>
          <View style={styles.notifRow}>{!item.read_at && <View style={styles.unreadDot} />}<View style={styles.copy}><Text style={styles.title}>{item.title}</Text><Text style={styles.notifText}>{item.body}</Text></View></View>
          <View style={styles.cardBottom}><Text style={styles.timeText}>{new Date(item.created_at).toLocaleString()}</Text><Ionicons name="chevron-forward" size={14} color={colors.accent} /></View>
        </TouchableOpacity>
      )}
    />
  </SafeAreaView>;
}


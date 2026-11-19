import { friendlyError } from '@/lib/errors';
import { realtimeStatusLogger } from '@/lib/diagnostics';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useMemo } from 'react';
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

type NotificationItem = { id: number; kind: string; title: string; body: string; data: Record<string, string>; read_at: string | null; created_at: string };

export default function AppNotificationsScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({ container: commonStyles.screenContainer, header: commonStyles.header, headerTitle: commonStyles.headerTitle, readAll: { color: colors.accent, fontSize: 12, fontWeight: '600' }, disabled: { opacity: 0.4 }, content: { padding: 16, paddingBottom: 24, flexGrow: 1 }, loader: commonStyles.loader, notifCard: { backgroundColor: colors.surface, padding: 14, borderRadius: 10, marginBottom: 10 }, unreadCard: { borderLeftWidth: 3, borderLeftColor: colors.accent }, notifRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 }, unreadDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent, marginTop: 6 }, copy: { flex: 1 }, title: { color: colors.text, fontSize: 13, fontWeight: 'bold', marginBottom: 2 }, notifText: { color: colors.textSecondary, fontSize: 13, lineHeight: 18 }, cardBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }, timeText: { color: colors.textMuted, fontSize: 11 }, empty: { color: colors.textMuted, textAlign: 'center', padding: 28 } }), [colors]);

  const navigation = useAppNavigation();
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
        else setNotifications((current) => current.map((n) => n.id === item.id ? { ...n, read_at: new Date().toISOString() } : n));
      }
    } catch (err) {
      Alert.alert('Error updating notification', friendlyError(err));
    }
    const payload = item.data ?? {};
    if (payload.challenge_id) navigation.navigate('ChallengeDetail', { id: payload.challenge_id });
    else if (payload.match_id && item.kind.includes('result')) navigation.navigate('MatchResultSubmit', { matchId: payload.match_id });
    else if (payload.match_id && item.kind.includes('chat')) navigation.navigate('MatchChat', { matchId: payload.match_id });
    else if (payload.match_id) navigation.navigate('MatchDetails', { id: payload.match_id });
    else if (payload.team_id) navigation.navigate('TeamProfileDetail', { id: payload.team_id });
    else if (item.kind.includes('match')) navigation.navigate('MyMatches');
  };

  return <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
    <View style={[styles.header, screenColumn]}><TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={navigation.goBack}><Ionicons name="chevron-back" size={24} color={colors.accent} /></TouchableOpacity><Text style={styles.headerTitle}>Notifications</Text><TouchableOpacity accessibilityRole="button" accessibilityLabel="Mark all notifications as read" onPress={() => void markAllRead()} disabled={!notifications.some((n) => !n.read_at)}><Text style={[styles.readAll, !notifications.some((n) => !n.read_at) && styles.disabled]}>Mark all read</Text></TouchableOpacity></View>
    <FlatList
      data={notifications}
      keyExtractor={(item) => String(item.id)}
      contentContainerStyle={[styles.content, screenColumn]}
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={loading && notifications.length > 0} onRefresh={() => { void refresh(); }} />}
      {...listPerfProps}
      onEndReached={() => loadMore()}
      onEndReachedThreshold={listEndReachedThreshold}
      ListFooterComponent={loadingMore ? <ActivityIndicator size="small" color={colors.accent} style={{ paddingVertical: 16 }} /> : null}
      ListEmptyComponent={loading ? <ListSkeleton rows={4} /> : <Text style={styles.empty}>{listError || 'You’re all caught up. New activity will appear here.'}</Text>}
      renderItem={({ item }) => (
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={`${item.title}. ${item.body}`} accessibilityState={{ selected: !item.read_at }} activeOpacity={0.8} style={[styles.notifCard, !item.read_at && styles.unreadCard]} onPress={() => void openNotification(item)}>
          <View style={styles.notifRow}>{!item.read_at && <View style={styles.unreadDot} />}<View style={styles.copy}><Text style={styles.title}>{item.title}</Text><Text style={styles.notifText}>{item.body}</Text></View></View>
          <View style={styles.cardBottom}><Text style={styles.timeText}>{new Date(item.created_at).toLocaleString()}</Text><Ionicons name="chevron-forward" size={14} color={colors.accent} /></View>
        </TouchableOpacity>
      )}
    />
  </SafeAreaView>;
}


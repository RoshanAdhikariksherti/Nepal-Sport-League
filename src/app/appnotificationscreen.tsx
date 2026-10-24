import { friendlyError } from '@/lib/errors';
import { realtimeStatusLogger } from '@/lib/diagnostics';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useState, useMemo } from 'react';
import { useFocusEffect } from 'expo-router';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { screenColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';

type NotificationItem = { id: number; kind: string; title: string; body: string; data: Record<string, string>; read_at: string | null; created_at: string };

export default function AppNotificationsScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({ container: commonStyles.screenContainer, header: commonStyles.header, headerTitle: commonStyles.headerTitle, readAll: { color: colors.accent, fontSize: 12, fontWeight: '600' }, disabled: { opacity: 0.4 }, content: { padding: 16, paddingBottom: 24, flexGrow: 1 }, loader: commonStyles.loader, notifCard: { backgroundColor: colors.surface, padding: 14, borderRadius: 10, marginBottom: 10 }, unreadCard: { borderLeftWidth: 3, borderLeftColor: colors.accent }, notifRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 }, unreadDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent, marginTop: 6 }, copy: { flex: 1 }, title: { color: colors.text, fontSize: 13, fontWeight: 'bold', marginBottom: 2 }, notifText: { color: colors.textSecondary, fontSize: 13, lineHeight: 18 }, cardBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 10 }, timeText: { color: colors.textMuted, fontSize: 11 }, empty: { color: colors.textMuted, textAlign: 'center', padding: 28 } }), [colors]);

  const navigation = useAppNavigation();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useFocusEffect(useCallback(() => {
    let active = true;
    let userId = '';
    const load = async () => {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) throw authError ?? new Error('Sign in to view notifications.');
      userId = auth.user.id;
      const { data, error: queryError } = await supabase.from('notifications').select('id, kind, title, body, data, read_at, created_at').eq('user_id', userId).order('id', { ascending: false }).limit(100);
      if (queryError) throw queryError;
      if (active) setNotifications((data ?? []) as NotificationItem[]);
    };
    setLoading(true); setError('');
    if (!isSupabaseConfigured) { setNotifications([]); setError('Notifications are temporarily unavailable. Please try again later.'); setLoading(false); return () => { active = false; }; }
    void load().catch((cause: unknown) => { if (active) setError(friendlyError(cause)); }).finally(() => { if (active) setLoading(false); });
    let channel: ReturnType<typeof supabase.channel> | undefined;
    void supabase.auth.getUser().then(({ data }) => {
      if (!active || !data.user) return;
      channel = supabase.channel(`notifications:${data.user.id}`).on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${data.user.id}` }, () => { void load(); }).subscribe(realtimeStatusLogger('notifications'));
    });
    return () => { active = false; if (channel) void supabase.removeChannel(channel); };
  }, []));

  const markAllRead = async () => {
    const { error: rpcError } = await supabase.rpc('mark_all_notifications_read');
    if (rpcError) { Alert.alert('Could not update notifications', friendlyError(rpcError)); return; }
    const now = new Date().toISOString();
    setNotifications((current) => current.map((item) => ({ ...item, read_at: item.read_at ?? now })));
  };

  const openNotification = async (item: NotificationItem) => {
    if (!item.read_at) {
      const { error: updateError } = await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', item.id);
      if (updateError) Alert.alert('Could not mark as read', friendlyError(updateError));
      else setNotifications((current) => current.map((n) => n.id === item.id ? { ...n, read_at: new Date().toISOString() } : n));
    }
    const payload = item.data ?? {};
    if (payload.challenge_id) navigation.navigate('ChallengeDetail', { id: payload.challenge_id });
    else if (payload.match_id && item.kind.includes('result')) navigation.navigate('MatchResultSubmit', { matchId: payload.match_id });
    else if (payload.match_id) navigation.navigate('MatchChat', { matchId: payload.match_id });
    else if (payload.team_id) navigation.navigate('TeamProfileDetail', { id: payload.team_id });
    else if (item.kind.includes('match')) navigation.navigate('MyMatches');
  };

  return <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
    <View style={[styles.header, screenColumn]}><TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={navigation.goBack}><Ionicons name="chevron-back" size={24} color={colors.accent} /></TouchableOpacity><Text style={styles.headerTitle}>Notifications</Text><TouchableOpacity onPress={() => void markAllRead()} disabled={!notifications.some((n) => !n.read_at)}><Text style={[styles.readAll, !notifications.some((n) => !n.read_at) && styles.disabled]}>Mark all read</Text></TouchableOpacity></View>
    {loading ? <ActivityIndicator color={colors.accent} style={styles.loader} /> : <ScrollView contentContainerStyle={[styles.content, screenColumn]} showsVerticalScrollIndicator={false}>
      {error ? <Text style={styles.empty}>{error}</Text> : notifications.length === 0 ? <Text style={styles.empty}>You’re all caught up. New activity will appear here.</Text> : notifications.map((item) => <TouchableOpacity key={item.id} activeOpacity={0.8} style={[styles.notifCard, !item.read_at && styles.unreadCard]} onPress={() => void openNotification(item)}>
        <View style={styles.notifRow}>{!item.read_at && <View style={styles.unreadDot} />}<View style={styles.copy}><Text style={styles.title}>{item.title}</Text><Text style={styles.notifText}>{item.body}</Text></View></View>
        <View style={styles.cardBottom}><Text style={styles.timeText}>{new Date(item.created_at).toLocaleString()}</Text><Ionicons name="chevron-forward" size={14} color={colors.accent} /></View>
      </TouchableOpacity>)}
    </ScrollView>}
  </SafeAreaView>;
}


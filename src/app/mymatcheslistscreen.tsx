import { friendlyError } from '@/lib/errors';
import { realtimeStatusLogger } from '@/lib/diagnostics';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useState, useMemo } from 'react';
import { useFocusEffect } from 'expo-router';
import { ActivityIndicator, Alert, FlatList, RefreshControl, View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useToast } from '@/components/ui';
import { screenColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';
import { listEndReachedThreshold, listPerfProps } from '@/lib/list-perf';
import { usePaginatedList } from '@/hooks/use-paginated-list';

type MatchRow = {
  match_id: string; status: string; sport_id: number; starts_at: string; ground_name: string; format: string | null;
  my_team_id: string; my_team_name: string; opponent_team_id: string; opponent_name: string;
  my_score: number | null; opponent_score: number | null; result: string | null; result_status: string | null; cancel_reason: string | null;
};
type MatchTab = 'Upcoming' | 'Played' | 'Cancelled';
const tabs: MatchTab[] = ['Upcoming', 'Played', 'Cancelled'];
const statusToTab: Record<MatchTab, string> = { Upcoming: 'upcoming', Played: 'played', Cancelled: 'cancelled' };

export default function MyMatchesListScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({ container: commonStyles.screenContainer, header: commonStyles.header, headerTitle: commonStyles.headerTitle, content: { padding: 16, paddingBottom: 24, flexGrow: 1 }, tabContainer: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: 8, padding: 4, marginBottom: 16 }, tabButton: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 6 }, activeTabButton: { backgroundColor: colors.accent }, tabText: { color: colors.textMuted, fontSize: 12, fontWeight: '600' }, activeTabText: { color: colors.background }, matchCard: { backgroundColor: colors.surface, borderRadius: 10, padding: 14, marginBottom: 12 }, matchTitle: { color: colors.text, fontWeight: 'bold', fontSize: 15 }, matchMeta: { color: colors.textSecondary, fontSize: 12, marginTop: 4 }, matchGround: { color: colors.textMuted, fontSize: 11, marginTop: 2 }, score: { color: colors.accent, marginTop: 6, fontWeight: 'bold' }, cardBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.surfaceAlt }, actions: { flexDirection: 'row', gap: 8 }, statusConfirmed: { color: colors.accent, fontWeight: 'bold', fontSize: 12, textTransform: 'capitalize' }, statusWaiting: { color: colors.warningAccent, fontWeight: 'bold', fontSize: 12, textTransform: 'capitalize' }, statusCompleted: { color: colors.accentGreen, fontWeight: 'bold', fontSize: 12, textTransform: 'capitalize' }, viewBtn: { backgroundColor: colors.surfaceAlt, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 6 }, viewBtnText: { color: colors.text, fontSize: 11 }, emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 48, gap: 8 }, emptyTitle: { color: colors.text, fontSize: 16, fontWeight: 'bold' }, emptySub: { color: colors.textMuted, fontSize: 12, textAlign: 'center' }, loader: commonStyles.loader }), [colors]);

  const navigation = useAppNavigation();
  const toast = useToast();
  const [activeTab, setActiveTab] = useState<MatchTab>('Upcoming');

  const fetchMatches = useCallback(async (offset: number, limit: number) => {
    const { data, error: queryError } = await supabase.rpc('list_my_matches', {
      p_tab: statusToTab[activeTab],
      p_limit: limit,
      p_offset: offset,
    });
    if (queryError) throw queryError;
    return { rows: (data ?? []) as MatchRow[] };
  }, [activeTab]);

  // 20-row pages: a long-running league can give a single player hundreds of
  // played matches, and rendering them all in a ScrollView stalls navigation.
  const {
    items: rows,
    status,
    error,
    loadingMore,
    loadMore,
    refresh,
  } = usePaginatedList<MatchRow>({
    queryKey: activeTab,
    fetchPage: fetchMatches,
    getKey: (match) => match.match_id,
    pageSize: 20,
    enabled: isSupabaseConfigured,
  });
  const loading = status === 'loading';
  const listError = isSupabaseConfigured ? error : 'Your matches are temporarily unavailable. Please try again later.';

  // Coalesce bursts of realtime events into a single first-page refresh.
  useFocusEffect(useCallback(() => {
    if (!isSupabaseConfigured) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => { refresh(); }, 700);
    };
    const channel = supabase.channel('my-matches')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'matches' }, schedule)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'match_results' }, schedule)
      .subscribe(realtimeStatusLogger('my-matches'));
    return () => {
      if (timer) clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [refresh]));

  const cancelMatch = (matchId: string) => Alert.alert('Cancel match?', 'This will cancel the scheduled match for both teams.', [
    { text: 'Keep match', style: 'cancel' },
    { text: 'Cancel match', style: 'destructive', onPress: () => { void (async () => { try { const { error: rpcError } = await supabase.rpc('cancel_match', { p_match_id: matchId }); if (rpcError) throw rpcError; toast.success('Match cancelled successfully.'); refresh(); } catch (cause) { const err = friendlyError(cause); toast.error(err, 'Could not cancel match'); Alert.alert('Could not cancel match', err); } })(); } },
  ]);

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={[styles.header, screenColumn]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={navigation.goBack}>
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>My matches</Text>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Publish new match"
          onPress={() => navigation.navigate('CreateMatch')}
        >
          <Ionicons name="add-circle-outline" size={26} color={colors.accent} />
        </TouchableOpacity>
      </View>
      <FlatList
        data={rows}
        keyExtractor={(item) => item.match_id}
        contentContainerStyle={[styles.content, screenColumn]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={status === 'loading' && rows.length > 0} onRefresh={() => { void refresh(); }} />}
        {...listPerfProps}
        onEndReached={() => loadMore()}
        onEndReachedThreshold={listEndReachedThreshold}
        ListHeaderComponent={<View style={styles.tabContainer}>{tabs.map((tab) => <TouchableOpacity key={tab} style={[styles.tabButton, activeTab === tab && styles.activeTabButton]} onPress={() => setActiveTab(tab)}><Text style={[styles.tabText, activeTab === tab && styles.activeTabText]}>{tab}</Text></TouchableOpacity>)}</View>}
        ListFooterComponent={loadingMore ? <ActivityIndicator size="small" color={colors.accent} style={{ paddingVertical: 16 }} /> : null}
        ListEmptyComponent={
          loading ? (
            <ListSkeleton rows={4} />
          ) : listError ? (
            <View style={styles.emptyWrap}>
              <Text style={styles.emptyTitle}>Matches unavailable</Text>
              <Text style={styles.emptySub}>{listError}</Text>
            </View>
          ) : (
            <View style={styles.emptyWrap}>
              <Ionicons name="calendar-outline" size={40} color={colors.textPlaceholder} />
              <Text style={styles.emptyTitle}>No {activeTab.toLowerCase()} matches</Text>
              <Text style={styles.emptySub}>
                {activeTab === 'Upcoming' ? 'Create or join a challenge to schedule a match.' : 'Your match history will appear here.'}
              </Text>
              {activeTab === 'Upcoming' ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  style={{ marginTop: 8, backgroundColor: colors.accent, paddingHorizontal: 16, paddingVertical: 9, borderRadius: 8 }}
                  onPress={() => navigation.navigate('CreateMatch')}
                >
                  <Text style={{ color: colors.background, fontWeight: 'bold', fontSize: 13 }}>Publish a match</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          )
        }
        renderItem={({ item: match }) => {
          const date = new Date(match.starts_at);
          const score = match.my_score == null || match.opponent_score == null ? null : `${match.my_score} – ${match.opponent_score}`;
          return <View style={styles.matchCard}>
            <Text style={styles.matchTitle}>{match.my_team_name} vs {match.opponent_name}</Text>
            <Text style={styles.matchMeta}>{date.toLocaleString()} {match.format ? `· ${match.format}` : ''}</Text>
            <Text style={styles.matchGround}>{match.ground_name}</Text>
            {score ? <Text style={styles.score}>{score}{match.result ? ` · ${match.result}` : ''}</Text> : null}
            <View style={styles.cardBottom}><Text style={activeTab === 'Upcoming' ? styles.statusConfirmed : activeTab === 'Played' ? styles.statusCompleted : styles.statusWaiting}>{match.status.replace('_', ' ')}</Text>
              <View style={styles.actions}>{activeTab === 'Upcoming' ? <TouchableOpacity style={styles.viewBtn} onPress={() => cancelMatch(match.match_id)}><Text style={styles.viewBtnText}>Cancel</Text></TouchableOpacity> : null}
                <TouchableOpacity style={styles.viewBtn} onPress={() => navigation.navigate(activeTab === 'Played' ? 'MatchResultSubmit' : 'MatchChat', { matchId: match.match_id })}><Text style={styles.viewBtnText}>{activeTab === 'Played' ? 'View result' : 'Open chat'}</Text></TouchableOpacity>
              </View>
            </View>
          </View>;
        }}
      />
    </SafeAreaView>
  );
}


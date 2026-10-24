import { friendlyError } from '@/lib/errors';
import { realtimeStatusLogger } from '@/lib/diagnostics';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useState, useMemo } from 'react';
import { useFocusEffect } from 'expo-router';
import { ActivityIndicator, Alert, View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { screenColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';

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
  const [activeTab, setActiveTab] = useState<MatchTab>('Upcoming');
  const [rows, setRows] = useState<MatchRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true); setError('');
    if (!isSupabaseConfigured) { setRows([]); setError('Your matches are temporarily unavailable. Please try again later.'); setLoading(false); return () => { active = false; }; }
    const load = async () => {
      try {
        const { data, error: queryError } = await supabase.rpc('list_my_matches', { p_tab: statusToTab[activeTab], p_limit: 50, p_offset: 0 });
        if (!active) return;
        if (queryError) throw queryError;
        setRows((data ?? []) as MatchRow[]);
      } catch (cause) { if (active) { setRows([]); setError(friendlyError(cause)); } }
      finally { if (active) setLoading(false); }
    };
    void load();
    const channel = supabase.channel('my-matches')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'matches' }, () => { void load(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'match_results' }, () => { void load(); })
      .subscribe(realtimeStatusLogger('my-matches'));
    return () => { active = false; void supabase.removeChannel(channel); };
  }, [activeTab]));

  const cancelMatch = (matchId: string) => Alert.alert('Cancel match?', 'This will cancel the scheduled match for both teams.', [
    { text: 'Keep match', style: 'cancel' },
    { text: 'Cancel match', style: 'destructive', onPress: () => { void (async () => { try { const { error: rpcError } = await supabase.rpc('cancel_match', { p_match_id: matchId }); if (rpcError) throw rpcError; setRows((current) => current.filter((row) => row.match_id !== matchId)); } catch (cause) { Alert.alert('Could not cancel match', friendlyError(cause)); } })(); } },
  ]);

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={[styles.header, screenColumn]}><TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={navigation.goBack}><Ionicons name="chevron-back" size={24} color={colors.accent} /></TouchableOpacity><Text style={styles.headerTitle}>My matches</Text><View style={{ width: 24 }} /></View>
      <ScrollView contentContainerStyle={[styles.content, screenColumn]} showsVerticalScrollIndicator={false}>
        <View style={styles.tabContainer}>{tabs.map((tab) => <TouchableOpacity key={tab} style={[styles.tabButton, activeTab === tab && styles.activeTabButton]} onPress={() => setActiveTab(tab)}><Text style={[styles.tabText, activeTab === tab && styles.activeTabText]}>{tab}</Text></TouchableOpacity>)}</View>
        {loading ? <ActivityIndicator color={colors.accent} style={styles.loader} /> : error ? <View style={styles.emptyWrap}><Text style={styles.emptyTitle}>Matches unavailable</Text><Text style={styles.emptySub}>{error}</Text></View> : rows.length ? rows.map((match) => {
          const date = new Date(match.starts_at);
          const score = match.my_score == null || match.opponent_score == null ? null : `${match.my_score} – ${match.opponent_score}`;
          return <View key={match.match_id} style={styles.matchCard}>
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
        }) : <View style={styles.emptyWrap}><Ionicons name="calendar-outline" size={40} color={colors.textPlaceholder} /><Text style={styles.emptyTitle}>No {activeTab.toLowerCase()} matches</Text><Text style={styles.emptySub}>{activeTab === 'Upcoming' ? 'Create or join a challenge to schedule a match.' : 'Your match history will appear here.'}</Text></View>}
      </ScrollView>
    </SafeAreaView>
  );
}


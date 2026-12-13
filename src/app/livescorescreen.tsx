import { friendlyError } from '@/lib/errors';
import { realtimeStatusLogger } from '@/lib/diagnostics';
import { debounce } from '@/lib/debounce';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useState, useMemo } from 'react';
import { useFocusEffect } from 'expo-router';
import {
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { screenColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useSports, sportName } from '@/lib/sports';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';
import { listPerfProps } from '@/lib/list-perf';
import { useLiveUserLocation } from '@/lib/ground-location';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';

type LiveMatch = {
  match_id: string;
  team_a_name: string;
  team_b_name: string;
  a_primary: number;
  a_secondary: number | null;
  b_primary: number;
  b_secondary: number | null;
  status_text: string | null;
  ground_name: string;
  sport_id: number;
};

export default function LiveScoreScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
    container: commonStyles.screenContainer,
    header: commonStyles.header,
    headerCenter: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.danger },
    headerTitle: commonStyles.headerTitle,
    searchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 12,
      height: 40,
      marginBottom: 10,
      gap: 8,
    },
    searchInput: { flex: 1, color: colors.text, fontSize: 13 },
    filterRow: { gap: 6, paddingBottom: 12 },
    sportChip: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 14, borderWidth: 1 },
    list: commonStyles.content,
    emptyCard: { flex: 1, alignItems: 'center', paddingTop: 60 },
    emptyIcon: { marginBottom: 16 },
    emptyTitle: { color: colors.text, fontSize: 18, fontWeight: 'bold', marginBottom: 8 },
    empty: { color: colors.textMuted, textAlign: 'center', fontSize: 14, lineHeight: 20, maxWidth: 260 },
    card: { backgroundColor: colors.surface, borderRadius: 12, padding: 16, marginBottom: 12, borderLeftWidth: 3, borderLeftColor: colors.danger },
    cardTop: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 },
    liveBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(239,68,68,0.15)', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6 },
    livePulse: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.danger },
    liveBadgeText: { color: colors.danger, fontSize: 10, fontWeight: 'bold' },
    sport: { color: colors.accent, fontSize: 11, fontWeight: '600' },
    venue: { color: colors.textMuted, fontSize: 11, flex: 1, textAlign: 'right' },
    scoreRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    teamCol: { flex: 1 },
    teamRight: { alignItems: 'flex-end' },
    teamName: { color: colors.textSecondary, fontSize: 13, fontWeight: '600', marginBottom: 4 },
    textRight: { textAlign: 'right' },
    score: { color: colors.text, fontSize: 28, fontWeight: '900' },
    vs: { color: colors.textPlaceholder, fontSize: 13, fontWeight: 'bold', paddingHorizontal: 4 },
    statusText: { color: colors.textMuted, fontSize: 11, fontStyle: 'italic', marginTop: 10, textAlign: 'center' },
  }), [colors]);

  const navigation = useAppNavigation();
  const { sports } = useSports();
  const { location: userLocation } = useLiveUserLocation(true);
  const [matches, setMatches] = useState<LiveMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [selectedSport, setSelectedSport] = useState<number | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);

    if (!isSupabaseConfigured) {
      setMatches([]); setError('Live scores are temporarily unavailable.');
      setLoading(false); setRefreshing(false);
      return;
    }
    try {
      const { data, error: rpcError } = await supabase.rpc('list_live_matches', { p_limit: 30 });
      if (rpcError) throw rpcError;
      setMatches((data ?? []) as LiveMatch[]);
      setError('');
    } catch (cause) {
      setError(friendlyError(cause));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const onRefresh = useCallback(() => {
    void load(true);
  }, [load]);

  useFocusEffect(useCallback(() => {
    setLoading(true);
    void load();
    if (!isSupabaseConfigured) return () => {};
    const scheduled = debounce(() => { void load(); }, 600);
    const channel = supabase.channel('live-score-screen')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'match_live' }, () => { scheduled.run(); })
      .subscribe(realtimeStatusLogger('live-score-screen'));
    return () => { scheduled.cancel(); void supabase.removeChannel(channel); };
  }, [load]));

  const filteredMatches = useMemo(() => {
    return matches.filter((m) => {
      if (selectedSport !== 'all' && m.sport_id !== selectedSport) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        if (
          !m.team_a_name.toLowerCase().includes(q) &&
          !m.team_b_name.toLowerCase().includes(q) &&
          !m.ground_name.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [matches, selectedSport, searchQuery]);

  const formatScore = (primary: number, secondary: number | null) =>
    secondary == null ? String(primary) : `${primary}/${secondary}`;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={[styles.header, screenColumn]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={navigation.goBack}>
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <View style={styles.headerCenter}>
          <View style={styles.liveDot} />
          <Text style={styles.headerTitle}>Live scores</Text>
        </View>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Refresh live scores" onPress={() => void load(true)}>
          <Ionicons name="refresh-outline" size={20} color={colors.accent} />
        </TouchableOpacity>
      </View>

      {loading ? <ListSkeleton rows={3} /> : (
        <FlatList
          data={filteredMatches}
          keyExtractor={(item) => item.match_id}
          contentContainerStyle={[styles.list, screenColumn]}
          showsVerticalScrollIndicator={false}
          {...listPerfProps}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
          ListHeaderComponent={
            <View>
              <View style={styles.searchRow}>
                <Ionicons name="search-outline" size={16} color={colors.textMuted} />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Search live match or venue..."
                  placeholderTextColor={colors.textPlaceholder}
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                />
                {searchQuery ? (
                  <TouchableOpacity onPress={() => setSearchQuery('')}>
                    <Ionicons name="close-circle" size={16} color={colors.textMuted} />
                  </TouchableOpacity>
                ) : null}
              </View>
              {sports.length > 0 ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
                  <TouchableOpacity
                    style={[
                      styles.sportChip,
                      {
                        backgroundColor: selectedSport === 'all' ? colors.accent : colors.surface,
                        borderColor: selectedSport === 'all' ? colors.accent : colors.border,
                      },
                    ]}
                    onPress={() => setSelectedSport('all')}
                  >
                    <Text style={{ color: selectedSport === 'all' ? colors.onPrimary : colors.textSecondary, fontSize: 12, fontWeight: '600' }}>
                      All Sports
                    </Text>
                  </TouchableOpacity>
                  {sports.map((sp) => {
                    const active = selectedSport === sp.id;
                    return (
                      <TouchableOpacity
                        key={sp.id}
                        style={[
                          styles.sportChip,
                          {
                            backgroundColor: active ? colors.accent : colors.surface,
                            borderColor: active ? colors.accent : colors.border,
                          },
                        ]}
                        onPress={() => setSelectedSport(sp.id)}
                      >
                        <Text style={{ color: active ? colors.onPrimary : colors.textSecondary, fontSize: 12, fontWeight: '600' }}>
                          {sp.name}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              ) : null}
            </View>
          }
          ListEmptyComponent={
            <View style={styles.emptyCard}>
              <Ionicons name="tv-outline" size={48} color={colors.textMuted} style={styles.emptyIcon} />
              <Text style={styles.emptyTitle}>No live matches</Text>
              <Text style={styles.empty}>
                {error || (searchQuery ? 'No live matches match your filter.' : 'When matches go live, scores will appear here in real time.')}
              </Text>
            </View>
          }
          renderItem={({ item }) => (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={`View ${item.team_a_name} versus ${item.team_b_name}`}
              style={styles.card}
              onPress={() => navigation.navigate('MatchDetails', { id: item.match_id })}
            >
              <View style={styles.cardTop}>
                <View style={styles.liveBadge}>
                  <View style={styles.livePulse} />
                  <Text style={styles.liveBadgeText}>LIVE</Text>
                </View>
                <Text style={styles.sport}>{sportName(sports, item.sport_id)}</Text>
                <Text style={styles.venue} numberOfLines={1}>{item.ground_name}</Text>
              </View>
              <View style={styles.scoreRow}>
                <View style={styles.teamCol}>
                  <Text style={styles.teamName} numberOfLines={2}>{item.team_a_name}</Text>
                  <Text style={styles.score}>{formatScore(item.a_primary, item.a_secondary)}</Text>
                </View>
                <Text style={styles.vs}>VS</Text>
                <View style={[styles.teamCol, styles.teamRight]}>
                  <Text style={[styles.teamName, styles.textRight]} numberOfLines={2}>{item.team_b_name}</Text>
                  <Text style={[styles.score, styles.textRight]}>{formatScore(item.b_primary, item.b_secondary)}</Text>
                </View>
              </View>
              {item.status_text ? <Text style={styles.statusText}>{item.status_text}</Text> : null}

              <GroundLocationActions groundName={item.ground_name} userLocation={userLocation} compact hideTitle />
            </TouchableOpacity>
          )}
        />
      )}
    </SafeAreaView>
  );
}

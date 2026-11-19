import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useState, useMemo } from 'react';
import { useFocusEffect } from 'expo-router';
import { FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { screenColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useSports, sportName } from '@/lib/sports';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';
import { listPerfProps } from '@/lib/list-perf';

type LeaderboardPlayer = {
  user_id: string;
  display_name: string;
  rating_avg: number | null;
  matches_played: number;
  wins: number;
  reliability_pct: number | null;
  area_label: string | null;
  sport_names: string[];
};

export default function LeaderboardScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
  container: commonStyles.screenContainer,
  header: commonStyles.header,
  headerTitle: commonStyles.headerTitle,
  tabRow: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: 8, padding: 4, marginHorizontal: 16, marginBottom: 12 },
  tab: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 6 },
  activeTab: { backgroundColor: colors.accent },
  tabText: { color: colors.textMuted, fontWeight: '600', fontSize: 13 },
  activeTabText: { color: colors.background },
  loader: commonStyles.loader,
  list: { padding: 16, paddingBottom: 32 },
  empty: { color: colors.textMuted, textAlign: 'center', padding: 28 },
  card: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: 10, padding: 12, marginBottom: 8, gap: 10 },
  rank: { color: colors.textMuted, fontSize: 14, fontWeight: 'bold', width: 32, textAlign: 'center' },
  topRank: { color: colors.accent },
  avatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' },
  avatarText: { color: colors.accent, fontWeight: 'bold', fontSize: 12 },
  info: { flex: 1 },
  name: { color: colors.text, fontWeight: 'bold', fontSize: 14 },
  sub: { color: colors.textMuted, fontSize: 11, marginTop: 2 },
  ratingCol: { alignItems: 'center' },
  ratingNum: { color: colors.accent, fontSize: 16, fontWeight: 'bold' },
  ratingLabel: { color: colors.textMuted, fontSize: 10 },
}), [colors]);

  const navigation = useAppNavigation();
  const { sports } = useSports();
  const [players, setPlayers] = useState<LeaderboardPlayer[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<'players' | 'teams'>('players');
  const [teams, setTeams] = useState<{ team_id: string; team_name: string; rating_avg: number | null; won: number; played: number; points: number; sport_id: number }[]>([]);

  const fetchLeaderboard = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError('');

    if (!isSupabaseConfigured) {
      setPlayers([]); setTeams([]); setError('Leaderboard is temporarily unavailable.');
      setLoading(false); setRefreshing(false);
      return;
    }

    try {
      const [playerResult, teamResult] = await Promise.all([
        supabase.rpc('player_leaderboard', { p_limit: 50, p_offset: 0 }),
        supabase.rpc('team_leaderboard', { p_sport: null, p_limit: 50, p_offset: 0 }),
      ]);
      if (playerResult.error) {
        setError(friendlyError(playerResult.error));
      } else if (teamResult.error) {
        setError(friendlyError(teamResult.error));
      } else {
        setPlayers((playerResult.data ?? []) as LeaderboardPlayer[]);
        setTeams((teamResult.data ?? []) as { team_id: string; team_name: string; rating_avg: number | null; won: number; played: number; points: number; sport_id: number }[]);
      }
    } catch (cause: unknown) {
      setError(friendlyError(cause));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    void fetchLeaderboard();
  }, [fetchLeaderboard]));

  const onRefresh = useCallback(() => {
    void fetchLeaderboard(true);
  }, [fetchLeaderboard]);

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={[styles.header, screenColumn]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={navigation.goBack}>
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Leaderboard</Text>
        <View style={{ width: 24 }} />
      </View>

      <View style={[styles.tabRow, screenColumn]}>
        {(['players', 'teams'] as const).map((tab) => (
          <TouchableOpacity key={tab} style={[styles.tab, activeTab === tab && styles.activeTab]} onPress={() => setActiveTab(tab)}>
            <Text style={[styles.tabText, activeTab === tab && styles.activeTabText]}>{tab === 'players' ? 'Players' : 'Teams'}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {loading ? <ListSkeleton rows={5} /> : error ? (
        <Text style={styles.empty}>{error}</Text>
      ) : activeTab === 'players' ? (
        <FlatList
          data={players}
          keyExtractor={(item) => item.user_id}
          contentContainerStyle={[styles.list, screenColumn]}
          showsVerticalScrollIndicator={false}
          {...listPerfProps}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          ListEmptyComponent={<Text style={styles.empty}>No ranked players yet.</Text>}
          renderItem={({ item, index }) => (
            <TouchableOpacity
              style={styles.card}
              accessibilityRole="button"
              accessibilityLabel={`Rank ${index + 1}: ${item.display_name}, rating ${item.rating_avg == null ? 'not rated' : item.rating_avg}`}
              onPress={() => navigation.navigate('SinglePlayerProfile', { id: item.user_id })}
            >
              <Text style={[styles.rank, index < 3 && styles.topRank]}>#{index + 1}</Text>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{item.display_name.split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('')}</Text>
              </View>
              <View style={styles.info}>
                <Text style={styles.name} numberOfLines={1}>{item.display_name}</Text>
                <Text style={styles.sub}>{item.area_label ?? ''}{item.area_label && item.matches_played ? ' · ' : ''}{item.matches_played} matches</Text>
              </View>
              <View style={styles.ratingCol}>
                <Text style={styles.ratingNum}>{item.rating_avg == null ? '—' : Number(item.rating_avg).toFixed(1)}</Text>
                <Text style={styles.ratingLabel}>rating</Text>
              </View>
            </TouchableOpacity>
          )}
        />
      ) : (
        <FlatList
          data={teams}
          keyExtractor={(item) => item.team_id}
          contentContainerStyle={[styles.list, screenColumn]}
          showsVerticalScrollIndicator={false}
          {...listPerfProps}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          ListEmptyComponent={<Text style={styles.empty}>No ranked teams yet.</Text>}
          renderItem={({ item, index }) => (
            <TouchableOpacity
              style={styles.card}
              accessibilityRole="button"
              accessibilityLabel={`Rank ${index + 1}: ${item.team_name}, rating ${item.rating_avg == null ? 'not rated' : item.rating_avg}`}
              onPress={() => navigation.navigate('TeamProfileDetail', { id: item.team_id })}
            >
              <Text style={[styles.rank, index < 3 && styles.topRank]}>#{index + 1}</Text>
              <View style={styles.avatar}>
                <Text style={styles.avatarText}>{item.team_name.split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('')}</Text>
              </View>
              <View style={styles.info}>
                <Text style={styles.name} numberOfLines={1}>{item.team_name}</Text>
                <Text style={styles.sub}>{sportName(sports, item.sport_id)} · {item.won} won · {item.points} pts</Text>
              </View>
              <View style={styles.ratingCol}>
                <Text style={styles.ratingNum}>{item.rating_avg == null ? '—' : Number(item.rating_avg).toFixed(1)}</Text>
                <Text style={styles.ratingLabel}>rating</Text>
              </View>
            </TouchableOpacity>
          )}
        />
      )}
    </SafeAreaView>
  );
}


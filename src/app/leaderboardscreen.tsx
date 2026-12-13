import { friendlyError } from '@/lib/errors';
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
import { getImageUrl } from '@/lib/storage';
import { Avatar, Chip, ErrorState } from '@/components/ui';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';
import { listPerfProps } from '@/lib/list-perf';

type LeaderboardPlayer = {
  rank?: number;
  user_id: string;
  display_name: string;
  avatar_path?: string | null;
  avatar_url?: string | null;
  rating_avg: number | null;
  matches_played: number;
  r_count?: number | null;
};

type LeaderboardTeam = {
  rank?: number;
  team_id: string;
  team_name: string;
  logo_path?: string | null;
  logo_url?: string | null;
  rating_avg: number | null;
  won: number;
  played: number;
  points: number;
  sport_id: number;
};

export default function LeaderboardScreen() {
  const colors = useThemeColors();
  const styles = useMemo(
    () =>
      StyleSheet.create({
        container: commonStyles.screenContainer,
        header: commonStyles.header,
        headerTitle: commonStyles.headerTitle,
        searchWrap: {
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: colors.surface,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: colors.border,
          paddingHorizontal: 12,
          height: 40,
          marginHorizontal: 16,
          marginBottom: 10,
          gap: 8,
        },
        searchInput: { flex: 1, color: colors.text, fontSize: 13 },
        tabRow: {
          flexDirection: 'row',
          backgroundColor: colors.surface,
          borderRadius: 8,
          padding: 4,
          marginHorizontal: 16,
          marginBottom: 10,
        },
        tab: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 6 },
        activeTab: { backgroundColor: colors.accent },
        tabText: { color: colors.textMuted, fontWeight: '600', fontSize: 13 },
        activeTabText: { color: colors.onPrimary },
        sportFilterRow: { paddingHorizontal: 16, paddingBottom: 10, gap: 7, flexDirection: 'row' },
        list: { padding: 16, paddingBottom: 32 },
        empty: { color: colors.textMuted, textAlign: 'center', padding: 28 },
        card: {
          flexDirection: 'row',
          alignItems: 'center',
          backgroundColor: colors.surface,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: colors.border,
          padding: 12,
          marginBottom: 8,
          gap: 10,
        },
        rank: { color: colors.textMuted, fontSize: 14, fontWeight: 'bold', width: 32, textAlign: 'center' },
        topRank: { color: colors.accent },
        info: { flex: 1 },
        name: { color: colors.text, fontWeight: 'bold', fontSize: 14 },
        sub: { color: colors.textMuted, fontSize: 11, marginTop: 2 },
        ratingCol: { alignItems: 'center' },
        ratingNum: { color: colors.accent, fontSize: 16, fontWeight: 'bold' },
        ratingLabel: { color: colors.textMuted, fontSize: 10 },
      }),
    [colors],
  );

  const navigation = useAppNavigation();
  const { sports } = useSports();
  const [players, setPlayers] = useState<LeaderboardPlayer[]>([]);
  const [teams, setTeams] = useState<LeaderboardTeam[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<'players' | 'teams'>('players');
  const [selectedSportId, setSelectedSportId] = useState<number | null>(null);
  const [search, setSearch] = useState('');

  const fetchLeaderboard = useCallback(
    async (isRefresh = false, sportFilter = selectedSportId) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError('');

      if (!isSupabaseConfigured) {
        setPlayers([]);
        setTeams([]);
        setError('Leaderboard is temporarily unavailable.');
        setLoading(false);
        setRefreshing(false);
        return;
      }

      try {
        const [playerResult, teamResult] = await Promise.all([
          supabase.rpc('player_leaderboard', { p_limit: 50, p_offset: 0 }),
          supabase.rpc('team_leaderboard', { p_sport: sportFilter, p_limit: 50, p_offset: 0 }),
        ]);
        if (playerResult.error) throw playerResult.error;
        if (teamResult.error) throw teamResult.error;

        const rawPlayers = (playerResult.data ?? []) as LeaderboardPlayer[];
        const rawTeams = (teamResult.data ?? []) as LeaderboardTeam[];

        const [resolvedPlayers, resolvedTeams] = await Promise.all([
          Promise.all(
            rawPlayers.map(async (p) => ({
              ...p,
              avatar_url: p.avatar_path ? await getImageUrl('avatars', p.avatar_path).catch(() => null) : null,
            })),
          ),
          Promise.all(
            rawTeams.map(async (t) => ({
              ...t,
              logo_url: t.logo_path ? await getImageUrl('team-logos', t.logo_path).catch(() => null) : null,
            })),
          ),
        ]);

        setPlayers(resolvedPlayers);
        setTeams(resolvedTeams);
      } catch (cause: unknown) {
        setError(friendlyError(cause));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [selectedSportId],
  );

  useFocusEffect(
    useCallback(() => {
      void fetchLeaderboard(false, selectedSportId);
    }, [fetchLeaderboard, selectedSportId]),
  );

  const onRefresh = useCallback(() => {
    void fetchLeaderboard(true, selectedSportId);
  }, [fetchLeaderboard, selectedSportId]);

  const filteredPlayers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return players;
    return players.filter((p) => p.display_name.toLowerCase().includes(q));
  }, [players, search]);

  const filteredTeams = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return teams;
    return teams.filter(
      (t) =>
        t.team_name.toLowerCase().includes(q) ||
        sportName(sports, t.sport_id).toLowerCase().includes(q),
    );
  }, [teams, search, sports]);

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={[styles.header, screenColumn]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={navigation.goBack}>
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Leaderboard</Text>
        <View style={{ width: 24 }} />
      </View>

      <View style={[styles.searchWrap, screenColumn]}>
        <Ionicons name="search-outline" size={16} color={colors.textMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder={activeTab === 'players' ? 'Search players...' : 'Search teams or sport...'}
          placeholderTextColor={colors.textPlaceholder}
          value={search}
          onChangeText={setSearch}
        />
        {search ? (
          <TouchableOpacity onPress={() => setSearch('')}>
            <Ionicons name="close-circle" size={16} color={colors.textMuted} />
          </TouchableOpacity>
        ) : null}
      </View>

      <View style={[styles.tabRow, screenColumn]}>
        {(['players', 'teams'] as const).map((tab) => (
          <TouchableOpacity
            key={tab}
            style={[styles.tab, activeTab === tab && styles.activeTab]}
            onPress={() => setActiveTab(tab)}
          >
            <Text style={[styles.tabText, activeTab === tab && styles.activeTabText]}>
              {tab === 'players' ? 'Players' : 'Teams'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {activeTab === 'teams' && sports.length > 0 ? (
        <View style={screenColumn}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sportFilterRow}>
            <Chip
              label="All sports"
              selected={selectedSportId === null}
              onPress={() => setSelectedSportId(null)}
            />
            {sports.map((s) => (
              <Chip
                key={s.id}
                label={s.name}
                selected={selectedSportId === s.id}
                onPress={() => setSelectedSportId(s.id)}
              />
            ))}
          </ScrollView>
        </View>
      ) : null}

      {loading ? (
        <ListSkeleton rows={5} />
      ) : error ? (
        <View style={{ padding: 16 }}>
          <ErrorState
            title="Could not load leaderboard"
            message={error}
            onRetry={() => void fetchLeaderboard(false, selectedSportId)}
          />
        </View>
      ) : activeTab === 'players' ? (
        <FlatList
          data={filteredPlayers}
          keyExtractor={(item) => item.user_id}
          contentContainerStyle={[styles.list, screenColumn]}
          showsVerticalScrollIndicator={false}
          {...listPerfProps}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          ListEmptyComponent={
            <Text style={styles.empty}>
              {search ? 'No matching players found.' : 'No ranked players yet.'}
            </Text>
          }
          renderItem={({ item, index }) => {
            const rankNum = item.rank ?? index + 1;
            const reviewsCount = item.r_count ?? 0;
            return (
              <TouchableOpacity
                style={styles.card}
                accessibilityRole="button"
                accessibilityLabel={`Rank ${rankNum}: ${item.display_name}, rating ${item.rating_avg == null ? 'not rated' : item.rating_avg}`}
                onPress={() => navigation.navigate('SinglePlayerProfile', { id: item.user_id })}
              >
                <Text style={[styles.rank, rankNum <= 3 && styles.topRank]}>#{rankNum}</Text>
                <Avatar name={item.display_name} imageUrl={item.avatar_url} size="sm" />
                <View style={styles.info}>
                  <Text style={styles.name} numberOfLines={1}>
                    {item.display_name}
                  </Text>
                  <Text style={styles.sub}>
                    {item.matches_played} {item.matches_played === 1 ? 'match' : 'matches'} · {reviewsCount}{' '}
                    {reviewsCount === 1 ? 'review' : 'reviews'}
                  </Text>
                </View>
                <View style={styles.ratingCol}>
                  <Text style={styles.ratingNum}>
                    {item.rating_avg == null ? '—' : Number(item.rating_avg).toFixed(1)}
                  </Text>
                  <Text style={styles.ratingLabel}>rating</Text>
                </View>
              </TouchableOpacity>
            );
          }}
        />
      ) : (
        <FlatList
          data={filteredTeams}
          keyExtractor={(item) => item.team_id}
          contentContainerStyle={[styles.list, screenColumn]}
          showsVerticalScrollIndicator={false}
          {...listPerfProps}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          ListEmptyComponent={
            <Text style={styles.empty}>
              {search || selectedSportId !== null ? 'No matching teams found.' : 'No ranked teams yet.'}
            </Text>
          }
          renderItem={({ item, index }) => {
            const rankNum = item.rank ?? index + 1;
            return (
              <TouchableOpacity
                style={styles.card}
                accessibilityRole="button"
                accessibilityLabel={`Rank ${rankNum}: ${item.team_name}, rating ${item.rating_avg == null ? 'not rated' : item.rating_avg}`}
                onPress={() => navigation.navigate('TeamProfileDetail', { id: item.team_id })}
              >
                <Text style={[styles.rank, rankNum <= 3 && styles.topRank]}>#{rankNum}</Text>
                <Avatar name={item.team_name} imageUrl={item.logo_url} size="sm" />
                <View style={styles.info}>
                  <Text style={styles.name} numberOfLines={1}>
                    {item.team_name}
                  </Text>
                  <Text style={styles.sub}>
                    {sportName(sports, item.sport_id)} · {item.played} played · {item.won} won · {item.points} pts
                  </Text>
                </View>
                <View style={styles.ratingCol}>
                  <Text style={styles.ratingNum}>
                    {item.rating_avg == null ? '—' : Number(item.rating_avg).toFixed(1)}
                  </Text>
                  <Text style={styles.ratingLabel}>rating</Text>
                </View>
              </TouchableOpacity>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

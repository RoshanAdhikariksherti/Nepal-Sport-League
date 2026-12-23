import { friendlyError } from '@/lib/errors';
import { useCallback, useState, useMemo } from 'react';
import { useFocusEffect } from 'expo-router';
import {
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useLanguage } from '@/lib/i18n';
import { screenColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useSports, sportName } from '@/lib/sports';
import { getImageUrl } from '@/lib/storage';
import { Avatar, Button, EmptyState, ErrorState, Input, Screen, ScreenHeader, Segmented, Select } from '@/components/ui';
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

type FavoriteRankingRow = {
  rank: number;
  target_id: string;
  display_name: string;
  image_path: string | null;
  image_url?: string | null;
  avg_score: number;
  vote_count: number;
};

export default function LeaderboardScreen() {
  const colors = useThemeColors();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;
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
        sportSelect: { width: 160, marginBottom: 10 },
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
  const [favPlayers, setFavPlayers] = useState<FavoriteRankingRow[]>([]);
  const [favTeams, setFavTeams] = useState<FavoriteRankingRow[]>([]);
  const [rankMode, setRankMode] = useState<'match' | 'fan'>('match');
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
        setError(tx('Leaderboard is temporarily unavailable.', 'लिडरबोर्ड अस्थायी रूपमा अनुपलब्ध छ।'));
        setLoading(false);
        setRefreshing(false);
        return;
      }

      try {
        const [playerResult, teamResult, favPlayerResult, favTeamResult] = await Promise.all([
          supabase.rpc('player_leaderboard', { p_limit: 50, p_offset: 0, p_sport: sportFilter }),
          supabase.rpc('team_leaderboard', { p_sport: sportFilter, p_limit: 50, p_offset: 0 }),
          supabase.rpc('list_favorite_rankings', { p_target_type: 'player', p_limit: 50, p_offset: 0 }),
          supabase.rpc('list_favorite_rankings', { p_target_type: 'team', p_limit: 50, p_offset: 0 }),
        ]);
        if (playerResult.error) throw playerResult.error;
        if (teamResult.error) throw teamResult.error;

        const rawPlayers = (playerResult.data ?? []) as LeaderboardPlayer[];
        const rawTeams = (teamResult.data ?? []) as LeaderboardTeam[];
        const rawFavPlayers = (favPlayerResult.error ? [] : (favPlayerResult.data ?? [])) as FavoriteRankingRow[];
        const rawFavTeams = (favTeamResult.error ? [] : (favTeamResult.data ?? [])) as FavoriteRankingRow[];

        const [resolvedPlayers, resolvedTeams, resolvedFavPlayers, resolvedFavTeams] = await Promise.all([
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
          Promise.all(
            rawFavPlayers.map(async (p) => ({
              ...p,
              image_url: p.image_path ? await getImageUrl('avatars', p.image_path).catch(() => null) : null,
            })),
          ),
          Promise.all(
            rawFavTeams.map(async (t) => ({
              ...t,
              image_url: t.image_path ? await getImageUrl('team-logos', t.image_path).catch(() => null) : null,
            })),
          ),
        ]);

        setPlayers(resolvedPlayers);
        setTeams(resolvedTeams);
        setFavPlayers(resolvedFavPlayers);
        setFavTeams(resolvedFavTeams);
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

  const filteredFavPlayers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return favPlayers;
    return favPlayers.filter((p) => p.display_name.toLowerCase().includes(q));
  }, [favPlayers, search]);

  const filteredFavTeams = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return favTeams;
    return favTeams.filter((t) => t.display_name.toLowerCase().includes(q));
  }, [favTeams, search]);

  return (
    <Screen
      scroll={false}
      header={
        <ScreenHeader
          title={tx('Leaderboard', 'लिडरबोर्ड')}
          left={
            <Button
              iconOnly
              variant="ghost"
              icon="chevron-back"
              accessibilityLabel={tx('Go back', 'पछाडि')}
              onPress={navigation.goBack}
            />
          }
        />
      }
    >
      <View style={{ paddingHorizontal: 16 }}>
        <Input
          placeholder={activeTab === 'players' ? tx('Search players...', 'खेलाडी खोज्नुहोस्...') : tx('Search teams or sport...', 'टोली वा खेल खोज्नुहोस्...')}
          value={search}
          onChangeText={setSearch}
          leftIcon="search-outline"
          rightIcon={search ? 'close-circle' : undefined}
          onRightIconPress={() => setSearch('')}
          rightIconAccessibilityLabel="Clear search"
        />
        <View style={{ marginTop: 4 }}>
          <Segmented
            options={[{ label: tx('Players', 'खेलाडीहरू'), value: 'players' }, { label: tx('Teams', 'टोलीहरू'), value: 'teams' }]}
            value={activeTab}
            onChange={(v) => setActiveTab(v as 'players' | 'teams')}
          />
        </View>
        <View style={{ marginTop: 8 }}>
          <Segmented
            options={[
              { label: tx('Match Ratings', 'खेल मूल्याङ्कन'), value: 'match' },
              { label: tx('Fan Votes', 'प्रशंसक मत'), value: 'fan' },
            ]}
            value={rankMode}
            onChange={(v) => setRankMode(v as 'match' | 'fan')}
          />
        </View>
      </View>

      {sports.length > 0 && rankMode === 'match' ? (
        <View style={[screenColumn, { paddingHorizontal: 16 }]}>
          <Select
            label={tx('Sport', 'खेल')}
            placeholder={tx('All sports', 'सबै खेल')}
            searchable
            style={styles.sportSelect}
            value={selectedSportId === null ? 'all' : String(selectedSportId)}
            options={[
              { value: 'all', label: tx('All sports', 'सबै खेल') },
              ...sports.map((s) => ({ value: String(s.id), label: s.name })),
            ]}
            onChange={(v) => setSelectedSportId(v === 'all' ? null : Number(v))}
          />
        </View>
      ) : null}

      {loading ? (
        <ListSkeleton rows={5} />
      ) : error ? (
        <View style={{ padding: 16 }}>
          <ErrorState
            title={tx('Could not load leaderboard', 'लिडरबोर्ड लोड गर्न सकिएन')}
            message={error}
            onRetry={() => void fetchLeaderboard(false, selectedSportId)}
          />
        </View>
      ) : rankMode === 'fan' ? (
        <FlatList
          data={activeTab === 'players' ? filteredFavPlayers : filteredFavTeams}
          keyExtractor={(item) => item.target_id}
          contentContainerStyle={[styles.list, screenColumn]}
          showsVerticalScrollIndicator={false}
          {...listPerfProps}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          ListEmptyComponent={
            <EmptyState
              emoji="⭐"
              title={
                activeTab === 'players'
                  ? tx('No fan-ranked players yet', 'अहिलेसम्म प्रशंसक मत भएका खेलाडी छैनन्')
                  : tx('No fan-ranked teams yet', 'अहिलेसम्म प्रशंसक मत भएका टोली छैनन्')
              }
              subtitle={tx(
                'Vote for your favorites on any player or team profile.',
                'कुनै पनि खेलाडी वा टोली प्रोफाइलमा आफ्नो मनपर्नेलाई मत दिनुहोस्।',
              )}
            />
          }
          renderItem={({ item, index }) => {
            const rankNum = Number(item.rank ?? index + 1);
            return (
              <TouchableOpacity
                style={styles.card}
                accessibilityRole="button"
                onPress={() =>
                  navigation.navigate(
                    activeTab === 'players' ? 'SinglePlayerProfile' : 'TeamProfileDetail',
                    { id: item.target_id },
                  )
                }
              >
                <Text style={[styles.rank, rankNum <= 3 && styles.topRank]}>#{rankNum}</Text>
                <Avatar name={item.display_name} imageUrl={item.image_url} size="sm" />
                <View style={styles.info}>
                  <Text style={styles.name} numberOfLines={1}>
                    {item.display_name}
                  </Text>
                  <Text style={styles.sub}>
                    {item.vote_count} {Number(item.vote_count) === 1 ? tx('fan vote', 'मत') : tx('fan votes', 'मतहरू')}
                  </Text>
                </View>
                <View style={styles.ratingCol}>
                  <Text style={styles.ratingNum}>{Number(item.avg_score).toFixed(1)}</Text>
                  <Text style={styles.ratingLabel}>{tx('fav score', 'मत स्कोर')}</Text>
                </View>
              </TouchableOpacity>
            );
          }}
        />
      ) : activeTab === 'players' ? (
        <FlatList
          data={filteredPlayers}
          keyExtractor={(item) => item.user_id}
          contentContainerStyle={[styles.list, screenColumn]}
          showsVerticalScrollIndicator={false}
          {...listPerfProps}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          ListEmptyComponent={
            <EmptyState
              emoji="🏆"
              title={search ? tx('No matching players', 'कुनै मिल्ने खेलाडी भेटिएन') : tx('No ranked players yet', 'अहिलेसम्म कुनै क्रमबद्ध खेलाडी छैन')}
              subtitle={search ? tx('Try a different name.', 'अर्को नाम प्रयास गर्नुहोस्।') : tx('Players appear here once they have match ratings.', 'खेलाडीहरूलाई खेल मूल्याङ्कन भएपछि यहाँ देखिन्छन्।')}
            />
          }
          renderItem={({ item, index }) => {
            const rankNum = item.rank ?? index + 1;
            const reviewsCount = item.r_count ?? 0;
            return (
              <TouchableOpacity
                style={styles.card}
                accessibilityRole="button"
                accessibilityLabel={`${tx('Rank', 'स्थान')} ${rankNum}: ${item.display_name}, ${tx('rating', 'मूल्याङ्कन')} ${item.rating_avg == null ? tx('not rated', 'मूल्याङ्कन गरिएको छैन') : item.rating_avg}`}
                onPress={() => navigation.navigate('SinglePlayerProfile', { id: item.user_id })}
              >
                <Text style={[styles.rank, rankNum <= 3 && styles.topRank]}>#{rankNum}</Text>
                <Avatar name={item.display_name} imageUrl={item.avatar_url} size="sm" />
                <View style={styles.info}>
                  <Text style={styles.name} numberOfLines={1}>
                    {item.display_name}
                  </Text>
                  <Text style={styles.sub}>
                    {item.matches_played} {item.matches_played === 1 ? tx('match', 'खेल') : tx('matches', 'खेलहरू')} · {reviewsCount}{' '}
                    {reviewsCount === 1 ? tx('review', 'समीक्षा') : tx('reviews', 'समीक्षाहरू')}
                  </Text>
                </View>
                <View style={styles.ratingCol}>
                  <Text style={styles.ratingNum}>
                    {item.rating_avg == null ? '—' : Number(item.rating_avg).toFixed(1)}
                  </Text>
                  <Text style={styles.ratingLabel}>{tx('rating', 'मूल्याङ्कन')}</Text>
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
            <EmptyState
              emoji="🏆"
              title={search || selectedSportId !== null ? tx('No matching teams', 'कुनै मिल्ने टोली भेटिएन') : tx('No ranked teams yet', 'अहिलेसम्म कुनै क्रमबद्ध टोली छैन')}
              subtitle={tx('Teams appear here once they have played rated matches.', 'टोलीहरूले मूल्याङ्कित खेल खेलेपछि यहाँ देखिन्छन्।')}
            />
          }
          renderItem={({ item, index }) => {
            const rankNum = item.rank ?? index + 1;
            return (
              <TouchableOpacity
                style={styles.card}
                accessibilityRole="button"
                accessibilityLabel={`${tx('Rank', 'स्थान')} ${rankNum}: ${item.team_name}, ${tx('rating', 'मूल्याङ्कन')} ${item.rating_avg == null ? tx('not rated', 'मूल्याङ्कन गरिएको छैन') : item.rating_avg}`}
                onPress={() => navigation.navigate('TeamProfileDetail', { id: item.team_id })}
              >
                <Text style={[styles.rank, rankNum <= 3 && styles.topRank]}>#{rankNum}</Text>
                <Avatar name={item.team_name} imageUrl={item.logo_url} size="sm" />
                <View style={styles.info}>
                  <Text style={styles.name} numberOfLines={1}>
                    {item.team_name}
                  </Text>
                  <Text style={styles.sub}>
                    {sportName(sports, item.sport_id)} · {item.played} {tx('played', 'खेलेको')} · {item.won} {tx('won', 'जितेको')} · {item.points} {tx('pts', 'अंक')}
                  </Text>
                </View>
                <View style={styles.ratingCol}>
                  <Text style={styles.ratingNum}>
                    {item.rating_avg == null ? '—' : Number(item.rating_avg).toFixed(1)}
                  </Text>
                  <Text style={styles.ratingLabel}>{tx('rating', 'मूल्याङ्कन')}</Text>
                </View>
              </TouchableOpacity>
            );
          }}
        />
      )}
    </Screen>
  );
}

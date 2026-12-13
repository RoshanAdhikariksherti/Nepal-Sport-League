import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useState, useMemo } from 'react';
import { useLocalSearchParams } from 'expo-router';
import {
  ActivityIndicator,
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
import { layout, screenColumn, useResponsive } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { getUserLocation } from '@/lib/nearby';
import { getImageUrl } from '@/lib/storage';
import { useSports, sportName } from '@/lib/sports';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { Avatar } from '@/components/ui';
import { ListSkeleton } from '@/components/shimmer';
import { listEndReachedThreshold, listPerfProps } from '@/lib/list-perf';
import { usePaginatedList } from '@/hooks/use-paginated-list';
import { parseTeamGender, getCategoryLabel } from '@/lib/team-category';

type TeamRow = {
  id: string;
  name: string;
  sport_id: number;
  skill: string;
  logo_path?: string | null;
  logo_url?: string | null;
  team_size: number;
  members: number;
  rating_avg: number | null;
  r_count: number;
  distance_km: number | null;
  home_area: string | null;
  about?: string | null;
  entity_type?: 'team' | 'club';
  is_official?: boolean;
  founded_year?: number | null;
};

export default function TeamsDirectoryScreen() {
  const colors = useThemeColors();
  const styles = useMemo(
    () =>
      StyleSheet.create({
        container: commonStyles.screenContainer,
        header: { padding: 16, paddingBottom: 10 },
        headerTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 4 },
        headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 6 },
        backBtn: { width: 32, height: 32, justifyContent: 'center', alignItems: 'center' },
        mapBtn: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 4,
          backgroundColor: colors.surface,
          borderWidth: 1,
          borderColor: colors.border,
          paddingHorizontal: 10,
          paddingVertical: 6,
          borderRadius: 16,
        },
        mapBtnText: { color: colors.accent, fontSize: 12, fontWeight: '700' },
        title: { color: colors.text, fontSize: 20, fontWeight: 'bold' },
        sub: { color: colors.textMuted, fontSize: 12 },
        searchBox: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          marginBottom: 8,
          paddingHorizontal: 12,
          minHeight: 44,
          backgroundColor: colors.surface,
          borderRadius: 10,
        },
        gutter: { paddingHorizontal: 16 },
        searchInput: { flex: 1, color: colors.text, paddingVertical: 10, fontSize: 14 },
        sortRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, marginVertical: 6, flexWrap: 'wrap' },
        filterLabel: { color: colors.textMuted, fontSize: 12, marginRight: 2 },
        sortChip: { backgroundColor: colors.surface, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7 },
        activeSortChip: { backgroundColor: colors.accent },
        sortText: { color: colors.textSecondary, fontSize: 11, fontWeight: '600' },
        activeSortText: { color: colors.onPrimary },
        sportRow: { gap: 8, paddingHorizontal: 16, paddingBottom: 8, paddingTop: 4 },
        sportChip: { backgroundColor: colors.surface, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 7 },
        activeSportChip: { backgroundColor: colors.accentGreen },
        sportText: { color: colors.textSecondary, fontSize: 11 },
        activeSportText: { color: colors.text, fontWeight: 'bold' },
        content: { padding: 16, flexGrow: 1 },
        resultsText: { color: colors.textMuted, fontSize: 11, marginBottom: 10 },
        card: { backgroundColor: colors.surface, borderRadius: 10, padding: 14, borderWidth: 1, borderColor: colors.border },
        cardHeader: { flexDirection: 'row', alignItems: 'center' },
        teamCopy: { flex: 1, marginLeft: 10, minWidth: 0 },
        teamName: { color: colors.text, fontWeight: 'bold', fontSize: 15 },
        teamInfo: { color: colors.textMuted, fontSize: 11 },
        ratingRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8 },
        rating: { color: colors.accent, fontSize: 12 },
        distance: { color: colors.textMuted, fontSize: 11, marginLeft: 'auto' },
        emptyState: { alignItems: 'center', gap: 8, paddingVertical: 36 },
        emptyText: { color: colors.textMuted, fontSize: 13, textAlign: 'center' },
        genderTag: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8, alignSelf: 'flex-start', marginTop: 2 },
        genderTagText: { fontSize: 10, fontWeight: '700' },
      }),
    [colors],
  );

  const navigation = useAppNavigation();
  const { sports } = useSports();
  const { width, columns, gutter } = useResponsive();
  const params = useLocalSearchParams<{ q?: string }>();
  const [query, setQuery] = useState(params.q ?? '');
  const [activeSport, setActiveSport] = useState('All sports');
  const [entityFilter, setEntityFilter] = useState<'all' | 'team' | 'club'>('all');
  const [skillFilter, setSkillFilter] = useState<'all' | 'beginner' | 'intermediate' | 'pro'>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'men' | 'women' | 'coed'>('all');
  const [topRated, setTopRated] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const sportId = activeSport === 'All sports' ? null : sports.find((sport) => sport.name === activeSport)?.id ?? null;

  const fetchPage = useCallback(
    async (offset: number, limit: number) => {
      const loc = topRated ? null : await getUserLocation().catch(() => null);
      const { data, error: rpcError } = await supabase.rpc('search_teams', {
        p_q: query.trim() || null,
        p_sport: sportId,
        p_skill: skillFilter === 'all' ? null : skillFilter,
        p_lat: loc?.lat ?? null,
        p_lng: loc?.lon ?? null,
        p_sort: topRated ? 'top' : 'distance',
        p_limit: limit,
        p_offset: offset,
        p_entity_type: entityFilter === 'all' ? null : entityFilter,
      });
      if (rpcError) throw rpcError;
      const rawRows = (data ?? []) as (TeamRow & { total_count?: number })[];
      const rows = await Promise.all(
        rawRows.map(async (row) => ({
          ...row,
          logo_url: row.logo_path ? await getImageUrl('team-logos', row.logo_path).catch(() => null) : null,
        })),
      );
      setRefreshing(false);
      return { rows, total: rawRows[0]?.total_count ?? null };
    },
    [query, sportId, skillFilter, topRated, entityFilter],
  );

  const { items: teams, status, error, total, loadingMore, loadMore, refresh } = usePaginatedList<TeamRow>({
    queryKey: `${activeSport}|${entityFilter}|${skillFilter}|${topRated ? 'top' : 'distance'}|${query.trim()}`,
    fetchPage,
    getKey: (team) => team.id,
    pageSize: 25,
    debounceMs: query.trim() ? 250 : 0,
    enabled: isSupabaseConfigured,
  });

  const loading = status === 'loading';
  const listError = isSupabaseConfigured ? error : 'The team directory is temporarily unavailable. Please try again later.';

  const displayedTeams = useMemo(() => {
    if (categoryFilter === 'all') return teams;
    return teams.filter((t) => parseTeamGender(t.about) === categoryFilter);
  }, [teams, categoryFilter]);

  const resultLabel = loading
    ? 'Loading teams…'
    : categoryFilter === 'all'
      ? `${total ?? teams.length} teams`
      : `${displayedTeams.length} teams`;

  const contentWidth = Math.min(width, layout.contentMaxWidth) - gutter * 2;
  const cardWidth = columns === 1 ? contentWidth : (contentWidth - 10 * (columns - 1)) / columns;

  const renderTeam = useCallback(
    ({ item: team }: { item: TeamRow }) => {
      const genderCategory = parseTeamGender(team.about);
      return (
        <TouchableOpacity
          style={[styles.card, { width: cardWidth, marginBottom: 10 }]}
          onPress={() => navigation.navigate('TeamProfileDetail', { id: team.id })}
        >
          <View style={styles.cardHeader}>
            <Avatar name={team.name} imageUrl={team.logo_url} size="md" />
            <View style={styles.teamCopy}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1, minWidth: 0 }}>
                  <Text style={styles.teamName} numberOfLines={1}>
                    {team.name}
                  </Text>
                  {team.entity_type === 'club' || team.is_official ? (
                    <Ionicons name="shield-checkmark" size={14} color={colors.accent} />
                  ) : null}
                </View>
                {genderCategory ? (
                  <View
                    style={[
                      styles.genderTag,
                      {
                        backgroundColor:
                          genderCategory === 'women'
                            ? '#ec489922'
                            : genderCategory === 'men'
                              ? '#3b82f622'
                              : colors.surfaceAlt,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.genderTagText,
                        {
                          color:
                            genderCategory === 'women'
                              ? '#ec4899'
                              : genderCategory === 'men'
                                ? '#3b82f6'
                                : colors.accent,
                        },
                      ]}
                    >
                      {getCategoryLabel(genderCategory)}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text style={styles.teamInfo}>
                {sportName(sports, team.sport_id)} · {team.skill} · {team.members}/{team.team_size} players
              </Text>
            </View>
          </View>
          <View style={styles.ratingRow}>
            <Ionicons name="star" size={14} color={colors.accent} />
            <Text style={styles.rating}>
              {team.rating_avg == null ? 'New team' : `${Number(team.rating_avg).toFixed(1)} (${team.r_count})`}
            </Text>
            <Text style={styles.distance}>
              {team.distance_km == null ? (team.home_area ?? '') : `${Number(team.distance_km).toFixed(1)} km`}
            </Text>
          </View>
        </TouchableOpacity>
      );
    },
    [cardWidth, colors.accent, colors.surfaceAlt, navigation, sports, styles],
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={[styles.header, screenColumn]}>
        <View style={styles.headerTop}>
          <View style={styles.headerLeft}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Go back"
              style={styles.backBtn}
              onPress={navigation.goBack}
            >
              <Ionicons name="chevron-back" size={24} color={colors.accent} />
            </TouchableOpacity>
            <Text style={styles.title}>Teams</Text>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            style={styles.mapBtn}
            onPress={() => navigation.navigate('MapView', { mode: 'grounds' })}
          >
            <Ionicons name="navigate-outline" size={14} color={colors.accent} />
            <Text style={styles.mapBtnText}>Ground Map</Text>
          </TouchableOpacity>
        </View>
        <Text style={styles.sub}>Find teams by name, sport, skill, division, or rating.</Text>
      </View>

      <View style={[styles.gutter, screenColumn]}>
        <View style={styles.searchBox}>
          <Ionicons name="search" size={18} color={colors.textMuted} />
          <TextInput
            accessibilityLabel="Search teams"
            style={styles.searchInput}
            placeholder="Search teams"
            placeholderTextColor={colors.textPlaceholder}
            value={query}
            onChangeText={setQuery}
            returnKeyType="search"
            autoCapitalize="none"
          />
          {query.length > 0 && (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Clear team search"
              onPress={() => setQuery('')}
            >
              <Ionicons name="close-circle" size={18} color={colors.textMuted} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <View style={[styles.sortRow, screenColumn]}>
        <Text style={styles.filterLabel}>Type</Text>
        {[
          { id: 'all' as const, label: 'All' },
          { id: 'club' as const, label: 'Sports Clubs' },
          { id: 'team' as const, label: 'Teams' },
        ].map((kind) => (
          <TouchableOpacity
            key={kind.id}
            style={[styles.sortChip, entityFilter === kind.id && styles.activeSortChip]}
            onPress={() => setEntityFilter(kind.id)}
          >
            <Text style={[styles.sortText, entityFilter === kind.id && styles.activeSortText]}>{kind.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={[styles.sortRow, screenColumn]}>
        <Text style={styles.filterLabel}>Skill</Text>
        {[
          { id: 'all' as const, label: 'All' },
          { id: 'beginner' as const, label: 'Beginner' },
          { id: 'intermediate' as const, label: 'Intermediate' },
          { id: 'pro' as const, label: 'Pro' },
        ].map((sk) => (
          <TouchableOpacity
            key={sk.id}
            style={[styles.sortChip, skillFilter === sk.id && styles.activeSortChip]}
            onPress={() => setSkillFilter(sk.id)}
          >
            <Text style={[styles.sortText, skillFilter === sk.id && styles.activeSortText]}>{sk.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={[styles.sortRow, screenColumn]}>
        <Text style={styles.filterLabel}>Division</Text>
        {[
          { id: 'all' as const, label: 'All' },
          { id: 'men' as const, label: "Men's" },
          { id: 'women' as const, label: "Women's" },
          { id: 'coed' as const, label: 'Co-ed' },
        ].map((cat) => (
          <TouchableOpacity
            key={cat.id}
            style={[styles.sortChip, categoryFilter === cat.id && styles.activeSortChip]}
            onPress={() => setCategoryFilter(cat.id)}
          >
            <Text style={[styles.sortText, categoryFilter === cat.id && styles.activeSortText]}>{cat.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={[styles.sortRow, screenColumn]}>
        <Text style={styles.filterLabel}>Sort</Text>
        <TouchableOpacity
          style={[styles.sortChip, !topRated && styles.activeSortChip]}
          onPress={() => setTopRated(false)}
        >
          <Text style={[styles.sortText, !topRated && styles.activeSortText]}>Recommended</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.sortChip, topRated && styles.activeSortChip]}
          onPress={() => setTopRated(true)}
        >
          <Text style={[styles.sortText, topRated && styles.activeSortText]}>Top rated</Text>
        </TouchableOpacity>
      </View>

      <View style={screenColumn}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sportRow}>
          {['All sports', ...sports.map((sport) => sport.name)].map((sport) => (
            <TouchableOpacity
              key={sport}
              accessibilityRole="button"
              accessibilityState={{ selected: activeSport === sport }}
              style={[styles.sportChip, activeSport === sport && styles.activeSportChip]}
              onPress={() => setActiveSport(sport)}
            >
              <Text style={[styles.sportText, activeSport === sport && styles.activeSportText]}>{sport}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      <FlatList
        key={`teams-${columns}`}
        data={displayedTeams}
        numColumns={columns}
        columnWrapperStyle={columns > 1 ? { gap: 10 } : undefined}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[styles.content, screenColumn, { paddingHorizontal: gutter }]}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              refresh();
            }}
            tintColor={colors.accent}
          />
        }
        {...listPerfProps}
        onEndReached={() => loadMore()}
        onEndReachedThreshold={listEndReachedThreshold}
        ListHeaderComponent={<Text style={styles.resultsText}>{resultLabel}</Text>}
        ListFooterComponent={
          loadingMore ? <ActivityIndicator size="small" color={colors.accent} style={{ paddingVertical: 16 }} /> : null
        }
        ListEmptyComponent={
          loading ? (
            <ListSkeleton rows={4} />
          ) : listError ? (
            <Text style={styles.emptyText}>{listError}</Text>
          ) : (
            <View style={styles.emptyState}>
              <Ionicons name="search-outline" size={26} color={colors.textPlaceholder} />
              <Text style={styles.emptyText}>No teams match these filters.</Text>
            </View>
          )
        }
        renderItem={renderTeam}
      />
    </SafeAreaView>
  );
}

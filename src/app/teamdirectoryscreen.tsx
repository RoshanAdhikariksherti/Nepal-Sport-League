import { SafeAreaView } from 'react-native-safe-area-context';
import { memo, useCallback, useState, useMemo } from 'react';
import { useLocalSearchParams } from 'expo-router';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { layout, screenColumn, useResponsive } from '@/lib/responsive';
import { isSupabaseConfigured } from '@/lib/supabase';
import { cachedRpc } from '@/lib/queries';
import { getUserLocation } from '@/lib/nearby';
import { getImageUrl } from '@/lib/storage';
import { useSports, sportName, type Sport } from '@/lib/sports';
import { useLanguage, type Language } from '@/lib/i18n';
import { skillLabel } from '@/lib/skill-label';
import { commonStyles } from '@/theme/styles';
import { radii } from '@/theme/colors';
import { useThemeColors } from '@/theme/theme-context';
import type { ThemeColors } from '@/theme/colors';
import { Avatar, Button, EmptyState, IconButton, Input, ScreenHeader, Select, VirtualizedList } from '@/components/ui';
import { DivisionPill } from '@/components/teams/TeamSharedUI';
import { usePaginatedList } from '@/hooks/use-paginated-list';
import { parseTeamGender } from '@/lib/team-category';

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

const teamKey = (team: TeamRow) => team.id;

function buildStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: commonStyles.screenContainer,
    gutter: { paddingHorizontal: 16 },
    selectRow: { flexGrow: 0 },
    selectRowContent: { gap: 8, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 6 },
    selectRowContent2: { gap: 8, paddingHorizontal: 16, paddingTop: 0, paddingBottom: 12 },
    selectSport: { width: 120, marginBottom: 0 },
    selectType: { width: 110, marginBottom: 0 },
    selectSkill: { width: 120, marginBottom: 0 },
    selectDivision: { width: 120, marginBottom: 0 },
    selectSort: { width: 140, marginBottom: 0 },
    content: { padding: 16, flexGrow: 1 },
    resultsText: { color: colors.textMuted, fontSize: 11, marginBottom: 10 },
    card: {
      backgroundColor: colors.surface,
      borderRadius: radii.md2,
      padding: 14,
      borderWidth: 1,
      borderColor: colors.border,
    },
    cardPressed: { opacity: 0.9 },
    cardHeader: { flexDirection: 'row', alignItems: 'center' },
    teamCopy: { flex: 1, marginLeft: 10, minWidth: 0 },
    teamNameRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4 },
    teamNameWrap: { flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1, minWidth: 0 },
    teamName: { color: colors.text, fontWeight: 'bold', fontSize: 15 },
    teamInfo: { color: colors.textMuted, fontSize: 11 },
    ratingRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8 },
    rating: { color: colors.accent, fontSize: 12 },
    distance: { color: colors.textMuted, fontSize: 11, marginLeft: 'auto' },
  });
}

type CardStyles = ReturnType<typeof buildStyles>;

type TeamCardProps = {
  team: TeamRow;
  cardWidth: number;
  styles: CardStyles;
  colors: ThemeColors;
  sports: Sport[];
  language: Language;
  onPress: (team: TeamRow) => void;
};

const TeamCard = memo(function TeamCard({
  team,
  cardWidth,
  styles,
  colors,
  sports,
  language,
  onPress,
}: TeamCardProps) {
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
  const genderCategory = parseTeamGender(team.about);
  const playersLabel = `${team.members}/${team.team_size} ${tx('players', 'खेलाडी')}`;
  const ratingLabel =
    team.rating_avg == null
      ? tx('New team', 'नयाँ टोली')
      : `${Number(team.rating_avg).toFixed(1)} (${team.r_count})`;
  const distanceLabel =
    team.distance_km == null
      ? (team.home_area ?? '')
      : `${Number(team.distance_km).toFixed(1)} ${tx('km', 'किमी')}`;
  const accessibilityLabel = [
    team.name,
    sportName(sports, team.sport_id),
    skillLabel(team.skill, language),
    playersLabel,
    ratingLabel,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [styles.card, { width: cardWidth, marginBottom: 10 }, pressed && styles.cardPressed]}
      onPress={() => onPress(team)}
    >
      <View style={styles.cardHeader}>
        <Avatar name={team.name} imageUrl={team.logo_url} size="md" />
        <View style={styles.teamCopy}>
          <View style={styles.teamNameRow}>
            <View style={styles.teamNameWrap}>
              <Text style={styles.teamName} numberOfLines={2}>
                {team.name}
              </Text>
              {team.entity_type === 'club' || team.is_official ? (
                <Ionicons
                  name="shield-checkmark"
                  size={14}
                  color={colors.accent}
                  accessibilityLabel={tx('Verified club', 'प्रमाणित क्लब')}
                />
              ) : null}
            </View>
            <DivisionPill category={genderCategory} />
          </View>
          <Text style={styles.teamInfo}>
            {sportName(sports, team.sport_id)} · {skillLabel(team.skill, language)} · {playersLabel}
          </Text>
        </View>
      </View>
      <View style={styles.ratingRow}>
        <Ionicons name="star" size={14} color={colors.accent} />
        <Text style={styles.rating}>{ratingLabel}</Text>
        <Text style={styles.distance}>{distanceLabel}</Text>
      </View>
    </Pressable>
  );
});

export default function TeamsDirectoryScreen() {
  const colors = useThemeColors();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
  const styles = useMemo(() => buildStyles(colors), [colors]);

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
      const { data, error: rpcError } = await cachedRpc('search_teams', {
        p_q: query.trim() || null,
        p_sport: sportId,
        p_skill: skillFilter === 'all' ? null : skillFilter,
        p_lat: loc?.lat ?? null,
        p_lng: loc?.lon ?? null,
        p_sort: topRated ? 'top' : 'distance',
        p_limit: limit,
        p_offset: offset,
        p_entity_type: entityFilter === 'all' ? null : entityFilter,
        p_gender: categoryFilter === 'all' ? null : categoryFilter,
      }, 20000);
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
    [query, sportId, skillFilter, topRated, entityFilter, categoryFilter],
  );

  const { items: teams, status, error, total, loadingMore, loadMore, refresh } = usePaginatedList<TeamRow>({
    queryKey: `${activeSport}|${entityFilter}|${skillFilter}|${categoryFilter}|${topRated ? 'top' : 'distance'}|${query.trim()}`,
    fetchPage,
    getKey: (team) => team.id,
    pageSize: 25,
    debounceMs: query.trim() ? 250 : 0,
    enabled: isSupabaseConfigured,
  });

  const loading = status === 'loading';
  const listError = isSupabaseConfigured
    ? error
    : tx('The team directory is temporarily unavailable. Please try again later.', 'टोली निर्देशिका अस्थायी रूपमा अनुपलब्ध छ। कृपया पछि फेरि प्रयास गर्नुहोस्।');

  const displayedTeams = useMemo(() => {
    if (categoryFilter === 'all') return teams;
    return teams.filter((t) => parseTeamGender(t.about) === categoryFilter);
  }, [teams, categoryFilter]);

  const resultLabel = loading
    ? tx('Loading teams…', 'टोलीहरू लोड हुँदै…')
    : categoryFilter === 'all'
      ? `${total ?? teams.length} ${tx('teams', 'टोलीहरू')}`
      : `${displayedTeams.length} ${tx('teams', 'टोलीहरू')}`;

  const contentWidth = Math.min(width, layout.contentMaxWidth) - gutter * 2;
  const cardWidth = columns === 1 ? contentWidth : (contentWidth - 10 * (columns - 1)) / columns;

  const handleOpenTeam = useCallback(
    (team: TeamRow) => navigation.navigate('TeamProfileDetail', { id: team.id }),
    [navigation],
  );

  const renderItem = useCallback(
    (team: TeamRow) => (
      <TeamCard
        team={team}
        cardWidth={cardWidth}
        styles={styles}
        colors={colors}
        sports={sports}
        language={language}
        onPress={handleOpenTeam}
      />
    ),
    [cardWidth, styles, colors, sports, language, handleOpenTeam],
  );

  const handleLoadMore = useCallback(() => loadMore(), [loadMore]);
  const handleRefresh = useCallback(() => {
    setRefreshing(true);
    refresh();
  }, [refresh]);

  return (
    <SafeAreaView style={styles.container}>
      <View style={screenColumn}>
        <ScreenHeader
          title={tx('Teams', 'टोलीहरू')}
          subtitle={tx('Find teams by name, sport, skill, division, or rating.', 'नाम, खेल, सीप, विभाग वा मूल्याङ्कनबाट टोली खोज्नुहोस्।')}
          left={
            <IconButton
              variant="ghost"
              icon="chevron-back"
              accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')}
              onPress={navigation.goBack}
            />
          }
          right={
            <Button
              size="sm"
              variant="soft"
              icon="navigate-outline"
              label={tx('Ground Map', 'मैदान नक्सा')}
              onPress={() => navigation.navigate('MapView', { mode: 'grounds' })}
            />
          }
        />
      </View>

      <View style={[styles.gutter, screenColumn]}>
        <Input
          placeholder={tx('Search teams', 'टोली खोज्नुहोस्')}
          value={query}
          onChangeText={setQuery}
          returnKeyType="search"
          autoCapitalize="none"
          leftIcon="search"
          rightIcon={query.length > 0 ? 'close-circle' : undefined}
          onRightIconPress={() => setQuery('')}
          rightIconAccessibilityLabel="Clear search"
        />
      </View>

      <View style={screenColumn}>
        {/* Row 1: Sport, Type, Skill */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.selectRow}
          contentContainerStyle={styles.selectRowContent}
        >
          <Select
            label={tx('Sport', 'खेल')}
            placeholder={tx('All sports', 'सबै खेलहरू')}
            searchable
            style={styles.selectSport}
            value={activeSport}
            options={['All sports', ...sports.map((sport) => sport.name)].map((name) => ({
              value: name,
              label: name === 'All sports' ? tx('All sports', 'सबै खेलहरू') : name,
            }))}
            onChange={setActiveSport}
          />
          <Select
            label={tx('Type', 'प्रकार')}
            placeholder={tx('All types', 'सबै प्रकार')}
            style={styles.selectType}
            value={entityFilter}
            options={[
              { value: 'all', label: tx('All Types', 'सबै प्रकार') },
              { value: 'club', label: tx('Sports Clubs', 'खेल क्लबहरू') },
              { value: 'team', label: tx('Teams', 'टोलीहरू') },
            ]}
            onChange={(v) => setEntityFilter(v as 'all' | 'team' | 'club')}
          />
          <Select
            label={tx('Skill', 'सीप')}
            placeholder={tx('All skills', 'सबै सीप')}
            style={styles.selectSkill}
            value={skillFilter}
            options={[
              { value: 'all', label: tx('All Skill Levels', 'सबै सीप स्तर') },
              { value: 'beginner', label: tx('Beginner', 'नयाँ') },
              { value: 'intermediate', label: tx('Intermediate', 'मध्यम') },
              { value: 'pro', label: tx('Pro', 'उन्नत') },
            ]}
            onChange={(v) => setSkillFilter(v as 'all' | 'beginner' | 'intermediate' | 'pro')}
          />
        </ScrollView>
        {/* Row 2: Sort, Division */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.selectRow}
          contentContainerStyle={styles.selectRowContent2}
        >
          <Select
            label={tx('Sort', 'क्रमबद्ध')}
            placeholder={tx('Recommended', 'सिफारिस गरिएको')}
            style={styles.selectSort}
            value={topRated ? 'top' : 'distance'}
            options={[
              { value: 'distance', label: tx('Nearest', 'नजिकै') },
              { value: 'top', label: tx('Top Rated', 'उत्कृष्ट मूल्याङ्कन') },
            ]}
            onChange={(v) => setTopRated(v === 'top')}
          />
          <Select
            label={tx('Division', 'विभाग')}
            placeholder={tx('All divisions', 'सबै विभाग')}
            style={styles.selectDivision}
            value={categoryFilter}
            options={[
              { value: 'all', label: tx('All Divisions', 'सबै विभाग') },
              { value: 'men', label: tx("Men's", 'पुरुष') },
              { value: 'women', label: tx("Women's", 'महिला') },
              { value: 'coed', label: tx('Co-ed', 'मिश्रित') },
            ]}
            onChange={(v) => setCategoryFilter(v as 'all' | 'men' | 'women' | 'coed')}
          />
        </ScrollView>
      </View>

      <VirtualizedList<TeamRow>
        data={displayedTeams}
        loading={loading}
        error={listError}
        onRetry={handleRefresh}
        keyOf={teamKey}
        renderItem={renderItem}
        numColumns={columns}
        columnWrapperStyle={{ gap: 10 }}
        contentContainerStyle={[styles.content, screenColumn, { paddingHorizontal: gutter }]}
        keyboardShouldPersistTaps="handled"
        refreshing={refreshing}
        onRefresh={handleRefresh}
        refreshTintColor={colors.accent}
        skeleton={4}
        skeletonVariant="card"
        onEndReached={handleLoadMore}
        ListHeaderComponent={<Text style={styles.resultsText}>{resultLabel}</Text>}
        ListFooterComponent={
          loadingMore ? <ActivityIndicator size="small" color={colors.accent} style={{ paddingVertical: 16 }} /> : null
        }
        ListEmptyComponent={
          <EmptyState
            emoji="🔍"
            title={tx('No teams found', 'कुनै टोली भेटिएन')}
            subtitle={tx('No teams match these filters. Try widening your search.', 'यी फिल्टरसँग कुनै टोली मेल खाएन। खोज अझ फराकिलो बनाउनुहोस्।')}
          />
        }
      />
    </SafeAreaView>
  );
}

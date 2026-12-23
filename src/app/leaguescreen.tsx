import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { memo, useCallback, useState, useMemo } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { screenColumn } from '@/lib/responsive';
import { isSupabaseConfigured } from '@/lib/supabase';
import { cachedRpc } from '@/lib/queries';
import { useSports, sportName, type Sport } from '@/lib/sports';
import { commonStyles } from '@/theme/styles';
import { control, radii, type ThemeColors } from '@/theme/colors';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { Button, Chip, EmptyState, ErrorState, IconButton, Select, VirtualizedList } from '@/components/ui';
import { useLanguage, type Language } from '@/lib/i18n';

type League = {
  id: string;
  name: string;
  sport_id: number;
  status: string;
  starts_on: string;
  ends_on: string;
  description: string | null;
};

type LeagueStyles = ReturnType<typeof buildLeagueStyles>;

function buildLeagueStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: commonStyles.screenContainer,
    header: commonStyles.header,
    headerTitle: commonStyles.headerTitle,
    offlineBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: colors.warningSoft },
    offlineText: { flex: 1, color: colors.warning, fontSize: 12, fontWeight: '600' },
    searchBar: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.surface, borderRadius: radii.sm2, paddingHorizontal: 10, minHeight: control.touchTargetMin, marginHorizontal: 16, marginBottom: 10 },
    searchInput: { flex: 1, color: colors.text, fontSize: 13 },
    searchClear: { width: control.touchTargetMin, height: control.touchTargetMin, alignItems: 'center', justifyContent: 'center' },
    filterRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingBottom: 12, flexWrap: 'wrap' },
    dropdownRow: { flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingVertical: 2, marginBottom: 12 },
    dropdownItem: { width: control.selectRowWidth, marginBottom: 0 },
    loader: commonStyles.loader,
    list: { padding: 16, paddingBottom: 32 },
    card: commonStyles.card,
    pressed: { opacity: 0.92 },
    cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
    sportBadge: { backgroundColor: colors.surfaceAlt, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
    sportBadgeText: { color: colors.accent, fontSize: 11, fontWeight: '600' },
    statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radii.sm2 },
    statusText: { fontSize: 10, fontWeight: 'bold' },
    leagueName: { color: colors.text, fontSize: 17, fontWeight: 'bold', marginBottom: 6 },
    description: { color: colors.textMuted, fontSize: 13, lineHeight: 18, marginBottom: 10 },
    dates: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 },
    datesText: { color: colors.textMuted, fontSize: 12 },
    cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, paddingTop: 6, borderTopWidth: 1, borderTopColor: colors.border },
    footerLink: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: control.touchTargetMin },
    secondaryText: { color: colors.textSecondary, fontSize: 13, fontWeight: '600' },
    viewText: { color: colors.accent, fontSize: 13, fontWeight: '600' },
  });
}

type LeagueCardProps = {
  league: League;
  styles: LeagueStyles;
  colors: ThemeColors;
  sports: Sport[];
  language: Language;
  view?: string;
  statusColors: Record<string, string>;
  onOpen: (league: League) => void;
  onDetails: (league: League) => void;
};

const LeagueCard = memo(function LeagueCard({
  league,
  styles,
  colors,
  sports,
  language,
  view,
  statusColors,
  onOpen,
  onDetails,
}: LeagueCardProps) {
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
  const statusLabel = (s: string) => {
    const cap = s.charAt(0).toUpperCase() + s.slice(1);
    const ne = s === 'all' ? 'सबै' : s === 'upcoming' ? 'आगामी' : s === 'active' ? 'सक्रिय' : s === 'finished' ? 'सम्पन्न' : s === 'cancelled' ? 'रद्द' : cap;
    return tx(cap, ne);
  };
  const statusColor = statusColors[league.status] ?? colors.textPlaceholder;
  const primaryLabel = view === 'bracket'
    ? tx(`View bracket for ${league.name}`, `${league.name} को ब्राकेट हेर्नुहोस्`)
    : tx(`View standings for ${league.name}`, `${league.name} को अङ्कतालिका हेर्नुहोस्`);

  return (
    <View style={styles.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={primaryLabel}
        onPress={() => onOpen(league)}
        style={({ pressed }) => [pressed && styles.pressed]}
      >
        <View style={styles.cardTop}>
          <View style={styles.sportBadge}>
            <Text style={styles.sportBadgeText}>{sportName(sports, league.sport_id)}</Text>
          </View>
          <View style={[styles.statusBadge, { backgroundColor: `${statusColor}22` }]}>
            <Text style={[styles.statusText, { color: statusColor }]}>{statusLabel(league.status).toUpperCase()}</Text>
          </View>
        </View>
        <Text style={styles.leagueName} numberOfLines={2}>{league.name}</Text>
        {league.description ? <Text style={styles.description} numberOfLines={2}>{league.description}</Text> : null}
        <View style={styles.dates}>
          <Ionicons name="calendar-outline" size={13} color={colors.textMuted} />
          <Text style={styles.datesText}>{new Date(league.starts_on).toLocaleDateString()} – {new Date(league.ends_on).toLocaleDateString()}</Text>
        </View>
      </Pressable>
      <View style={styles.cardFooter}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${tx('Details', 'विवरण')} ${league.name}`}
          hitSlop={8}
          onPress={() => onDetails(league)}
          style={({ pressed }) => [styles.footerLink, pressed && styles.pressed]}
        >
          <Ionicons name="information-circle-outline" size={15} color={colors.textSecondary} />
          <Text style={styles.secondaryText}>{tx('Details', 'विवरण')}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={primaryLabel}
          hitSlop={8}
          onPress={() => onOpen(league)}
          style={({ pressed }) => [styles.footerLink, pressed && styles.pressed]}
        >
          <Text style={styles.viewText}>{view === 'bracket' ? tx('View bracket', 'ब्राकेट हेर्नुहोस्') : tx('View standings', 'अङ्कतालिका हेर्नुहोस्')}</Text>
          <Ionicons name="chevron-forward" size={14} color={colors.accent} />
        </Pressable>
      </View>
    </View>
  );
});

export default function LeagueScreen() {
  const colors = useThemeColors();
  const { language } = useLanguage();
  const tx = useCallback((english: string, nepali: string) => language === 'ne' ? nepali : english, [language]);
  const { isOnline } = useNetworkStatus();
  const styles = useMemo(() => buildLeagueStyles(colors), [colors]);

  const statusLabel = (s: string) => {
    const cap = s.charAt(0).toUpperCase() + s.slice(1);
    const ne = s === 'all' ? 'सबै' : s === 'upcoming' ? 'आगामी' : s === 'active' ? 'सक्रिय' : s === 'finished' ? 'सम्पन्न' : s === 'cancelled' ? 'रद्द' : cap;
    return tx(cap, ne);
  };

  const navigation = useAppNavigation();
  const { view } = useLocalSearchParams<{ view?: string }>();
  const { sports } = useSports();
  const [leagues, setLeagues] = useState<League[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [activeSport, setActiveSport] = useState<number | null>(null);
  const [activeStatus, setActiveStatus] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const fetchLeagues = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError('');

    if (!isSupabaseConfigured) {
      setLeagues([]); setError(tx('Leagues are temporarily unavailable.', 'लिगहरू अस्थायी रूपमा अनुपलब्ध छन्।'));
      setLoading(false); setRefreshing(false);
      return;
    }
    try {
      const { data, error: rpcError } = await cachedRpc('list_leagues', {
        p_sport: activeSport,
        p_status: activeStatus === 'all' ? null : activeStatus,
      }, 20000);
      if (rpcError) throw rpcError;
      setLeagues((data ?? []) as League[]);
    } catch (cause) {
      setError(friendlyError(cause));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSport, activeStatus]);

  useFocusEffect(useCallback(() => {
    void fetchLeagues();
  }, [fetchLeagues]));

  const onRefresh = useCallback(() => {
    void fetchLeagues(true);
  }, [fetchLeagues]);

  const filteredLeagues = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return leagues;
    return leagues.filter(
      (l) => l.name.toLowerCase().includes(q) || (l.description && l.description.toLowerCase().includes(q)),
    );
  }, [leagues, searchQuery]);

  const statusColors: Record<string, string> = { upcoming: colors.accentGreen, active: colors.accent, finished: colors.textPlaceholder, cancelled: colors.danger };

  const handleOpen = useCallback(
    (league: League) => view === 'bracket' ? navigation.navigate('Bracket', { id: league.id }) : navigation.navigate('LeagueStandings', { leagueId: league.id }),
    [navigation, view],
  );
  const handleDetails = useCallback(
    (league: League) => navigation.navigate('TournamentDetails', { id: league.id }),
    [navigation],
  );

  const renderItem = useCallback(
    (league: League) => (
      <LeagueCard
        league={league}
        styles={styles}
        colors={colors}
        sports={sports}
        language={language}
        view={view}
        statusColors={statusColors}
        onOpen={handleOpen}
        onDetails={handleDetails}
      />
    ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [styles, colors, sports, language, view, handleOpen, handleDetails],
  );

  const keyOf = useCallback((league: League) => league.id, []);

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={[styles.header, screenColumn]}>
        <IconButton
          variant="ghost"
          icon="chevron-back"
          accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')}
          onPress={navigation.goBack}
        />
        <Text style={styles.headerTitle}>{tx('Leagues', 'लिगहरू')}</Text>
        <IconButton
          variant="ghost"
          icon="add-circle-outline"
          accessibilityLabel={tx('Create tournament', 'प्रतियोगिता बनाउनुहोस्')}
          onPress={() => navigation.navigate('CreateTournament')}
        />
      </View>

      {!isOnline && leagues.length ? (
        <View style={styles.offlineBar} accessibilityRole="alert">
          <Ionicons name="cloud-offline-outline" size={control.iconSm} color={colors.warning} />
          <Text style={styles.offlineText}>
            {tx('Offline — showing cached leagues.', 'अफलाइन — भण्डारित लिगहरू देखाइँदैछ।')}
          </Text>
        </View>
      ) : null}

      <View style={[styles.searchBar, screenColumn]}>
        <Ionicons name="search" size={16} color={colors.textMuted} />
        <TextInput
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder={tx('Search leagues...', 'लिगहरू खोज्नुहोस्...')}
          placeholderTextColor={colors.textMuted}
          style={styles.searchInput}
        />
        {searchQuery ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tx('Clear search', 'खोज खाली गर्नुहोस्')}
            style={styles.searchClear}
            hitSlop={8}
            onPress={() => setSearchQuery('')}
          >
            <Ionicons name="close-circle" size={16} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>

      {/* Status filter */}
      <View style={[styles.filterRow, screenColumn]}>
        {['all', 'upcoming', 'active', 'finished'].map((status) => (
          <Chip
            key={status}
            label={statusLabel(status)}
            selected={activeStatus === status}
            onPress={() => setActiveStatus(status)}
          />
        ))}
      </View>

      {/* Sport filter */}
      {sports.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dropdownRow}>
          <Select
            label={tx('Sport', 'खेल')}
            style={styles.dropdownItem}
            value={activeSport === null ? 'all' : String(activeSport)}
            options={[
              { value: 'all', label: tx('All sports', 'सबै खेलहरू') },
              ...sports.map((sport) => ({ value: String(sport.id), label: sport.name })),
            ]}
            onChange={(v) => setActiveSport(v === 'all' ? null : Number(v))}
            placeholder={tx('All sports', 'सबै खेलहरू')}
            searchable
          />
        </ScrollView>
      ) : null}

      {loading ? <ListSkeleton rows={4} /> : (
        <VirtualizedList<League>
          data={filteredLeagues}
          loading={false}
          keyOf={keyOf}
          renderItem={renderItem}
          contentContainerStyle={[styles.list, screenColumn]}
          keyboardShouldPersistTaps="handled"
          refreshing={refreshing}
          onRefresh={onRefresh}
          refreshTintColor={colors.accent}
          extraData={`${activeStatus}|${activeSport}|${searchQuery}`}
          ListEmptyComponent={
            error ? (
              <ErrorState title={tx('Could not load leagues', 'लिगहरू लोड गर्न सकिएन')} message={error} onRetry={() => void fetchLeagues()} />
            ) : (
              <EmptyState
                emoji="🏆"
                title={tx('No leagues found', 'कुनै लिग भेटिएन')}
                subtitle={searchQuery || activeStatus !== 'all' || activeSport !== null ? tx('Try adjusting your filters or search query.', 'आफ्नो फिल्टर वा खोज समायोजन गर्नुहोस्।') : tx('No leagues or tournaments have been created yet.', 'अहिलेसम्म कुनै लिग वा प्रतियोगिता बनाइएको छैन।')}
                actions={<Button label={tx('Create Tournament', 'प्रतियोगिता बनाउनुहोस्')} size="sm" onPress={() => navigation.navigate('CreateTournament')} />}
              />
            )
          }
        />
      )}
    </SafeAreaView>
  );
}

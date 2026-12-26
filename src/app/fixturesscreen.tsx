import React, { memo, useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  Pressable,
  StyleSheet,
  TextInput,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { cachedRpc } from '@/lib/queries';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useThemeColors } from '@/theme/theme-context';
import { friendlyError } from '@/lib/errors';
import {
  Screen,
  Button,
  EmptyState,
  ErrorState,
  Select,
  Skeleton,
  Chip,
  Pill,
  IconButton,
  VirtualizedList,
} from '@/components/ui';
import { control, type ThemeColors } from '@/theme/colors';
import { useLiveUserLocation } from '@/lib/ground-location';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { useResponsive } from '@/lib/responsive';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';
import { useLanguage, type Language } from '@/lib/i18n';

type Fixture = {
  match_id: string;
  status: string;
  starts_at: string;
  ground_name: string;
  format: string | null;
  my_team_name: string;
  opponent_name: string;
  league_id: string | null;
};

function dayKey(iso: string): string {
  return new Date(iso).toLocaleDateString('en-NP', { weekday: 'short', day: 'numeric', month: 'short' });
}

function timeLabel(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-NP', { hour: '2-digit', minute: '2-digit' });
}

function matchStatusLabel(s: string, tx: (en: string, ne: string) => string): string {
  const cap = s.charAt(0).toUpperCase() + s.slice(1);
  const ne = s === 'scheduled' ? 'तालिकाबद्ध' : s === 'live' ? 'प्रत्यक्ष' : s === 'completed' ? 'सम्पन्न' : s === 'finished' ? 'सम्पन्न' : s === 'upcoming' ? 'आगामी' : s === 'cancelled' ? 'रद्द' : cap;
  return tx(cap, ne);
}

type FixtureStyles = ReturnType<typeof buildFixtureStyles>;

function buildFixtureStyles(colors: ThemeColors) {
  return StyleSheet.create({
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    headerTitleWrap: { flex: 1, alignItems: 'center' },
    headerTitle: { color: colors.text, fontSize: 18, fontWeight: 'bold' },
    headerSub: { color: colors.textMuted, fontSize: 11.5, marginTop: 2 },
    container: { paddingHorizontal: 4, paddingBottom: 32 },
    offlineBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      paddingHorizontal: 16,
      paddingVertical: 8,
      backgroundColor: colors.warningSoft,
    },
    offlineText: { flex: 1, color: colors.warning, fontSize: 12, fontWeight: '600' },
    backRow: { paddingHorizontal: 12, paddingTop: 10, alignSelf: 'flex-start' },
    searchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 12,
      height: 44,
      marginTop: 8,
      gap: 8,
    },
    searchInput: { flex: 1, color: colors.text, fontSize: 13 },
    searchClear: {
      width: control.touchTargetMin,
      height: control.touchTargetMin,
      alignItems: 'center',
      justifyContent: 'center',
      marginLeft: 4,
    },
    dropdownRow: { gap: 12, paddingVertical: 10, paddingRight: 4 },
    daySelect: { width: control.selectRowWidth, marginBottom: 0 },
    fixtureCard: {
      backgroundColor: colors.surface,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 14,
      marginBottom: 10,
    },
    fixtureCardGrid: { flex: 1 },
    pressed: { opacity: 0.9 },
    columnRow: { gap: 10 },
    fixtureTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    time: { color: colors.accent, fontSize: 13, fontWeight: '800' },
    formatText: { color: colors.textMuted, fontSize: 11 },
    teams: { color: colors.text, fontSize: 14.5, fontWeight: '700', marginTop: 8 },
    venueRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 6 },
    venue: { color: colors.textMuted, fontSize: 12, flex: 1 },
    spacer: { flex: 1 },
    note: { color: colors.textMuted, fontSize: 11.5, textAlign: 'center', marginTop: 12 },
  });
}

type FixtureCardProps = {
  fixture: Fixture;
  styles: FixtureStyles;
  colors: ThemeColors;
  columns: number;
  day: string;
  language: Language;
  userLocation: ReturnType<typeof useLiveUserLocation>['location'];
  onPress: (fixture: Fixture) => void;
};

const FixtureCard = memo(function FixtureCard({
  fixture,
  styles,
  colors,
  columns,
  day,
  language,
  userLocation,
  onPress,
}: FixtureCardProps) {
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
  return (
    <View style={[styles.fixtureCard, columns > 1 && styles.fixtureCardGrid]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={tx(
          `Open ${fixture.my_team_name} vs ${fixture.opponent_name}`,
          `${fixture.my_team_name} बनाम ${fixture.opponent_name} खोल्नुहोस्`,
        )}
        onPress={() => onPress(fixture)}
        style={({ pressed }) => [pressed && styles.pressed]}
      >
        <View style={styles.fixtureTop}>
          <Text style={styles.time}>
            {day === 'all' ? `${dayKey(fixture.starts_at)} · ` : ''}
            {timeLabel(fixture.starts_at)}
          </Text>
          <Text style={styles.formatText}>{fixture.format ?? ''}</Text>
          <View style={styles.spacer} />
          <Pill
            label={matchStatusLabel(fixture.status, tx)}
            variant={
              fixture.status === 'scheduled'
                ? 'info'
                : fixture.status === 'cancelled'
                  ? 'danger'
                  : 'muted'
            }
          />
        </View>
        <Text style={styles.teams} numberOfLines={2}>
          {fixture.my_team_name} {tx('vs', 'vs')} {fixture.opponent_name}
        </Text>
        <View style={styles.venueRow}>
          <Ionicons name="location-outline" size={13} color={colors.textMuted} />
          <Text style={styles.venue} numberOfLines={2}>
            {fixture.ground_name}
          </Text>
          <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
        </View>
      </Pressable>

      <GroundLocationActions
        groundName={fixture.ground_name}
        userLocation={userLocation}
        compact
        hideTitle
      />
    </View>
  );
});

export default function FixturesScreen() {
  const colors = useThemeColors();
  const params = useLocalSearchParams();
  const navigation = useAppNavigation();
  const router = useRouter();
  const { columns } = useResponsive();
  const { location: userLocation } = useLiveUserLocation(true);
  const { isOnline } = useNetworkStatus();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;

  const styles = useMemo(() => buildFixtureStyles(colors), [colors]);

  const [fixtures, setFixtures] = useState<Fixture[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [day, setDay] = useState<string>('all');
  const [search, setSearch] = useState('');

  const leagueId = params.id ? String(params.id) : null;

  const fetchFixtures = useCallback(
    async (isRefresh = false, forceFresh = false) => {
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setLoadError(null);
      if (!isSupabaseConfigured) {
        setFixtures([]);
        setLoadError(tx('Fixtures are temporarily unavailable. Please try again later.', 'खेल तालिका अस्थायी रूपमा अनुपलब्ध छन्। कृपया पछि फेरि प्रयास गर्नुहोस्।'));
        setLoading(false);
        setRefreshing(false);
        return;
      }
      try {
        if (leagueId) {
          // League-scoped view: fetch bounded matches first, then only their team names
          // (avoids an unbounded full-table scan of public.teams).
          const matchRes = await supabase
            .from('matches')
            .select('id, team_a, team_b, status, starts_at, ground_name, league_id')
            .eq('league_id', leagueId)
            .order('starts_at')
            .limit(200);
          if (matchRes.error) throw matchRes.error;
          const matchRows = (matchRes.data ?? []) as {
            id: string;
            team_a: string;
            team_b: string;
            status: string;
            starts_at: string;
            ground_name: string | null;
            league_id: string | null;
          }[];
          const teamIds = Array.from(
            new Set(
              matchRows
                .flatMap((m) => [m.team_a, m.team_b])
                .filter((id): id is string => Boolean(id)),
            ),
          );
          const nameById = new Map<string, string>();
          if (teamIds.length > 0) {
            const teamRes = await supabase
              .from('teams')
              .select('id, name')
              .in('id', teamIds);
            if (teamRes.error) throw teamRes.error;
            for (const t of (teamRes.data ?? []) as { id: string; name: string }[]) {
              nameById.set(t.id, t.name);
            }
          }
          const rows = matchRows.map((m) => ({
            match_id: m.id,
            status: m.status,
            starts_at: m.starts_at,
            ground_name: m.ground_name ?? '',
            format: null,
            my_team_name: nameById.get(m.team_a) ?? '—',
            opponent_name: nameById.get(m.team_b) ?? '—',
            league_id: m.league_id,
          }));
          rows.sort((a, b) => a.starts_at.localeCompare(b.starts_at));
          setFixtures(rows);
          setDay((prev) => {
            if (prev === 'all') return 'all';
            const available = new Set(rows.map((row) => dayKey(row.starts_at)));
            return available.has(prev) ? prev : 'all';
          });
        } else {
          const { data, error } = await cachedRpc('list_my_matches', {
            p_tab: 'upcoming',
            p_limit: 50,
            p_offset: 0,
          }, undefined, undefined, forceFresh);
          if (error) throw error;
          let rows = (data ?? []) as Fixture[];
          rows.sort((a, b) => a.starts_at.localeCompare(b.starts_at));
          setFixtures(rows);
          setDay((prev) => {
            if (prev === 'all') return 'all';
            const available = new Set(rows.map((row) => dayKey(row.starts_at)));
            return available.has(prev) ? prev : 'all';
          });
        }
      } catch (err) {
        setLoadError(friendlyError(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [leagueId],
  );

  useFocusEffect(
    useCallback(() => {
      void fetchFixtures(false, true);
    }, [fetchFixtures]),
  );

  const days = useMemo(
    () => Array.from(new Set(fixtures.map((row) => dayKey(row.starts_at)))),
    [fixtures],
  );

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return fixtures.filter((row) => {
      if (day !== 'all' && dayKey(row.starts_at) !== day) return false;
      if (!q) return true;
      return (
        row.my_team_name.toLowerCase().includes(q) ||
        row.opponent_name.toLowerCase().includes(q) ||
        row.ground_name.toLowerCase().includes(q) ||
        Boolean(row.format && row.format.toLowerCase().includes(q))
      );
    });
  }, [fixtures, day, search]);

  const handleOpenFixture = useCallback(
    (fixture: Fixture) => navigation.navigate('MatchDetails', { id: fixture.match_id }),
    [navigation],
  );

  const renderItem = useCallback(
    (fixture: Fixture) => (
      <FixtureCard
        fixture={fixture}
        styles={styles}
        colors={colors}
        columns={columns}
        day={day}
        language={language}
        userLocation={userLocation}
        onPress={handleOpenFixture}
      />
    ),
    [styles, colors, columns, day, language, userLocation, handleOpenFixture],
  );

  const keyOf = useCallback((fixture: Fixture) => fixture.match_id, []);

  const listHeader = (
    <View>
      <View style={styles.searchRow}>
        <Ionicons name="search-outline" size={16} color={colors.textMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder={tx('Search team, ground, or format...', 'टोली, मैदान वा ढाँचा खोज्नुहोस्...')}
          placeholderTextColor={colors.textPlaceholder}
          value={search}
          onChangeText={setSearch}
        />
        {search ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tx('Clear search', 'खोज खाली गर्नुहोस्')}
            hitSlop={8}
            style={styles.searchClear}
            onPress={() => setSearch('')}
          >
            <Ionicons name="close-circle" size={16} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dropdownRow}>
        <Select
          label={tx('Day', 'दिन')}
          placeholder={tx('All days', 'सबै दिन')}
          searchable
          style={styles.daySelect}
          value={day}
          options={[
            { value: 'all', label: `${tx('All', 'सबै')} (${fixtures.length})` },
            ...days.map((key) => ({ value: key, label: key })),
          ]}
          onChange={setDay}
        />
      </ScrollView>
    </View>
  );

  return (
    <Screen
      header={
        <View style={styles.header}>
          <IconButton
            variant="ghost"
            icon="chevron-back"
            accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')}
            onPress={navigation.goBack}
          />
          <View style={styles.headerTitleWrap}>
            <Text style={styles.headerTitle}>{leagueId ? tx('League Fixtures', 'लिग खेल तालिका') : tx('Fixtures', 'खेल तालिका')}</Text>
            <Text style={styles.headerSub}>{leagueId ? tx('All matches in this league, by day', 'यस लिगका सबै खेलहरू, दिनअनुसार') : tx("Your team's upcoming matches, by day", 'तपाईंको टोलीका आगामी खेलहरू, दिनअनुसार')}</Text>
          </View>
          {leagueId ? <View style={{ width: control.touchTargetMin }} /> : (
          <IconButton
            variant="ghost"
            icon="add-circle-outline"
            accessibilityLabel={tx('Publish new match', 'नयाँ खेल प्रकाशित गर्नुहोस्')}
            onPress={() => navigation.navigate('CreateMatch')}
          />
          )}
        </View>
      }
      scroll={false}
    >
      {!isOnline && fixtures.length ? (
        <View style={styles.offlineBar} accessibilityRole="alert">
          <Ionicons name="cloud-offline-outline" size={control.iconSm} color={colors.warning} />
          <Text style={styles.offlineText}>
            {tx('Offline — showing cached fixtures.', 'अफलाइन — भण्डारित खेल तालिका देखाइँदैछ।')}
          </Text>
        </View>
      ) : null}
      {leagueId ? (
        <View style={styles.backRow}>
          <Button
            label={tx('Back to Dashboard', 'ड्यासबोर्डमा फर्कनुहोस्')}
            variant="outline"
            size="sm"
            onPress={() => router.push({ pathname: '/tournamentdashboardscreen', params: { id: leagueId } })}
          />
        </View>
      ) : null}
      {loading ? (
        <View style={styles.container}>
          <Skeleton lines={4} />
        </View>
      ) : loadError ? (
        <ErrorState
          title={tx('Could not load fixtures', 'खेल तालिका लोड गर्न सकिएन')}
          message={loadError}
          onRetry={() => void fetchFixtures(false, true)}
        />
      ) : !fixtures.length ? (
        <EmptyState
          emoji="📅"
          title={tx('No upcoming fixtures', 'कुनै आगामी खेल तालिका छैन')}
          subtitle={leagueId
            ? tx('Fixtures have not been generated for this league yet.', 'यस लिगको खेल तालिका अझै बनाइएको छैन।')
            : tx('Publish a match or get one accepted to see it here.', 'यहाँ हेर्न खेल प्रकाशित गर्नुहोस् वा स्वीकार गराउनुहोस्।')}
          actions={leagueId ? undefined : (
            <Chip
              label={tx('Publish a match', 'खेल प्रकाशित गर्नुहोस्')}
              selected
              onPress={() => navigation.navigate('CreateMatch')}
            />
          )}
        />
      ) : (
        <VirtualizedList<Fixture>
          data={visible}
          loading={false}
          keyOf={keyOf}
          renderItem={renderItem}
          numColumns={columns}
          columnWrapperStyle={styles.columnRow}
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
          refreshing={refreshing}
          onRefresh={() => void fetchFixtures(true, true)}
          refreshTintColor={colors.accent}
          extraData={`${day}|${search}|${columns}`}
          ListHeaderComponent={listHeader}
          ListEmptyComponent={
            <EmptyState
              emoji="🔎"
              title={tx('No matching fixtures', 'मिल्दो खेल तालिका भेटिएन')}
              subtitle={tx('Try a different day filter or search query.', 'अर्को दिन फिल्टर वा खोज प्रयास गर्नुहोस्।')}
            />
          }
          ListFooterComponent={<Text style={styles.note}>{tx('Times are shown in your device timezone.', 'समय तपाईंको यन्त्रको समय क्षेत्रमा देखाइएको छ।')}</Text>}
        />
      )}
    </Screen>
  );
}

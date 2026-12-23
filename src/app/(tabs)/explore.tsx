import React, { useCallback, useEffect, useState, useMemo, memo } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View, type ViewStyle } from 'react-native';
import { listPerfProps } from '@/lib/list-perf';

import { useAppNavigation, type RouteKey } from '@/hooks/use-app-navigation';
import { layout, screenColumn, useResponsive } from '@/lib/responsive';
import { useThemeColors } from '@/theme/theme-context';
import { control, fontSize, radii, spacing, type ThemeColors } from '@/theme/colors';
import { EmptyState, ErrorState, ThemedBackground } from '@/components/ui';
import { isSupabaseConfigured } from '@/lib/supabase';
import {
  findNearestGrounds,
  findNearestMatches,
  findNearestTournaments,
  findNearestPlayers,
  getUserLocation,
  type NearbyResult,
} from '@/lib/nearby';
import { ListSkeleton } from '@/components/shimmer';
import { useLanguage } from '@/lib/i18n';

const CREATE_OPTIONS: { title: string; titleNe: string; subtitle: string; subtitleNe: string; icon: string; route: RouteKey }[] = [
  { title: 'Create Team', titleNe: 'टिम बनाउनुहोस्', subtitle: 'Start a new team', subtitleNe: 'नयाँ टिम सुरु गर्नुहोस्', icon: 'shield-outline', route: 'CreateTeam' },
  { title: 'Create Match', titleNe: 'म्याच बनाउनुहोस्', subtitle: 'Schedule a match', subtitleNe: 'म्याच तालिकाबद्ध गर्नुहोस्', icon: 'football-outline', route: 'CreateMatch' },
  { title: 'Create Tournament', titleNe: 'टुर्नामेन्ट बनाउनुहोस्', subtitle: 'Organize a tournament', subtitleNe: 'टुर्नामेन्ट आयोजना गर्नुहोस्', icon: 'trophy-outline', route: 'CreateTournament' },
  { title: 'Player Profile', titleNe: 'खेलाडी प्रोफाइल', subtitle: 'Build player profile', subtitleNe: 'खेलाडी प्रोफाइल बनाउनुहोस्', icon: 'shirt-outline', route: 'PlayerProfile' },
];

const DISCOVER_OPTIONS: { title: string; titleNe: string; subtitle: string; subtitleNe: string; icon: string; route: RouteKey }[] = [
  { title: 'Find Players', titleNe: 'खेलाडी खोज्नुहोस्', subtitle: 'Browse nearby players', subtitleNe: 'नजिकैका खेलाडी हेर्नुहोस्', icon: 'people-outline', route: 'PlayersDirectory' },
  { title: 'Find Teams', titleNe: 'टिम खोज्नुहोस्', subtitle: 'Discover teams', subtitleNe: 'टिम पत्ता लगाउनुहोस्', icon: 'people-circle-outline', route: 'FindTeam' },
  { title: 'Find Match', titleNe: 'म्याच खोज्नुहोस्', subtitle: 'Challenges & matches', subtitleNe: 'च्यालेन्ज र म्याचहरू', icon: 'calendar-outline', route: 'FindMatch' },
  { title: 'Find Tournament', titleNe: 'टुर्नामेन्ट खोज्नुहोस्', subtitle: 'Upcoming tournaments', subtitleNe: 'आगामी टुर्नामेन्टहरू', icon: 'trophy-outline', route: 'FindTournament' },
  { title: 'Find Venue', titleNe: 'भेन्यु खोज्नुहोस्', subtitle: 'Grounds & venues', subtitleNe: 'मैदान र भेन्युहरू', icon: 'location-outline', route: 'FindVenue' },
  { title: 'Ground GPS', titleNe: 'मैदान GPS', subtitle: 'Track & share grounds', subtitleNe: 'मैदान ट्र्याक र शेयर गर्नुहोस्', icon: 'navigate-outline', route: 'GroundLocations' },
  { title: 'Open Challenges', titleNe: 'खुला च्यालेन्ज', subtitle: 'Active challenges', subtitleNe: 'सक्रिय च्यालेन्जहरू', icon: 'flash-outline', route: 'OpenChallenges' },
  { title: 'Leaderboard', titleNe: 'लिडरबोर्ड', subtitle: 'Top players', subtitleNe: 'शीर्ष खेलाडीहरू', icon: 'bar-chart-outline', route: 'Leaderboard' },
  { title: 'Calendar', titleNe: 'पात्रो', subtitle: 'Upcoming events', subtitleNe: 'आगामी कार्यक्रमहरू', icon: 'calendar-number-outline', route: 'Calendar' },
];

const NEARBY_ERRORS_NE: Record<string, string> = {
  'Location-based discovery is temporarily unavailable.': 'लोकेसनमा आधारित खोज अहिलेका लागि उपलब्ध छैन।',
  'Could not load nearby players, matches & venues. Check your connection and location access.': 'नजिकैका खेलाडी, म्याच र भेन्यु ल्याउन सकिएन। आफ्नो इन्टरनेट जडान र लोकेसन अनुमति जाँच्नुहोस्।',
};

type ExploreListItem =
  | { kind: 'header'; key: string; title: string }
  | { kind: 'player'; key: string; item: NearbyResult<any> }
  | { kind: 'match'; key: string; item: NearbyResult<any> }
  | { kind: 'tournament'; key: string; item: NearbyResult<any> }
  | { kind: 'ground'; key: string; item: NearbyResult<any> };

type NearbyRowItem = Exclude<ExploreListItem, { kind: 'header' }>;

type NearbyRowProps = {
  row: NearbyRowItem;
  cardStyle: ViewStyle;
  colors: ThemeColors;
  navigate: (screen: RouteKey, params?: Record<string, string>) => void;
  tx: (english: string, nepali: string) => string;
};

/**
 * Memoized nearby-result row. Stable `cardStyle`/`navigate`/`tx`/`colors` props let
 * React.memo skip re-rendering every row when an unrelated row or the parent updates
 * (CONTRACTS §4). Keys come from the entity id in `nearbyList`, never the index.
 */
const NearbyRow = memo(function NearbyRow({ row, cardStyle, colors, navigate, tx }: NearbyRowProps) {
  if (row.kind === 'player') {
    const p = row.item;
    return (
      <TouchableOpacity
        style={cardStyle}
        onPress={() => navigate('SinglePlayerProfile', { id: p.data.id })}
        accessibilityRole="button"
        accessibilityLabel={tx(`Player profile of ${p.data.display_name}`, `${p.data.display_name} को खेलाडी प्रोफाइल`)}
      >
        <View style={styles.nearbyRow}>
          <View style={[styles.iconWrap, { backgroundColor: colors.cardSubtle }]}>
            <Ionicons name="person-outline" size={control.iconMd} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.nearbyName, { color: colors.cardText }]}>{p.data.display_name}</Text>
            <Text style={[styles.nearbyDist, { color: colors.mutedText }]}>{p.distanceLabel}</Text>
          </View>
          <Ionicons name="chevron-forward" size={control.iconSm} color={colors.mutedText} />
        </View>
      </TouchableOpacity>
    );
  }
  if (row.kind === 'match') {
    const m = row.item;
    return (
      <TouchableOpacity
        style={cardStyle}
        onPress={() => navigate('ChallengeDetail', { id: m.data.id })}
        accessibilityRole="button"
        accessibilityLabel={tx(`Match ${m.data.home_team_name} versus ${m.data.away_team_name}`, `${m.data.home_team_name} बनाम ${m.data.away_team_name} म्याच`)}
      >
        <View style={styles.nearbyRow}>
          <View style={[styles.iconWrap, { backgroundColor: colors.cardSubtle }]}>
            <Ionicons name="football-outline" size={control.iconMd} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.nearbyName, { color: colors.cardText }]}>{m.data.home_team_name} {tx('vs', 'बनाम')} {m.data.away_team_name}</Text>
            <Text style={[styles.nearbyDist, { color: colors.mutedText }]}>{m.distanceLabel}</Text>
          </View>
          <Ionicons name="chevron-forward" size={control.iconSm} color={colors.mutedText} />
        </View>
      </TouchableOpacity>
    );
  }
  if (row.kind === 'tournament') {
    const t = row.item;
    return (
      <TouchableOpacity
        style={cardStyle}
        onPress={() => navigate('TournamentDetails', { id: t.data.id })}
        accessibilityRole="button"
        accessibilityLabel={tx(`Tournament ${t.data.name}`, `${t.data.name} टुर्नामेन्ट`)}
      >
        <View style={styles.nearbyRow}>
          <View style={[styles.iconWrap, { backgroundColor: colors.cardSubtle }]}>
            <Ionicons name="trophy-outline" size={control.iconMd} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.nearbyName, { color: colors.cardText }]}>{t.data.name}</Text>
            <Text style={[styles.nearbyDist, { color: colors.mutedText }]}>{t.distanceLabel}</Text>
          </View>
          <Ionicons name="chevron-forward" size={control.iconSm} color={colors.mutedText} />
        </View>
      </TouchableOpacity>
    );
  }
  const g = row.item;
  return (
    <TouchableOpacity
      style={cardStyle}
      onPress={() => navigate('BookGround', { id: g.data.id })}
      accessibilityRole="button"
      accessibilityLabel={tx(`Book ground ${g.data.name}`, `${g.data.name} मैदान बुक गर्नुहोस्`)}
    >
      <View style={styles.nearbyRow}>
        <View style={[styles.iconWrap, { backgroundColor: colors.cardSubtle }]}>
          <Ionicons name="location-outline" size={control.iconMd} color={colors.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.nearbyName, { color: colors.cardText }]}>{g.data.name}</Text>
          <Text style={[styles.nearbyDist, { color: colors.mutedText }]}>{g.distanceLabel}</Text>
        </View>
        <Ionicons name="chevron-forward" size={control.iconSm} color={colors.mutedText} />
      </View>
    </TouchableOpacity>
  );
});

export default function ExploreScreen() {
  const navigation = useAppNavigation();
  const { width } = useResponsive();
  const tc = useThemeColors();
  const { language } = useLanguage();
  const tx = useCallback((english: string, nepali: string) => (language === 'ne' ? nepali : english), [language]);
  const columns = width < 380 ? 2 : width >= 700 ? 4 : 3;
  // Responsive grid width math is intentionally derived from the raw window width
  // (not Screen's fixed maxWidth) so the multi-column cards fill the shell.
  const availableWidth = Math.min(width, layout.contentMaxWidth) - spacing.md * 2;
  const cardWidth = (availableWidth - spacing.md * (columns - 1)) / columns;

  const [nearestGrounds, setNearestGrounds] = useState<NearbyResult<any>[]>([]);
  const [nearestMatches, setNearestMatches] = useState<NearbyResult<any>[]>([]);
  const [nearestTournaments, setNearestTournaments] = useState<NearbyResult<any>[]>([]);
  const [nearestPlayers, setNearestPlayers] = useState<NearbyResult<any>[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [nearbyError, setNearbyError] = useState<string | null>(null);

  // The nearby helpers in @/lib/nearby already route every call through the shared
  // query cache (queryWithCache) with the same TTL / single-flight / stale-while-
  // revalidate behaviour cachedRpc provides, and own the distance + sort + label
  // post-processing plus the `nearby:*` cache keys wired to invalidateGrounds.
  // Calling cachedRpc here directly would duplicate that logic and orphan those
  // invalidation keys, so the fetch stays on the cached read layer as-is.
  const loadNearby = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    if (!isSupabaseConfigured) {
      setNearbyError('Location-based discovery is temporarily unavailable.');
      setLoading(false);
      setRefreshing(false);
      return;
    }
    try {
      const loc = await getUserLocation();
      const [grounds, matches, tournaments, players] = await Promise.all([
        findNearestGrounds(loc.lat, loc.lon, 3),
        findNearestMatches(loc.lat, loc.lon, 3),
        findNearestTournaments(loc.lat, loc.lon, 3),
        findNearestPlayers(loc.lat, loc.lon, 3),
      ]);
      setNearestGrounds(grounds);
      setNearestMatches(matches);
      setNearestTournaments(tournaments);
      setNearestPlayers(players);
      setNearbyError(null);
    } catch {
      // The nearby section is optional; the Create/Discover grids still work.
      setNearbyError('Could not load nearby players, matches & venues. Check your connection and location access.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) void loadNearby(false);
    });
    return () => {
      active = false;
    };
  }, [loadNearby]);

  const solidCard = useMemo<ViewStyle>(() => ({
    backgroundColor: tc.cardBg,
    borderWidth: 1,
    borderColor: tc.border,
    borderRadius: radii.lg,
    padding: spacing.base,
    marginBottom: spacing.md,
    shadowColor: tc.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 3,
  }), [tc.cardBg, tc.border, tc.primary]);

  const nearbyList = useMemo<ExploreListItem[]>(() => {
    const out: ExploreListItem[] = [];
    if (nearestPlayers.length > 0) {
      out.push({ kind: 'header', key: 'h-players', title: tx('Nearest Players', 'नजिकका खेलाडीहरू') });
      nearestPlayers.forEach((item) => out.push({ kind: 'player', key: `p-${item.data.id}`, item }));
    }
    if (nearestMatches.length > 0) {
      out.push({ kind: 'header', key: 'h-matches', title: tx('Nearest Matches', 'नजिकका म्याचहरू') });
      nearestMatches.forEach((item) => out.push({ kind: 'match', key: `m-${item.data.id}`, item }));
    }
    if (nearestTournaments.length > 0) {
      out.push({ kind: 'header', key: 'h-tournaments', title: tx('Nearest Tournaments', 'नजिकका टुर्नामेन्टहरू') });
      nearestTournaments.forEach((item) => out.push({ kind: 'tournament', key: `t-${item.data.id}`, item }));
    }
    if (nearestGrounds.length > 0) {
      out.push({ kind: 'header', key: 'h-grounds', title: tx('Nearest Grounds', 'नजिकका मैदानहरू') });
      nearestGrounds.forEach((item) => out.push({ kind: 'ground', key: `g-${item.data.id}`, item }));
    }
    return out;
  }, [nearestPlayers, nearestMatches, nearestTournaments, nearestGrounds, tx]);

  const listHeader = useMemo(() => (
    <View>
      <Text style={[styles.title, { color: tc.cardText }]}>{tx('Discover', 'पत्ता लगाउनुहोस्')}</Text>
      <Text style={[styles.subtitle, { color: tc.mutedText }]}>{tx('Find players, teams, matches & venues near you.', 'आफ्नो नजिकैका खेलाडी, टिम, म्याच र भेन्यु खोज्नुहोस्।')}</Text>

      {/* Create Section */}
      <Text style={[styles.sectionTitle, { color: tc.textAccent }]}>{tx('Create', 'बनाउनुहोस्')}</Text>
      <View style={styles.gridRow}>
        {CREATE_OPTIONS.map((item) => (
          <TouchableOpacity
            key={item.title}
            style={[styles.card, { width: cardWidth, backgroundColor: tc.cardSubtle, borderColor: tc.border }, solidCard]}
            onPress={() => navigation.navigate(item.route)}
            accessibilityRole="button"
            accessibilityLabel={tx(`${item.title}: ${item.subtitle}`, `${item.titleNe}: ${item.subtitleNe}`)}
          >
            <View style={[styles.iconWrap, { backgroundColor: tc.cardSubtle }]}>
              <Ionicons name={item.icon as any} size={control.iconLg} color={tc.primary} />
            </View>
            <Text style={[styles.cardTitle, { color: tc.cardText }]}>{tx(item.title, item.titleNe)}</Text>
            <Text style={[styles.cardSubtitle, { color: tc.mutedText }]} numberOfLines={2}>{tx(item.subtitle, item.subtitleNe)}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Discover Section */}
      <Text style={[styles.sectionTitle, { color: tc.textAccent }]}>{tx('Discover', 'पत्ता लगाउनुहोस्')}</Text>
      <View style={styles.gridRow}>
        {DISCOVER_OPTIONS.map((item) => (
          <TouchableOpacity
            key={item.title}
            style={[styles.card, { width: cardWidth, backgroundColor: tc.cardSubtle, borderColor: tc.border }, solidCard]}
            onPress={() => navigation.navigate(item.route)}
            accessibilityRole="button"
            accessibilityLabel={tx(`${item.title}: ${item.subtitle}`, `${item.titleNe}: ${item.subtitleNe}`)}
          >
            <View style={[styles.iconWrap, { backgroundColor: tc.cardSubtle }]}>
              <Ionicons name={item.icon as any} size={control.iconLg} color={tc.primary} />
            </View>
            <Text style={[styles.cardTitle, { color: tc.cardText }]}>{tx(item.title, item.titleNe)}</Text>
            <Text style={[styles.cardSubtitle, { color: tc.mutedText }]} numberOfLines={2}>{tx(item.subtitle, item.subtitleNe)}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <Text style={[styles.sectionTitle, { color: tc.textAccent }]}>{tx('Nearby', 'नजिकै')}</Text>
    </View>
  ), [tc, cardWidth, solidCard, navigation, tx]);

  const renderRow = useCallback(({ item: row }: { item: ExploreListItem }) => {
    if (row.kind === 'header') {
      return <Text style={[styles.nearbyTitle, { color: tc.cardText }]}>{row.title}</Text>;
    }
    return (
      <NearbyRow
        row={row}
        cardStyle={solidCard}
        colors={tc}
        navigate={navigation.navigate}
        tx={tx}
      />
    );
  }, [tc, solidCard, navigation, tx]);

  return (
    <ThemedBackground>
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
        <FlatList
          data={loading || (nearbyError && nearbyList.length === 0) ? [] : nearbyList}
          keyExtractor={(row) => row.key}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.content, screenColumn]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadNearby(true)} tintColor={tc.primary} />}
          ListHeaderComponent={listHeader}
          ListEmptyComponent={
            loading ? (
              <ListSkeleton rows={3} />
            ) : nearbyError ? (
              <ErrorState
                title={tx('Nearby unavailable', 'नजिकै उपलब्ध छैन')}
                message={tx(nearbyError, NEARBY_ERRORS_NE[nearbyError] ?? nearbyError)}
                retryLabel={tx('Try again', 'फेरि प्रयास गर्नुहोस्')}
                onRetry={() => void loadNearby(true)}
              />
            ) : (
              <EmptyState
                emoji="📍"
                title={tx('Nothing nearby yet', 'नजिकै अहिले केही भेटिएन')}
                subtitle={tx(
                  'Pull down to refresh or browse players, teams, matches and grounds above.',
                  'रिफ्रेस गर्न तल तान्नुहोस् वा माथिबाट खेलाडी, टिम, म्याच र मैदान हेर्नुहोस्।',
                )}
              />
            )
          }
          {...listPerfProps}
          renderItem={renderRow}
        />
      </SafeAreaView>
    </ThemedBackground>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  // paddingBottom keeps clearance for the floating tab bar (intentional constant, no token).
  content: { paddingHorizontal: spacing.md, paddingTop: spacing.base, paddingBottom: 80 },
  title: { fontSize: fontSize.h1, fontWeight: 'bold' },
  subtitle: { fontSize: fontSize.note, marginTop: spacing.xs, marginBottom: spacing.base },
  sectionTitle: { fontSize: fontSize.h3, fontWeight: 'bold', marginTop: spacing.base, marginBottom: spacing.sm, textTransform: 'uppercase', letterSpacing: 1 },
  gridRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, marginBottom: spacing.md },
  card: { alignItems: 'center', justifyContent: 'center', padding: spacing.md, borderRadius: radii.lg, borderWidth: 1 },
  iconWrap: { width: control.touchTargetMin, height: control.touchTargetMin, borderRadius: control.touchTargetMin / 2, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontSize: fontSize.small, fontWeight: 'bold', textAlign: 'center', marginTop: spacing.xs },
  cardSubtitle: { fontSize: fontSize.label, marginTop: spacing.xs, textAlign: 'center' },
  nearbyTitle: { fontSize: fontSize.body, fontWeight: 'bold', marginTop: spacing.md, marginBottom: spacing.sm },
  nearbyRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  nearbyName: { fontSize: fontSize.note, fontWeight: 'bold' },
  nearbyDist: { fontSize: fontSize.caption, marginTop: spacing.xs },
});

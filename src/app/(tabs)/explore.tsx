import React, { useCallback, useEffect, useState, useMemo } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { FlatList, RefreshControl, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { listPerfProps } from '@/lib/list-perf';

import { useAppNavigation, type RouteKey } from '@/hooks/use-app-navigation';
import { layout, screenColumn, useResponsive } from '@/lib/responsive';
import { useThemeColors } from '@/theme/theme-context';
import { ErrorState, ThemedBackground } from '@/components/ui';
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

export default function ExploreScreen() {
  const navigation = useAppNavigation();
  const { width } = useResponsive();
  const tc = useThemeColors();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;
  const columns = width < 380 ? 2 : width >= 700 ? 4 : 3;
  const availableWidth = Math.min(width, layout.contentMaxWidth) - 24;
  const cardWidth = (availableWidth - 12 * (columns - 1)) / columns;

  const [nearestGrounds, setNearestGrounds] = useState<NearbyResult<any>[]>([]);
  const [nearestMatches, setNearestMatches] = useState<NearbyResult<any>[]>([]);
  const [nearestTournaments, setNearestTournaments] = useState<NearbyResult<any>[]>([]);
  const [nearestPlayers, setNearestPlayers] = useState<NearbyResult<any>[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [nearbyError, setNearbyError] = useState<string | null>(null);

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

  const solidCard = useMemo(() => ({
    backgroundColor: tc.cardBg,
    borderWidth: 1,
    borderColor: tc.border,
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    shadowColor: tc.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 3,
  }), [tc.cardBg, tc.border, tc.primary]);

  type ExploreListItem =
    | { kind: 'header'; key: string; title: string }
    | { kind: 'player'; key: string; item: NearbyResult<any> }
    | { kind: 'match'; key: string; item: NearbyResult<any> }
    | { kind: 'tournament'; key: string; item: NearbyResult<any> }
    | { kind: 'ground'; key: string; item: NearbyResult<any> };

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
  }, [nearestPlayers, nearestMatches, nearestTournaments, nearestGrounds, language]);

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
              <Ionicons name={item.icon as any} size={22} color={tc.primary} />
            </View>
            <Text style={[styles.cardTitle, { color: tc.cardText }]} numberOfLines={1}>{tx(item.title, item.titleNe)}</Text>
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
              <Ionicons name={item.icon as any} size={22} color={tc.primary} />
            </View>
            <Text style={[styles.cardTitle, { color: tc.cardText }]} numberOfLines={1}>{tx(item.title, item.titleNe)}</Text>
            <Text style={[styles.cardSubtitle, { color: tc.mutedText }]} numberOfLines={2}>{tx(item.subtitle, item.subtitleNe)}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <Text style={[styles.sectionTitle, { color: tc.textAccent }]}>{tx('Nearby', 'नजिकै')}</Text>
    </View>
  ), [tc, cardWidth, solidCard, navigation, language]);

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
            ) : null
          }
          {...listPerfProps}
          renderItem={({ item: row }) => {
            if (row.kind === 'header') {
              return <Text style={[styles.nearbyTitle, { color: tc.cardText }]}>{row.title}</Text>;
            }
            if (row.kind === 'player') {
              const p = row.item;
              return (
                <TouchableOpacity
                  style={solidCard}
                  onPress={() => navigation.navigate('SinglePlayerProfile', { id: p.data.id })}
                  accessibilityRole="button"
                  accessibilityLabel={tx(`Player profile of ${p.data.display_name}`, `${p.data.display_name} को खेलाडी प्रोफाइल`)}
                >
                  <View style={styles.nearbyRow}>
                    <View style={[styles.iconWrap, { backgroundColor: tc.cardSubtle }]}>
                      <Ionicons name="person-outline" size={18} color={tc.primary} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.nearbyName, { color: tc.cardText }]}>{p.data.display_name}</Text>
                      <Text style={[styles.nearbyDist, { color: tc.mutedText }]}>{p.distanceLabel}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={tc.mutedText} />
                  </View>
                </TouchableOpacity>
              );
            }
            if (row.kind === 'match') {
              const m = row.item;
              return (
                <TouchableOpacity
                  style={solidCard}
                  onPress={() => navigation.navigate('ChallengeDetail', { id: m.data.id })}
                  accessibilityRole="button"
                  accessibilityLabel={tx(`Match ${m.data.home_team_name} versus ${m.data.away_team_name}`, `${m.data.home_team_name} बनाम ${m.data.away_team_name} म्याच`)}
                >
                  <View style={styles.nearbyRow}>
                    <View style={[styles.iconWrap, { backgroundColor: tc.cardSubtle }]}>
                      <Ionicons name="football-outline" size={18} color={tc.primary} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.nearbyName, { color: tc.cardText }]}>{m.data.home_team_name} {tx('vs', 'बनाम')} {m.data.away_team_name}</Text>
                      <Text style={[styles.nearbyDist, { color: tc.mutedText }]}>{m.distanceLabel}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={tc.mutedText} />
                  </View>
                </TouchableOpacity>
              );
            }
            if (row.kind === 'tournament') {
              const t = row.item;
              return (
                <TouchableOpacity
                  style={solidCard}
                  onPress={() => navigation.navigate('TournamentDetails', { id: t.data.id })}
                  accessibilityRole="button"
                  accessibilityLabel={tx(`Tournament ${t.data.name}`, `${t.data.name} टुर्नामेन्ट`)}
                >
                  <View style={styles.nearbyRow}>
                    <View style={[styles.iconWrap, { backgroundColor: tc.cardSubtle }]}>
                      <Ionicons name="trophy-outline" size={18} color={tc.primary} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.nearbyName, { color: tc.cardText }]}>{t.data.name}</Text>
                      <Text style={[styles.nearbyDist, { color: tc.mutedText }]}>{t.distanceLabel}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={tc.mutedText} />
                  </View>
                </TouchableOpacity>
              );
            }
            const g = row.item;
            return (
              <TouchableOpacity
                style={solidCard}
                onPress={() => navigation.navigate('BookGround', { id: g.data.id })}
                accessibilityRole="button"
                accessibilityLabel={tx(`Book ground ${g.data.name}`, `${g.data.name} मैदान बुक गर्नुहोस्`)}
              >
                <View style={styles.nearbyRow}>
                  <View style={[styles.iconWrap, { backgroundColor: tc.cardSubtle }]}>
                    <Ionicons name="location-outline" size={18} color={tc.primary} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.nearbyName, { color: tc.cardText }]}>{g.data.name}</Text>
                    <Text style={[styles.nearbyDist, { color: tc.mutedText }]}>{g.distanceLabel}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={tc.mutedText} />
                </View>
              </TouchableOpacity>
            );
          }}
        />
      </SafeAreaView>
    </ThemedBackground>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingHorizontal: 12, paddingTop: 16, paddingBottom: 80 },
  title: { fontSize: 24, fontWeight: 'bold' },
  subtitle: { fontSize: 13, marginTop: 4, marginBottom: 18 },
  sectionTitle: { fontSize: 16, fontWeight: 'bold', marginTop: 16, marginBottom: 10, textTransform: 'uppercase', letterSpacing: 1 },
  gridRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 10 },
  card: { alignItems: 'center', justifyContent: 'center', padding: 12, borderRadius: 16, borderWidth: 1 },
  iconWrap: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontSize: 12, fontWeight: 'bold', textAlign: 'center', marginTop: 7 },
  cardSubtitle: { fontSize: 10, marginTop: 3, textAlign: 'center' },
  nearbyTitle: { fontSize: 14, fontWeight: 'bold', marginTop: 12, marginBottom: 8 },
  nearbyRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  nearbyName: { fontSize: 13, fontWeight: 'bold' },
  nearbyDist: { fontSize: 11, marginTop: 2 },
});

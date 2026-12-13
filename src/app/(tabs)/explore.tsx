import React, { useCallback, useEffect, useState, useMemo } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { RefreshControl, StyleSheet, Text, TouchableOpacity, View, ScrollView } from 'react-native';

import { useAppNavigation } from '@/hooks/use-app-navigation';
import { layout, screenColumn, useResponsive } from '@/lib/responsive';
import { useThemeColors } from '@/theme/theme-context';
import { ThemedBackground } from '@/components/ui';
import {
  findNearestGrounds,
  findNearestMatches,
  findNearestTournaments,
  findNearestPlayers,
  getUserLocation,
  type NearbyResult,
} from '@/lib/nearby';
import { ListSkeleton } from '@/components/shimmer';

const CREATE_OPTIONS = [
  { title: 'Create Team', subtitle: 'Start a new team', icon: 'shield-outline', route: 'CreateTeam' },
  { title: 'Create Match', subtitle: 'Schedule a match', icon: 'football-outline', route: 'CreateMatch' },
  { title: 'Create Tournament', subtitle: 'Organize a tournament', icon: 'trophy-outline', route: 'CreateTournament' },
  { title: 'Player Profile', subtitle: 'Build player profile', icon: 'shirt-outline', route: 'PlayerProfile' },
];

const DISCOVER_OPTIONS = [
  { title: 'Find Players', subtitle: 'Browse nearby players', icon: 'people-outline', route: 'PlayersDirectory' },
  { title: 'Find Teams', subtitle: 'Discover teams', icon: 'people-circle-outline', route: 'FindTeam' },
  { title: 'Find Match', subtitle: 'Challenges & matches', icon: 'calendar-outline', route: 'FindMatch' },
  { title: 'Find Tournament', subtitle: 'Upcoming tournaments', icon: 'trophy-outline', route: 'FindTournament' },
  { title: 'Find Venue', subtitle: 'Grounds & venues', icon: 'location-outline', route: 'FindVenue' },
  { title: 'Ground GPS', subtitle: 'Track & share grounds', icon: 'navigate-outline', route: 'GroundLocations' },
  { title: 'Open Challenges', subtitle: 'Active challenges', icon: 'flash-outline', route: 'OpenChallenges' },
  { title: 'Leaderboard', subtitle: 'Top players', icon: 'bar-chart-outline', route: 'Leaderboard' },
  { title: 'Calendar', subtitle: 'Upcoming events', icon: 'calendar-number-outline', route: 'Calendar' },
] as const;

export default function ExploreScreen() {
  const navigation = useAppNavigation();
  const { width } = useResponsive();
  const tc = useThemeColors();
  const columns = width < 380 ? 2 : width >= 700 ? 4 : 3;
  const availableWidth = Math.min(width, layout.contentMaxWidth) - 24;
  const cardWidth = (availableWidth - 12 * (columns - 1)) / columns;

  const [nearestGrounds, setNearestGrounds] = useState<NearbyResult<any>[]>([]);
  const [nearestMatches, setNearestMatches] = useState<NearbyResult<any>[]>([]);
  const [nearestTournaments, setNearestTournaments] = useState<NearbyResult<any>[]>([]);
  const [nearestPlayers, setNearestPlayers] = useState<NearbyResult<any>[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadNearby = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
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
    } catch {
      // The nearby section is optional; the rest of Discover still works.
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

  const glassCard = useMemo(() => ({
    backgroundColor: tc.glassBg,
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
  }), [tc.glassBg, tc.border, tc.primary]);

  return (
    <ThemedBackground>
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.content, screenColumn]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadNearby(true)} tintColor={tc.primary} />}
        >
        <Text style={[styles.title, { color: tc.cardText }]}>Discover</Text>
        <Text style={[styles.subtitle, { color: tc.mutedText }]}>Find players, teams, matches & venues near you.</Text>

        {/* Create Section */}
        <Text style={[styles.sectionTitle, { color: tc.textAccent }]}>Create</Text>
        <View style={styles.gridRow}>
          {CREATE_OPTIONS.map((item) => (
            <TouchableOpacity
              key={item.title}
              style={[styles.card, { width: cardWidth, backgroundColor: tc.glassSubtle, borderColor: tc.border }, glassCard]}
              onPress={() => navigation.navigate(item.route as any)}
              accessibilityRole="button"
              accessibilityLabel={`${item.title}: ${item.subtitle}`}
            >
              <View style={[styles.iconWrap, { backgroundColor: tc.glassSubtle }]}>
                <Ionicons name={item.icon as any} size={22} color={tc.primary} />
              </View>
              <Text style={[styles.cardTitle, { color: tc.cardText }]} numberOfLines={1}>{item.title}</Text>
              <Text style={[styles.cardSubtitle, { color: tc.mutedText }]} numberOfLines={2}>{item.subtitle}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Discover Section */}
        <Text style={[styles.sectionTitle, { color: tc.textAccent }]}>Discover</Text>
        <View style={styles.gridRow}>
          {DISCOVER_OPTIONS.map((item) => (
            <TouchableOpacity
              key={item.title}
              style={[styles.card, { width: cardWidth, backgroundColor: tc.glassSubtle, borderColor: tc.border }, glassCard]}
              onPress={() => navigation.navigate(item.route as any)}
              accessibilityRole="button"
              accessibilityLabel={`${item.title}: ${item.subtitle}`}
            >
              <View style={[styles.iconWrap, { backgroundColor: tc.glassSubtle }]}>
                <Ionicons name={item.icon as any} size={22} color={tc.primary} />
              </View>
              <Text style={[styles.cardTitle, { color: tc.cardText }]} numberOfLines={1}>{item.title}</Text>
              <Text style={[styles.cardSubtitle, { color: tc.mutedText }]} numberOfLines={2}>{item.subtitle}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Nearby Section */}
        <Text style={[styles.sectionTitle, { color: tc.textAccent }]}>Nearby</Text>
        {loading ? (
          <ListSkeleton rows={3} />
        ) : (
          <>
            {/* Nearest Players */}
            {nearestPlayers.length > 0 && (
              <View>
                <Text style={[styles.nearbyTitle, { color: tc.cardText }]}>Nearest Players</Text>
                {nearestPlayers.map((p) => (
                  <TouchableOpacity
                    key={p.data.id}
                    style={glassCard}
                    onPress={() => navigation.navigate('SinglePlayerProfile', { id: p.data.id })}
                    accessibilityRole="button"
                    accessibilityLabel={`Player profile of ${p.data.display_name}`}
                  >
                    <View style={styles.nearbyRow}>
                      <View style={[styles.iconWrap, { backgroundColor: tc.glassSubtle }]}>
                        <Ionicons name="person-outline" size={18} color={tc.primary} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.nearbyName, { color: tc.cardText }]}>{p.data.display_name}</Text>
                        <Text style={[styles.nearbyDist, { color: tc.mutedText }]}>{p.distanceLabel}</Text>
                      </View>
                      <Ionicons name="chevron-forward" size={18} color={tc.mutedText} />
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {/* Nearest Matches */}
            {nearestMatches.length > 0 && (
              <View>
                <Text style={[styles.nearbyTitle, { color: tc.cardText }]}>Nearest Matches</Text>
                {nearestMatches.map((m) => (
                  <TouchableOpacity
                    key={m.data.id}
                    style={glassCard}
                    onPress={() => navigation.navigate('ChallengeDetail', { id: m.data.id })}
                    accessibilityRole="button"
                    accessibilityLabel={`Match ${m.data.home_team_name} versus ${m.data.away_team_name}`}
                  >
                    <View style={styles.nearbyRow}>
                      <View style={[styles.iconWrap, { backgroundColor: tc.glassSubtle }]}>
                        <Ionicons name="football-outline" size={18} color={tc.primary} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.nearbyName, { color: tc.cardText }]}>{m.data.home_team_name} vs {m.data.away_team_name}</Text>
                        <Text style={[styles.nearbyDist, { color: tc.mutedText }]}>{m.distanceLabel}</Text>
                      </View>
                      <Ionicons name="chevron-forward" size={18} color={tc.mutedText} />
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {/* Nearest Tournaments */}
            {nearestTournaments.length > 0 && (
              <View>
                <Text style={[styles.nearbyTitle, { color: tc.cardText }]}>Nearest Tournaments</Text>
                {nearestTournaments.map((t) => (
                  <TouchableOpacity
                    key={t.data.id}
                    style={glassCard}
                    onPress={() => navigation.navigate('TournamentDetails', { id: t.data.id })}
                    accessibilityRole="button"
                    accessibilityLabel={`Tournament ${t.data.name}`}
                  >
                    <View style={styles.nearbyRow}>
                      <View style={[styles.iconWrap, { backgroundColor: tc.glassSubtle }]}>
                        <Ionicons name="trophy-outline" size={18} color={tc.primary} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.nearbyName, { color: tc.cardText }]}>{t.data.name}</Text>
                        <Text style={[styles.nearbyDist, { color: tc.mutedText }]}>{t.distanceLabel}</Text>
                      </View>
                      <Ionicons name="chevron-forward" size={18} color={tc.mutedText} />
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            )}

            {/* Nearest Grounds */}
            {nearestGrounds.length > 0 && (
              <View>
                <Text style={[styles.nearbyTitle, { color: tc.cardText }]}>Nearest Grounds</Text>
                {nearestGrounds.map((g) => (
                  <TouchableOpacity
                    key={g.data.id}
                    style={glassCard}
                    onPress={() => navigation.navigate('BookGround', { id: g.data.id })}
                    accessibilityRole="button"
                    accessibilityLabel={`Book ground ${g.data.name}`}
                  >
                    <View style={styles.nearbyRow}>
                      <View style={[styles.iconWrap, { backgroundColor: tc.glassSubtle }]}>
                        <Ionicons name="location-outline" size={18} color={tc.primary} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.nearbyName, { color: tc.cardText }]}>{g.data.name}</Text>
                        <Text style={[styles.nearbyDist, { color: tc.mutedText }]}>{g.distanceLabel}</Text>
                      </View>
                      <Ionicons name="chevron-forward" size={18} color={tc.mutedText} />
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </>
        )}
      </ScrollView>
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

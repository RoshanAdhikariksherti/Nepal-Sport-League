import React, { useCallback, useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Pressable,
  Modal,
  Alert,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { writeDiagnosticLog } from '@/lib/diagnostics';
import { useThemeColors } from '@/theme/theme-context';
import { createGlassCardStyle } from '@/theme/styles';
import { Button, Avatar, Screen, EmptyState } from '@/components/ui';
import {
  findNearestGrounds,
  findNearestMatches,
  findNearestTournaments,
  findNearestPlayers,
  getUserLocation,
  type NearbyResult,
} from '@/lib/nearby';
import { ListSkeleton } from '@/components/shimmer';
import { registerSessionCacheReset } from '@/lib/session-caches';
import { signOutAndRedirect } from '@/lib/sign-out';

const QUICK_ACTIONS = [
  { icon: 'people-outline' as const, label: 'Find players', route: 'PlayersDirectory' as const },
  { icon: 'shield-outline' as const, label: 'Find teams', route: 'FindTeam' as const },
  { icon: 'football-outline' as const, label: 'Find matches', route: 'FindMatch' as const },
  { icon: 'trophy-outline' as const, label: 'Tournaments', route: 'FindTournament' as const },
  { icon: 'time-outline' as const, label: 'Match history', route: 'MatchHistory' as const },
  { icon: 'mail-outline' as const, label: 'Invite friends', route: 'SendInvitation' as const },
];

type MatchRow = {
  id: string;
  home_team_name: string;
  away_team_name: string;
  sport_id: number;
  venue: string;
  format: string;
  level: string;
  date_time: string;
  fee: number | null;
};

type TeamRow = {
  id: string;
  name: string;
  sport_id: number;
  district: string;
  players_count: number;
  rating_avg: number | null;
  wins: number;
  draws: number;
  losses: number;
};

type TournamentRow = {
  id: string;
  name: string;
  sport_id: number;
  description: string | null;
  starts_on: string;
  status: string;
};

let homeCache: {
  user: { name: string; profileName?: string; district?: string } | null;
  matches: MatchRow[];
  teams: TeamRow[];
  tournaments: TournamentRow[];
  unreadCount: number;
  timestamp: number;
} | null = null;
const CACHE_TTL_MS = 60000;
// The cache holds the signed-in user's name, teams and unread count. Drop it on
// sign-out so the next account never renders the previous user's summary.
registerSessionCacheReset(() => { homeCache = null; });

export default function HomeScreen() {
  const navigation = useAppNavigation();
  const tc = useThemeColors();

  const [user, setUser] = useState<{ name: string; profileName?: string; district?: string } | null>(homeCache?.user ?? null);
  const [matches, setMatches] = useState<MatchRow[]>(homeCache?.matches ?? []);
  const [teams, setTeams] = useState<TeamRow[]>(homeCache?.teams ?? []);
  const [tournaments, setTournaments] = useState<TournamentRow[]>(homeCache?.tournaments ?? []);
  const [loading, setLoading] = useState(!homeCache);
  const [unreadCount, setUnreadCount] = useState(homeCache?.unreadCount ?? 0);
  const [drawerVisible, setDrawerVisible] = useState(false);

  // Nearby state
  const [nearestGrounds, setNearestGrounds] = useState<NearbyResult<any>[]>([]);
  const [nearestMatches, setNearestMatches] = useState<NearbyResult<any>[]>([]);
  const [nearestTournaments, setNearestTournaments] = useState<NearbyResult<any>[]>([]);
  const [nearestPlayers, setNearestPlayers] = useState<NearbyResult<any>[]>([]);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  // One request is enough to identify the user: getSession reads the locally
  // cached session, while auth.getUser() costs a network round-trip on every
  // focus. The independent reads below then run in parallel instead of the
  // previous seven-step sequential waterfall (7 round-trips became 2 waves).
  useFocusEffect(useCallback(() => {
    let active = true;

    if (!isSupabaseConfigured) {
      setLoading(false);
      return () => { active = false; };
    }

    const isFresh = homeCache != null && Date.now() - homeCache.timestamp < CACHE_TTL_MS;
    if (isFresh) {
      setLoading(false);
      return () => { active = false; };
    }
    if (!homeCache) setLoading(true);

    void (async () => {
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        const authUser = sessionData.session?.user;
        if (!authUser) {
          if (active) {
            setUser(null);
            setLoading(false);
          }
          return;
        }
        if (!active) return;

        const [profileResult, unreadResult, matchesResult, teamsResult, toursUpcoming, toursActive] = await Promise.all([
          supabase.from('profiles').select('display_name').eq('id', authUser.id).maybeSingle(),
          supabase.from('notifications').select('*', { count: 'exact', head: true }).eq('user_id', authUser.id).is('read_at', null),
          supabase.rpc('list_my_matches', { p_tab: 'upcoming', p_limit: 2, p_offset: 0 }),
          supabase.rpc('search_teams', { p_sport: null, p_sort: 'top', p_limit: 2, p_offset: 0 }),
          supabase.rpc('list_leagues', { p_sport: null, p_status: 'upcoming' }),
          supabase.rpc('list_leagues', { p_sport: null, p_status: 'active' }),
        ]);
        if (!active) return;

        const profile = profileResult.data;
        const resolvedName =
          profile?.display_name ||
          (authUser.user_metadata as any)?.display_name ||
          (authUser.user_metadata as any)?.full_name ||
          authUser.email?.split('@')[0] ||
          'Player';
        setUser({ name: resolvedName, profileName: profile?.display_name?.trim() || undefined, district: '' });
        setUnreadCount(unreadResult.count ?? 0);

        let mappedMatches: MatchRow[] = [];
        if (!matchesResult.error && matchesResult.data) {
          mappedMatches = (matchesResult.data as unknown as {
            match_id: string; my_team_name: string; opponent_name: string; sport_id: number;
            ground_name: string; format: string | null; status: string; starts_at: string;
          }[]).map((row) => ({
            id: row.match_id,
            home_team_name: row.my_team_name,
            away_team_name: row.opponent_name,
            sport_id: row.sport_id,
            venue: row.ground_name,
            format: row.format ?? 'Match',
            level: row.status,
            date_time: row.starts_at,
            fee: null,
          }));
          setMatches(mappedMatches);
        }

        const topRows = (teamsResult.data ?? []) as unknown as {
          id: string;
          name: string;
          sport_id: number;
          home_area: string;
          members: number;
          rating_avg: number | null;
        }[];
        const teamStatsById: Record<string, { won: number; draw: number; lost: number }> = {};
        if (topRows.length > 0) {
          const { data: teamStats } = await supabase
            .from('team_stats')
            .select('team_id, won, draw, lost')
            .in('team_id', topRows.map((team) => team.id));
          for (const stat of (teamStats ?? []) as unknown as { team_id: string; won: number; draw: number; lost: number }[]) {
            teamStatsById[stat.team_id] = stat;
          }
        }
        if (!active) return;

        let mappedTeams: TeamRow[] = [];
        if (topRows.length > 0) {
          mappedTeams = topRows.map((team) => ({
            id: team.id,
            name: team.name,
            sport_id: team.sport_id,
            district: team.home_area,
            players_count: team.members,
            rating_avg: team.rating_avg,
            wins: teamStatsById[team.id]?.won ?? 0,
            draws: teamStatsById[team.id]?.draw ?? 0,
            losses: teamStatsById[team.id]?.lost ?? 0,
          }));
          setTeams(mappedTeams);
        }

        const toursData =
          toursUpcoming.error || toursActive.error
            ? null
            : [...(toursUpcoming.data ?? []), ...(toursActive.data ?? [])]
                .filter((league: any) => league.starts_on != null && league.starts_on >= new Date().toISOString().slice(0, 10))
                .sort((a: any, b: any) => a.starts_on.localeCompare(b.starts_on))
                .slice(0, 3);

        if (toursData) setTournaments(toursData as unknown as TournamentRow[]);

        homeCache = {
          user: { name: resolvedName, profileName: profile?.display_name?.trim() || undefined, district: '' },
          matches: mappedMatches,
          teams: mappedTeams,
          tournaments: (toursData as unknown as TournamentRow[]) || [],
          unreadCount: unreadResult.count ?? 0,
          timestamp: Date.now(),
        };
      } catch (err) {
        if (active) void writeDiagnosticLog('home.fetch', err);
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => { active = false; };
  }, []));

  // Nearby items are best-effort: a failure leaves the section empty instead of
  // surfacing an error, and no state is written after the screen unmounts.
  useEffect(() => {
    let active = true;
    void (async () => {
      const loc = await getUserLocation();
      const [grounds, nMatches, tournaments, players] = await Promise.all([
        findNearestGrounds(loc.lat, loc.lon, 3),
        findNearestMatches(loc.lat, loc.lon, 3),
        findNearestTournaments(loc.lat, loc.lon, 3),
        findNearestPlayers(loc.lat, loc.lon, 3),
      ]);
      if (!active) return;
      setNearestGrounds(grounds);
      setNearestMatches(nMatches);
      setNearestTournaments(tournaments);
      setNearestPlayers(players);
    })().catch(() => { /* nearby is optional */ });
    return () => { active = false; };
  }, []);

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    return date.toLocaleDateString('en-NP', { weekday: 'short', day: 'numeric', month: 'short' });
  };

  const formatTime = (dateStr: string) => {
    return new Date(dateStr).toLocaleTimeString('en-NP', { hour: '2-digit', minute: '2-digit' });
  };

  const glassCard = useMemo(() => createGlassCardStyle(tc), [tc]);

  if (loading) {
    return (
      <Screen header={<View style={styles.header}><Text style={{ color: tc.cardText }}>Home</Text></View>}>
        <ListSkeleton rows={5} />
      </Screen>
    );
  }

  return (
    <Screen
      header={
        <View style={[styles.header, { backgroundColor: tc.glassBg }]}>
          <TouchableOpacity
            style={[styles.iconBtn, { backgroundColor: tc.glassSubtle, borderColor: tc.border }]}
            onPress={() => setDrawerVisible(true)}
            accessibilityRole="button"
            accessibilityLabel="Open navigation menu"
          >
            <Ionicons name="menu-outline" size={21} color={tc.cardText} />
          </TouchableOpacity>

          

          <View style={{ flex: 1 }} />
          <View style={styles.iconRow}>
            <TouchableOpacity
              style={[styles.iconBtn, { backgroundColor: tc.glassSubtle, borderColor: tc.border }]}
              onPress={() => navigation.navigate('SearchFilters')}
              accessibilityRole="button"
              accessibilityLabel="Search players, teams, and matches"
            >
              <Ionicons name="search-outline" size={20} color={tc.cardText} />
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.iconBtn, { backgroundColor: tc.glassSubtle, borderColor: tc.border }]}
              onPress={() => navigation.navigate('AppNotifications')}
              accessibilityRole="button"
              accessibilityLabel="Notifications"
            >
              <Ionicons name="notifications-outline" size={20} color={tc.cardText} />
              {unreadCount > 0 && (
                <View style={[styles.badge, { backgroundColor: tc.primary }]}>
                  <Text style={styles.badgeText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
                </View>
              )}
            </TouchableOpacity>
          </View>
        </View>
      }
    >
      <Modal
        visible={drawerVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setDrawerVisible(false)}
      >
        <View style={styles.drawerOverlay}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setDrawerVisible(false)}
            accessibilityRole="button"
            accessibilityLabel="Close navigation menu"
          />
          <View style={[styles.drawerPanel, { backgroundColor: tc.background, borderColor: tc.border }]}>
            <View style={[styles.drawerHeader, { borderBottomColor: tc.border }]}>
              <View style={[styles.drawerMark, { backgroundColor: tc.primary }]}>
                <Ionicons name="football" size={20} color={tc.onPrimary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.drawerSubtitle, { color: tc.mutedText }]}>WELCOME BACK</Text>
                <Text style={[styles.drawerTitle, { color: tc.cardText }]} numberOfLines={1}>
                  {user?.profileName || user?.name?.trim().split(/\s+/)[0] || 'Player'}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setDrawerVisible(false)}
                accessibilityRole="button"
                accessibilityLabel="Close navigation menu"
                style={styles.drawerClose}
              >
                <Ionicons name="close" size={22} color={tc.mutedText} />
              </TouchableOpacity>
            </View>
            <Text style={[styles.drawerSection, { color: tc.mutedText }]}>MY ACTIVITY</Text>
            {[
              { label: 'Tournament Bracket', route: 'LeagueList', icon: 'git-branch-outline', params: { view: 'bracket' } },
              { label: 'Leaderboard', route: 'Leaderboard', icon: 'podium-outline', params: undefined },
              { label: 'My Matches', route: 'MyMatches', icon: 'calendar-outline', params: undefined },
              { label: 'My Teams', route: 'MyTeams', icon: 'people-outline', params: undefined },
              { label: 'Calendar', route: 'Calendar', icon: 'today-outline', params: undefined },
              { label: 'Live Scores', route: 'LiveScores', icon: 'radio-outline', params: undefined },
            ].map((item) => (
              <TouchableOpacity
                key={item.route}
                style={[styles.drawerLink, { backgroundColor: tc.glassSubtle, marginBottom: 8 }]}
                onPress={() => {
                  setDrawerVisible(false);
                  navigation.navigate(item.route as Parameters<typeof navigation.navigate>[0], item.params);
                }}
                accessibilityRole="button"
                accessibilityLabel={item.label}
              >
                <Ionicons name={item.icon as any} size={20} color={tc.primary} />
                <Text style={[styles.drawerLinkText, { color: tc.cardText }]}>{item.label}</Text>
                <Ionicons name="chevron-forward" size={18} color={tc.mutedText} />
              </TouchableOpacity>
            ))}
            <TouchableOpacity
              style={[styles.drawerLink, { backgroundColor: tc.glassSubtle, marginTop: 20 }]}
              onPress={() => Alert.alert(
                'Log out?',
                'You will need to sign in again to use your account.',
                [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Log out',
                    style: 'destructive',
                    onPress: () => {
                      setDrawerVisible(false);
                      void signOutAndRedirect();
                    },
                  },
                ],
              )}
              accessibilityRole="button"
              accessibilityLabel="Log out"
            >
              <Ionicons name="log-out-outline" size={20} color={tc.danger} />
              <Text style={[styles.drawerLinkText, { color: tc.danger }]}>Log out</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>


      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 80 }}>
        {/* Hero Section */}
        <View style={[styles.hero, { backgroundColor: tc.glassBg, borderColor: tc.border }]}>
          <Text style={[styles.heroEyebrow, { color: tc.textAccent }]}>
            {greeting}, {user?.name?.split(' ')[0] || 'Player'}
          </Text>
          <Text style={[styles.heroTitle, { color: tc.cardText }]}>
            Where are we playing this Saturday?
          </Text>
          <Text style={[styles.heroSubtitle, { color: tc.mutedText }]}>
            Discover matches, teams and grounds around Nepal.
          </Text>
          <View style={styles.heroActions}>
            <Button label="Find a match" variant="primary" size="sm" onPress={() => navigation.navigate('FindMatch')} />
            <Button label="Build a team" variant="outline" size="sm" onPress={() => navigation.navigate('CreateTeam')} />
          </View>
        </View>

        {/* Quick Actions */}
        <View style={[styles.quickGrid, { gap: 9 }]}>
          {QUICK_ACTIONS.map((action) => (
            <TouchableOpacity
              key={action.route}
              style={[styles.quickTile, { backgroundColor: tc.glassSubtle, borderColor: tc.border, borderRadius: 12 }]}
              onPress={() => navigation.navigate(action.route)}
              accessibilityRole="button"
              accessibilityLabel={action.label}
            >
              <Ionicons name={action.icon} size={24} color={tc.primary} />
              <Text style={[styles.quickLabel, { color: tc.cardText }]}>{action.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Nearby Section */}
        <Text style={[styles.sectionHeader, { color: tc.textAccent }]}>Nearby</Text>
        <>
          {/* Nearest Players */}
          {nearestPlayers.length > 0 && (
            <View>
              <Text style={[styles.subSection, { color: tc.cardText }]}>Nearest Players</Text>
              {nearestPlayers.map((p) => (
                <TouchableOpacity
                  key={p.data.id}
                  style={[styles.nearbyCard, glassCard]}
                  onPress={() => navigation.navigate('SinglePlayerProfile', { id: p.data.id })}
                  accessibilityRole="button"
                  accessibilityLabel={`Player profile of ${p.data.display_name}`}
                >
                  <Avatar name={p.data.display_name} size="md" />
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={[styles.nearbyName, { color: tc.cardText }]}>{p.data.display_name}</Text>
                    <Text style={[styles.nearbyDist, { color: tc.mutedText }]}>{p.distanceLabel}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={tc.mutedText} />
                </TouchableOpacity>
              ))}
            </View>
          )}

          {/* Nearest Matches */}
          {nearestMatches.length > 0 && (
            <View>
              <Text style={[styles.subSection, { color: tc.cardText }]}>Nearest Matches</Text>
              {nearestMatches.map((m) => (
                <TouchableOpacity
                  key={m.data.id}
                  style={[styles.nearbyCard, glassCard]}
                  onPress={() => navigation.navigate('ChallengeDetail', { id: m.data.id })}
                  accessibilityRole="button"
                  accessibilityLabel={`Match ${m.data.home_team_name} versus ${m.data.away_team_name}`}
                >
                  <View style={[styles.iconTile, { backgroundColor: tc.glassSubtle }]}>
                    <Ionicons name="football-outline" size={20} color={tc.primary} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={[styles.nearbyName, { color: tc.cardText }]}>{m.data.home_team_name} vs {m.data.away_team_name}</Text>
                    <Text style={[styles.nearbyDist, { color: tc.mutedText }]}>{m.distanceLabel} - {m.data.venue}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={tc.mutedText} />
                </TouchableOpacity>
              ))}
            </View>
          )}

          {/* Nearest Tournaments */}
          {nearestTournaments.length > 0 && (
            <View>
              <Text style={[styles.subSection, { color: tc.cardText }]}>Nearest Tournaments</Text>
              {nearestTournaments.map((t) => (
                <TouchableOpacity
                  key={t.data.id}
                  style={[styles.nearbyCard, glassCard]}
                  onPress={() => navigation.navigate('TournamentDetails', { id: t.data.id })}
                  accessibilityRole="button"
                  accessibilityLabel={`Tournament ${t.data.name}`}
                >
                  <View style={[styles.iconTile, { backgroundColor: tc.glassSubtle }]}>
                    <Ionicons name="trophy-outline" size={20} color={tc.primary} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={[styles.nearbyName, { color: tc.cardText }]}>{t.data.name}</Text>
                    <Text style={[styles.nearbyDist, { color: tc.mutedText }]}>{t.distanceLabel}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={tc.mutedText} />
                </TouchableOpacity>
              ))}
            </View>
          )}

          {/* Nearest Grounds */}
          {nearestGrounds.length > 0 && (
            <View>
              <Text style={[styles.subSection, { color: tc.cardText }]}>Nearest Grounds</Text>
              {nearestGrounds.map((g) => (
                <TouchableOpacity
                  key={g.data.id}
                  style={[styles.nearbyCard, glassCard]}
                  onPress={() => navigation.navigate('BookGround', { id: g.data.id })}
                  accessibilityRole="button"
                  accessibilityLabel={`Book ground ${g.data.name}`}
                >
                  <View style={[styles.iconTile, { backgroundColor: tc.glassSubtle }]}>
                    <Ionicons name="location-outline" size={20} color={tc.primary} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={[styles.nearbyName, { color: tc.cardText }]}>{g.data.name}</Text>
                    <Text style={[styles.nearbyDist, { color: tc.mutedText }]}>{g.distanceLabel}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={tc.mutedText} />
                </TouchableOpacity>
              ))}
            </View>
          )}
        </>

        {/* Your Next Matches */}
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionHeader, { color: tc.cardText }]}>Your next matches</Text>
          <TouchableOpacity
            onPress={() => navigation.navigate('MyMatches')}
            accessibilityRole="button"
            accessibilityLabel="See all your matches"
          >
            <Text style={[styles.seeMore, { color: tc.textAccent }]}>See all</Text>
          </TouchableOpacity>
        </View>
        {matches.length > 0 ? (
          matches.map((match) => (
            <TouchableOpacity
              key={match.id}
              style={[styles.matchCard, glassCard]}
              onPress={() => navigation.navigate('MatchDetails', { id: match.id })}
              accessibilityRole="button"
              accessibilityLabel={`Match ${match.home_team_name} versus ${match.away_team_name}`}
            >
              <View style={styles.matchIconRow}>
                <View style={[styles.iconTile, { backgroundColor: tc.glassSubtle }]}>
                  <Ionicons name="football" size={20} color={tc.primary} />
                </View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={[styles.matchTitle, { color: tc.cardText }]} numberOfLines={1}>
                    {match.home_team_name} vs {match.away_team_name}
                  </Text>
                  <Text style={[styles.matchDesc, { color: tc.mutedText }]} numberOfLines={1}>
                    {match.venue} - {match.format}
                  </Text>
                  <Text style={[styles.matchMeta, { color: tc.mutedText }]} numberOfLines={1}>
                    {formatDate(match.date_time)} - {formatTime(match.date_time)}
                  </Text>
                </View>
              </View>
            </TouchableOpacity>
          ))
        ) : (
          <EmptyState emoji="⚽" title="No upcoming matches" subtitle="Publish a match and your fixtures appear here." />
        )}

        {/* Open Tournaments */}
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionHeader, { color: tc.cardText }]}>Open tournaments</Text>
          <TouchableOpacity
            onPress={() => navigation.navigate('FindTournament')}
            accessibilityRole="button"
            accessibilityLabel="See all tournaments"
          >
            <Text style={[styles.seeMore, { color: tc.textAccent }]}>See all</Text>
          </TouchableOpacity>
        </View>
        {tournaments.length > 0 ? (
          tournaments.map((tour) => (
            <TouchableOpacity
              key={tour.id}
              style={[styles.tourCard, glassCard]}
              onPress={() => navigation.navigate('TournamentDetails', { id: tour.id })}
              accessibilityRole="button"
              accessibilityLabel={`Tournament ${tour.name}`}
            >
              <View style={[styles.iconTile, { backgroundColor: tc.glassSubtle }]}>
                <Ionicons name="trophy" size={20} color={tc.primary} />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={[styles.tourTitle, { color: tc.cardText }]} numberOfLines={2}>{tour.name}</Text>
                <Text style={[styles.tourDesc, { color: tc.mutedText }]} numberOfLines={1}>{tour.description || 'Open league tournament'}</Text>
                <Text style={[styles.tourMeta, { color: tc.mutedText }]} numberOfLines={1}>{tour.status === 'active' ? 'In progress' : 'Registration open'}</Text>
                <Text style={[styles.startsText, { color: tc.textAccent }]}>Starts {formatDate(tour.starts_on)}</Text>
              </View>
            </TouchableOpacity>
          ))
        ) : (
          <EmptyState emoji="🏆" title="No tournaments" subtitle="Check back soon." />
        )}

        {/* Teams Recruiting */}
        <View style={styles.sectionHeaderRow}>
          <Text style={[styles.sectionHeader, { color: tc.cardText }]}>Teams recruiting</Text>
          <TouchableOpacity
            onPress={() => navigation.navigate('FindTeam')}
            accessibilityRole="button"
            accessibilityLabel="See all recruiting teams"
          >
            <Text style={[styles.seeMore, { color: tc.textAccent }]}>See all</Text>
          </TouchableOpacity>
        </View>
        {teams.length > 0 ? (
          teams.map((team) => (
            <TouchableOpacity
              key={team.id}
              style={[styles.teamCard, glassCard]}
              onPress={() => navigation.navigate('TeamProfileDetail', { id: team.id })}
              accessibilityRole="button"
              accessibilityLabel={`Team ${team.name}`}
            >
              <Avatar name={team.name} size="md" sport />
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={[styles.teamTitle, { color: tc.cardText }]} numberOfLines={1}>{team.name}</Text>
                <Text style={[styles.teamDesc, { color: tc.mutedText }]} numberOfLines={1}>{team.district} - {team.players_count} players</Text>
                <Text style={[styles.teamMeta, { color: tc.mutedText }]}>{team.wins}W {team.draws}D {team.losses}L</Text>
              </View>
            </TouchableOpacity>
          ))
        ) : (
          <EmptyState emoji="🛡️" title="No teams yet" subtitle="Be the first to register a team." />
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12 },
  drawerOverlay: { flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.48)' },
  drawerPanel: { width: '82%', maxWidth: 340, height: '100%', paddingTop: 52, paddingHorizontal: 20, borderRightWidth: 1 },
  drawerHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 22, borderBottomWidth: StyleSheet.hairlineWidth },
  drawerMark: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  drawerTitle: { fontSize: 15, fontWeight: '800', letterSpacing: -0.2 },
  drawerSubtitle: { fontSize: 9, fontWeight: '800', letterSpacing: 1.8, marginTop: 4 },
  drawerClose: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  drawerSection: { fontSize: 10, fontWeight: '800', letterSpacing: 1.4, marginTop: 28, marginBottom: 10 },
  drawerLink: { minHeight: 52, borderRadius: 12, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 12 },
  drawerLinkText: { flex: 1, fontSize: 14, fontWeight: '700' },
  iconRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: 12 },
  iconBtn: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, justifyContent: 'center', alignItems: 'center', position: 'relative' },
  badge: { position: 'absolute', top: -3, right: -3, minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 3, justifyContent: 'center', alignItems: 'center' },
  badgeText: { color: '#ffffff', fontSize: 9, fontWeight: '800' },
  hero: { padding: 20, marginHorizontal: 16, marginBottom: 16, borderRadius: 22, borderWidth: 1 },
  heroEyebrow: { fontSize: 10, fontWeight: '800', letterSpacing: 1.6, textTransform: 'uppercase' },
  heroTitle: { fontSize: 22, fontWeight: '800', marginTop: 8, marginBottom: 6, letterSpacing: -0.5 },
  heroSubtitle: { fontSize: 13, lineHeight: 18 },
  heroActions: { flexDirection: 'row', gap: 8, marginTop: 14 },
  quickGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: 16, marginBottom: 20 },
  quickTile: { width: '48%', alignItems: 'center', gap: 6, padding: 14, borderWidth: 1 },
  quickLabel: { fontSize: 11.5, textAlign: 'center', fontWeight: 'bold' },
  sectionHeader: { fontSize: 16, fontWeight: 'bold' },
  sectionHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, marginBottom: 12, marginTop: 16 },
  seeMore: { fontSize: 12, fontWeight: '600' },
  subSection: { fontSize: 14, fontWeight: 'bold', paddingHorizontal: 16, marginBottom: 8, marginTop: 8 },
  nearbyCard: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, marginBottom: 8, marginHorizontal: 16 },
  nearbyName: { fontSize: 13, fontWeight: 'bold' },
  nearbyDist: { fontSize: 11, marginTop: 2 },
  matchCard: { paddingHorizontal: 16, paddingVertical: 13, marginBottom: 14, marginHorizontal: 16 },
  matchIconRow: { flexDirection: 'row', alignItems: 'flex-start' },
  iconTile: { width: 42, height: 42, borderRadius: 12, justifyContent: 'center', alignItems: 'center', flexShrink: 0 },
  matchTitle: { fontSize: 13, fontWeight: 'bold' },
  matchDesc: { fontSize: 11.5, marginTop: 3 },
  matchMeta: { fontSize: 10.5, marginTop: 3 },
  teamCard: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 13, marginBottom: 14, marginHorizontal: 16 },
  teamTitle: { fontSize: 13, fontWeight: 'bold' },
  teamDesc: { fontSize: 11.5, marginTop: 3 },
  teamMeta: { fontSize: 10.5, marginTop: 3 },
  tourCard: { flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: 16, paddingVertical: 13, marginBottom: 14, marginHorizontal: 16 },
  tourTitle: { fontSize: 13, fontWeight: 'bold' },
  tourDesc: { fontSize: 11.5, marginTop: 3 },
  tourMeta: { fontSize: 10.5, marginTop: 3 },
  startsText: { fontSize: 10, fontWeight: '600', marginTop: 8 },
  fab: { position: 'absolute', bottom: 24, right: 16, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, gap: 6, elevation: 4, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.3, shadowRadius: 4 },
  fabText: { fontWeight: 'bold', fontSize: 13 },
});

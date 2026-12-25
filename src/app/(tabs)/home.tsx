import React, { useCallback, useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Pressable,
  Modal,
  RefreshControl,
} from 'react-native';
import { listPerfProps } from '@/lib/list-perf';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { writeDiagnosticLog } from '@/lib/diagnostics';
import { useThemeColors } from '@/theme/theme-context';
import { createCardStyle } from '@/theme/styles';
import { Button, Avatar, Screen, EmptyState, ErrorState, showConfirm } from '@/components/ui';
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
import { useLanguage } from '@/lib/i18n';

const QUICK_ACTIONS = [
  { icon: 'people-outline' as const, label: 'Find players', labelNe: 'खेलाडी खोज्नुहोस्', route: 'PlayersDirectory' as const },
  { icon: 'shield-outline' as const, label: 'Find teams', labelNe: 'टोली खोज्नुहोस्', route: 'FindTeam' as const },
  { icon: 'football-outline' as const, label: 'Find matches', labelNe: 'खेल खोज्नुहोस्', route: 'FindMatch' as const },
  { icon: 'trophy-outline' as const, label: 'Tournaments', labelNe: 'टुर्नामेन्तहरू', route: 'FindTournament' as const },
  { icon: 'time-outline' as const, label: 'Match history', labelNe: 'खेल इतिहास', route: 'MatchHistory' as const },
  { icon: 'mail-outline' as const, label: 'Invite friends', labelNe: 'साथी बोलाउनुहोस्', route: 'SendInvitation' as const },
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
  const { language } = useLanguage();
  const tx = useCallback((english: string, nepali: string) => (language === 'ne' ? nepali : english), [language]);

  const [user, setUser] = useState<{ name: string; profileName?: string; district?: string } | null>(homeCache?.user ?? null);
  const [matches, setMatches] = useState<MatchRow[]>(homeCache?.matches ?? []);
  const [teams, setTeams] = useState<TeamRow[]>(homeCache?.teams ?? []);
  const [tournaments, setTournaments] = useState<TournamentRow[]>(homeCache?.tournaments ?? []);
  const [loading, setLoading] = useState(!homeCache);
  const [refreshing, setRefreshing] = useState(false);
  const [unreadCount, setUnreadCount] = useState(homeCache?.unreadCount ?? 0);
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [homeError, setHomeError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  // Nearby state
  const [nearestGrounds, setNearestGrounds] = useState<NearbyResult<any>[]>([]);
  const [nearestMatches, setNearestMatches] = useState<NearbyResult<any>[]>([]);
  const [nearestTournaments, setNearestTournaments] = useState<NearbyResult<any>[]>([]);
  const [nearestPlayers, setNearestPlayers] = useState<NearbyResult<any>[]>([]);

  const hour = new Date().getHours();
  const greeting = hour < 12 ? tx('Good morning', 'शुभ प्रभात') : hour < 17 ? tx('Good afternoon', 'शुभ दिउँसो') : tx('Good evening', 'शुभ साँझ');

  // One request is enough to identify the user: getSession reads the locally
  // cached session, while auth.getUser() costs a network round-trip on every
  // focus. The independent reads below then run in parallel instead of the
  // previous seven-step sequential waterfall (7 round-trips became 2 waves).
  useFocusEffect(useCallback(() => {
    let active = true;
    void reloadKey;

    if (!isSupabaseConfigured) {
      setHomeError(tx('Offline or not connected. Pull to refresh when you are back online.', 'अफलाइन वा जडान छैन। अनलाइन फर्केपछि रिफ्रेस गर्नुहोस्।'));
      setLoading(false);

  return () => { active = false; };
    }

    const isFresh = homeCache != null && Date.now() - homeCache.timestamp < CACHE_TTL_MS;
    if (isFresh) {
      setLoading(false);
      // Even while main dashboard cards are cached, keep the notification bell badge live on focus.
      void (async () => {
        try {
          const { data: sessionData } = await supabase.auth.getSession();
          const authUser = sessionData.session?.user;
          if (!authUser || !active) return;
          const { count } = await supabase
            .from('notifications')
            .select('*', { count: 'exact', head: true })
            .eq('user_id', authUser.id)
            .is('read_at', null);
          if (active && typeof count === 'number') {
            setUnreadCount(count);
            if (homeCache) homeCache.unreadCount = count;
          }
        } catch {
          // Best-effort badge refresh.
        }
      })();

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
            setUnreadCount(0);
            setMatches([]);
            setLoading(false);
            setRefreshing(false);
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
        const nextUnread = typeof unreadResult.count === 'number' ? unreadResult.count : 0;
        setUnreadCount(nextUnread);

        let mappedMatches: MatchRow[] = homeCache?.matches ?? [];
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

        const topRows = !teamsResult.error
          ? ((teamsResult.data ?? []) as unknown as {
              id: string;
              name: string;
              sport_id: number;
              home_area: string;
              members: number;
              rating_avg: number | null;
            }[])
          : [];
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

        let mappedTeams: TeamRow[] = homeCache?.teams ?? [];
        if (!teamsResult.error) {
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

        const today = new Date().toISOString().slice(0, 10);
        let mappedTours: TournamentRow[] = homeCache?.tournaments ?? [];
        if (!toursUpcoming.error && !toursActive.error) {
          const seenTourIds = new Set<string>();
          mappedTours = [...(toursUpcoming.data ?? []), ...(toursActive.data ?? [])]
            .filter((league: any) => {
              if (!league?.id || seenTourIds.has(league.id)) return false;
              if (league.starts_on == null || league.starts_on < today) return false;
              seenTourIds.add(league.id);
              return true;
            })
            .sort((a: any, b: any) => String(a.starts_on).localeCompare(String(b.starts_on)))
            .slice(0, 3) as unknown as TournamentRow[];
          setTournaments(mappedTours);
        }

        const allCoreFailed =
          Boolean(matchesResult.error) &&
          Boolean(teamsResult.error) &&
          (Boolean(toursUpcoming.error) || Boolean(toursActive.error));

        homeCache = {
          user: { name: resolvedName, profileName: profile?.display_name?.trim() || undefined, district: '' },
          matches: mappedMatches,
          teams: mappedTeams,
          tournaments: mappedTours,
          unreadCount: nextUnread,
          timestamp: Date.now(),
        };
        if (active) {
          setHomeError(
            allCoreFailed
              ? tx('Could not refresh your dashboard. Check your connection and try again.', 'तपाईंको ड्यासबोर्ड रिफ्रेस गर्न सकिएन। जडान जाँचेर फेरि प्रयास गर्नुहोस्।')
              : null,
          );
        }
      } catch (err) {
        if (active) {
          void writeDiagnosticLog('home.fetch', err);
          setHomeError(tx('Could not refresh your dashboard. Check your connection and try again.', 'तपाईंको ड्यासबोर्ड रिफ्रेस गर्न सकिएन। जडान जाँचेर फेरि प्रयास गर्नुहोस्।'));
        }
      } finally {
        if (active) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    })();

    return () => { active = false; };
  }, [reloadKey, tx]));

  const loadNearby = useCallback(async () => {
    const loc = await getUserLocation();
    const [grounds, nMatches, tournamentsList, players] = await Promise.all([
      findNearestGrounds(loc.lat, loc.lon, 3),
      findNearestMatches(loc.lat, loc.lon, 3),
      findNearestTournaments(loc.lat, loc.lon, 3),
      findNearestPlayers(loc.lat, loc.lon, 3),
    ]);
    return { grounds, nMatches, tournamentsList, players };
  }, []);

  // Nearby items are best-effort: a failure leaves the section empty instead of
  // surfacing an error, and no state is written after the screen unmounts.
  useEffect(() => {
    let active = true;
    void loadNearby()
      .then(({ grounds, nMatches, tournamentsList, players }) => {
        if (!active) return;
        setNearestGrounds(grounds);
        setNearestMatches(nMatches);
        setNearestTournaments(tournamentsList);
        setNearestPlayers(players);
      })
      .catch(() => { /* nearby is optional */ });

    return () => { active = false; };
  }, [loadNearby]);

  const handleRefresh = useCallback(() => {
    homeCache = null;
    setRefreshing(true);
    setHomeError(null);
    setReloadKey((k) => k + 1);
    void loadNearby()
      .then(({ grounds, nMatches, tournamentsList, players }) => {
        setNearestGrounds(grounds);
        setNearestMatches(nMatches);
        setNearestTournaments(tournamentsList);
        setNearestPlayers(players);
      })
      .catch(() => { /* nearby is optional */ });
  }, [loadNearby]);

  const formatDate = (dateStr: string) => {
    const date = new Date(dateStr);
    if (Number.isNaN(date.getTime())) return tx('Date TBC', 'मिति तय हुन बाँकी');
    return date.toLocaleDateString('en-NP', { weekday: 'short', day: 'numeric', month: 'short' });
  };

  const formatTime = (dateStr: string) => {
    const date = new Date(dateStr);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleTimeString('en-NP', { hour: '2-digit', minute: '2-digit' });
  };

  const glassCard = useMemo(() => createCardStyle(tc), [tc]);

  const homeItems = useMemo(() => {
    type HomeItem =
      | { kind: 'sub'; key: string; title: string }
      | { kind: 'section'; key: string; title: string; route: 'MyMatches' | 'FindTournament' | 'FindTeam'; ctaLabel: string }
      | { kind: 'player'; key: string; item: NearbyResult<any> }
      | { kind: 'nearbyMatch'; key: string; item: NearbyResult<any> }
      | { kind: 'nearbyTour'; key: string; item: NearbyResult<any> }
      | { kind: 'nearbyGround'; key: string; item: NearbyResult<any> }
      | { kind: 'match'; key: string; item: MatchRow }
      | { kind: 'tour'; key: string; item: TournamentRow }
      | { kind: 'team'; key: string; item: TeamRow }
      | { kind: 'empty'; key: string; emoji: string; title: string; subtitle: string };

    const out: HomeItem[] = [];
    if (nearestPlayers.length > 0) {
      out.push({ kind: 'sub', key: 'sub-players', title: tx('Nearest Players', 'नजिकका खेलाडीहरू') });
      nearestPlayers.forEach((item) => out.push({ kind: 'player', key: `np-${item.data.id}`, item }));
    }
    if (nearestMatches.length > 0) {
      out.push({ kind: 'sub', key: 'sub-matches', title: tx('Nearest Matches', 'नजिकका खेलहरू') });
      nearestMatches.forEach((item) => out.push({ kind: 'nearbyMatch', key: `nm-${item.data.id}`, item }));
    }
    if (nearestTournaments.length > 0) {
      out.push({ kind: 'sub', key: 'sub-tours', title: tx('Nearest Tournaments', 'नजिकका टुर्नामेन्तहरू') });
      nearestTournaments.forEach((item) => out.push({ kind: 'nearbyTour', key: `nt-${item.data.id}`, item }));
    }
    if (nearestGrounds.length > 0) {
      out.push({ kind: 'sub', key: 'sub-grounds', title: tx('Nearest Grounds', 'नजिकका मैदानहरू') });
      nearestGrounds.forEach((item) => out.push({ kind: 'nearbyGround', key: `ng-${item.data.id}`, item }));
    }
    out.push({ kind: 'section', key: 'sec-matches', title: tx('Your next matches', 'तपाईंका अर्का खेलहरू'), route: 'MyMatches', ctaLabel: tx('See all your matches', 'सबै खेल हेर्नुहोस्') });
    if (matches.length > 0) {
      matches.forEach((item) => out.push({ kind: 'match', key: `m-${item.id}`, item }));
    } else {
      out.push({ kind: 'empty', key: 'empty-matches', emoji: '⚽', title: tx('No upcoming matches', 'आउने खेल छैन'), subtitle: tx('Publish a match and your fixtures appear here.', 'खेल प्रकाशित गर्नुहोस्, तपाईंका खेलहरू यहाँ देखिन्छन्।') });
    }
    out.push({ kind: 'section', key: 'sec-tours', title: tx('Open tournaments', 'खुला टुर्नामेन्तहरू'), route: 'FindTournament', ctaLabel: tx('See all tournaments', 'सबै टुर्नामेन्त हेर्नुहोस्') });
    if (tournaments.length > 0) {
      tournaments.forEach((item) => out.push({ kind: 'tour', key: `t-${item.id}`, item }));
    } else {
      out.push({ kind: 'empty', key: 'empty-tours', emoji: '🏆', title: tx('No tournaments', 'टुर्नामेन्त छैन'), subtitle: tx('Check back soon.', 'केही समयपछि हेर्नुहोस्।') });
    }
    out.push({ kind: 'section', key: 'sec-teams', title: tx('Teams recruiting', 'भर्ना गरिरहेका टोलीहरू'), route: 'FindTeam', ctaLabel: tx('See all recruiting teams', 'सबै भर्ना टोली हेर्नुहोस्') });
    if (teams.length > 0) {
      teams.forEach((item) => out.push({ kind: 'team', key: `tm-${item.id}`, item }));
    } else {
      out.push({ kind: 'empty', key: 'empty-teams', emoji: '🛡️', title: tx('No teams yet', 'अहिलेसम्म टोली छैन'), subtitle: tx('Be the first to register a team.', 'टोली दर्ता गर्ने पहिलो बन्नुहोस्।') });
    }
    return out;
  }, [nearestPlayers, nearestMatches, nearestTournaments, nearestGrounds, matches, tournaments, teams, tx]);

  if (loading) {
    return (
      <Screen
        header={
          <View style={[styles.header, { backgroundColor: tc.cardBg }]}>
            <Text style={[styles.sectionHeader, { color: tc.cardText }]}>{tx('Home', 'गृह')}</Text>
          </View>
        }
      >
        <ListSkeleton rows={5} />
      </Screen>
    );
  }

  const hasNearby =
    nearestPlayers.length > 0 ||
    nearestMatches.length > 0 ||
    nearestTournaments.length > 0 ||
    nearestGrounds.length > 0;

  return (
    <Screen
      scroll={false}
      header={
        <View style={[styles.header, { backgroundColor: tc.cardBg }]}>
          <TouchableOpacity
            style={[styles.iconBtn, { backgroundColor: tc.cardSubtle, borderColor: tc.border }]}
            onPress={() => setDrawerVisible(true)}
            accessibilityRole="button"
            accessibilityLabel={tx('Open navigation menu', 'नेभिगेसन मेनु खोल्नुहोस्')}
          >
            <Ionicons name="menu-outline" size={21} color={tc.cardText} />
          </TouchableOpacity>

          

          <View style={{ flex: 1 }} />
          <View style={styles.iconRow}>
            <TouchableOpacity
              style={[styles.iconBtn, { backgroundColor: tc.cardSubtle, borderColor: tc.border }]}
              onPress={() => navigation.navigate('SearchFilters')}
              accessibilityRole="button"
              accessibilityLabel={tx('Search players, teams, and matches', 'खेलाडी, टोली र खेल खोज्नुहोस्')}
            >
              <Ionicons name="search-outline" size={20} color={tc.cardText} />
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.iconBtn, { backgroundColor: tc.cardSubtle, borderColor: tc.border }]}
              onPress={() => navigation.navigate('AppNotifications')}
              accessibilityRole="button"
              accessibilityLabel={tx('Notifications', 'सूचनाहरू')}
            >
              <Ionicons name="notifications-outline" size={20} color={tc.cardText} />
              {unreadCount > 0 && (
                <View style={[styles.badge, { backgroundColor: tc.primary }]}>
                  <Text style={[styles.badgeText, { color: tc.onPrimary }]}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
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
            accessibilityLabel={tx('Close navigation menu', 'नेभिगेसन मेनु बन्द गर्नुहोस्')}
          />
          <View style={[styles.drawerPanel, { backgroundColor: tc.background, borderColor: tc.border }]}>
            <View style={[styles.drawerHeader, { borderBottomColor: tc.border }]}>
              <View style={[styles.drawerMark, { backgroundColor: tc.primary }]}>
                <Ionicons name="football" size={20} color={tc.onPrimary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.drawerSubtitle, { color: tc.mutedText }]}>{tx('WELCOME BACK', 'फेरि स्वागत छ')}</Text>
                <Text style={[styles.drawerTitle, { color: tc.cardText }]} numberOfLines={1}>
                  {user?.profileName || user?.name?.trim().split(/\s+/)[0] || tx('Player', 'खेलाडी')}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => setDrawerVisible(false)}
                accessibilityRole="button"
                accessibilityLabel={tx('Close navigation menu', 'नेभिगेसन मेनु बन्द गर्नुहोस्')}
                style={styles.drawerClose}
              >
                <Ionicons name="close" size={22} color={tc.mutedText} />
              </TouchableOpacity>
            </View>
            <Text style={[styles.drawerSection, { color: tc.mutedText }]}>{tx('MY ACTIVITY', 'मेरो गतिविधि')}</Text>
            {[
              { label: 'Tournament Bracket', labelNe: 'टुर्नामेन्त ब्राकेट', route: 'LeagueList', icon: 'git-branch-outline', params: { view: 'bracket' } },
              { label: 'Leaderboard', labelNe: 'लिडरबोर्ड', route: 'Leaderboard', icon: 'podium-outline', params: undefined },
              { label: 'My Matches', labelNe: 'मेरा खेलहरू', route: 'MyMatches', icon: 'calendar-outline', params: undefined },
              { label: 'My Teams', labelNe: 'मेरा टोलीहरू', route: 'MyTeams', icon: 'people-outline', params: undefined },
              { label: 'Calendar', labelNe: 'पात्रो', route: 'Calendar', icon: 'today-outline', params: undefined },
              { label: 'Live Scores', labelNe: 'प्रत्यक्ष स्कोर', route: 'LiveScores', icon: 'radio-outline', params: undefined },
            ].map((item) => (
              <TouchableOpacity
                key={item.route}
                style={[styles.drawerLink, { backgroundColor: tc.cardSubtle, marginBottom: 8 }]}
                onPress={() => {
                  setDrawerVisible(false);
                  const route = item.route as Parameters<typeof navigation.navigate>[0];
                  if (item.params) navigation.navigate(route, item.params);
                  else navigation.navigate(route);
                }}
                accessibilityRole="button"
                accessibilityLabel={tx(item.label, item.labelNe)}
              >
                <Ionicons name={item.icon as any} size={20} color={tc.primary} />
                <Text style={[styles.drawerLinkText, { color: tc.cardText }]}>{tx(item.label, item.labelNe)}</Text>
                <Ionicons name="chevron-forward" size={18} color={tc.mutedText} />
              </TouchableOpacity>
            ))}
            <TouchableOpacity
              style={[styles.drawerLink, { backgroundColor: tc.cardSubtle, marginTop: 20 }]}
              onPress={async () => {
                const ok = await showConfirm({
                  title: tx('Log out?', 'लगआउट गर्ने?'),
                  message: tx('You will need to sign in again to use your account.', 'आफ्नो खाता प्रयोग गर्न फेरि साइन इन गर्नुपर्नेछ।'),
                  cancelText: tx('Cancel', 'रद्द'),
                  confirmText: tx('Log out', 'लगआउट'),
                  destructive: true,
                });
                if (!ok) return;
                setDrawerVisible(false);
                void signOutAndRedirect();
              }}
              accessibilityRole="button"
              accessibilityLabel={tx('Log out', 'लगआउट')}
            >
              <Ionicons name="log-out-outline" size={20} color={tc.danger} />
              <Text style={[styles.drawerLinkText, { color: tc.danger }]}>{tx('Log out', 'लगआउट')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>


      <FlatList
        data={homeItems}
        keyExtractor={(row) => row.key}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 80 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={tc.primary} />
        }
        {...listPerfProps}
        ListHeaderComponent={
          <View>
            {homeError && !loading ? (
              <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
                <ErrorState
                  title={tx("Couldn't load your dashboard", 'तपाईंको ड्यासबोर्ड लोड गर्न सकिएन')}
                  message={homeError}
                  retryLabel={tx('Retry', 'पुनःप्रयास')}
                  onRetry={() => {
                    homeCache = null;
                    setHomeError(null);
                    setReloadKey((k) => k + 1);
                  }}
                />
              </View>
            ) : null}
            {/* Hero Section */}
            <View style={[styles.hero, { backgroundColor: tc.cardBg, borderColor: tc.border }]}>
              <Text style={[styles.heroEyebrow, { color: tc.textAccent }]}>
                {greeting}, {user?.name?.split(' ')[0] || tx('Player', 'खेलाडी')}
              </Text>
              <Text style={[styles.heroTitle, { color: tc.cardText }]}>
                {tx('Where are we playing this Saturday?', 'शनिबार हामी कहाँ खेल्दैछौं?')}
              </Text>
              <Text style={[styles.heroSubtitle, { color: tc.mutedText }]}>
                {tx('Discover matches, teams and grounds around Nepal.', 'नेपालभरका खेल, टोली र मैदान पत्ता लगाउनुहोस्।')}
              </Text>
              <View style={styles.heroActions}>
                <Button label={tx('Find a match', 'खेल खोज्नुहोस्')} variant="primary" size="sm" onPress={() => navigation.navigate('FindMatch')} />
                <Button label={tx('Build a team', 'टोली बनाउनुहोस्')} variant="outline" size="sm" onPress={() => navigation.navigate('CreateTeam')} />
              </View>
            </View>

            {/* Quick Actions */}
            <View style={[styles.quickGrid, { gap: 9 }]}>
              {QUICK_ACTIONS.map((action) => (
                <TouchableOpacity
                  key={action.route}
                  style={[styles.quickTile, { backgroundColor: tc.cardSubtle, borderColor: tc.border, borderRadius: 12 }]}
                  onPress={() => navigation.navigate(action.route)}
                  accessibilityRole="button"
                  accessibilityLabel={tx(action.label, action.labelNe)}
                >
                  <Ionicons name={action.icon} size={24} color={tc.primary} />
                  <Text style={[styles.quickLabel, { color: tc.cardText }]}>{tx(action.label, action.labelNe)}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {hasNearby ? (
              <Text style={[styles.sectionHeader, { color: tc.textAccent, paddingHorizontal: 16, marginBottom: 4 }]}>
                {tx('Nearby', 'नजिकै')}
              </Text>
            ) : null}
          </View>
        }
        renderItem={({ item: row }) => {
          if (row.kind === 'sub') {
            return <Text style={[styles.subSection, { color: tc.cardText }]}>{row.title}</Text>;
          }
          if (row.kind === 'section') {
            return (
              <View style={styles.sectionHeaderRow}>
                <Text style={[styles.sectionHeader, { color: tc.cardText }]}>{row.title}</Text>
                <TouchableOpacity
                  onPress={() => navigation.navigate(row.route)}
                  accessibilityRole="button"
                  accessibilityLabel={row.ctaLabel}
                >
                  <Text style={[styles.seeMore, { color: tc.textAccent }]}>{tx('See all', 'सबै हेर्नुहोस्')}</Text>
                </TouchableOpacity>
              </View>
            );
          }
          if (row.kind === 'empty') {
            return <EmptyState emoji={row.emoji} title={row.title} subtitle={row.subtitle} />;
          }
          if (row.kind === 'player') {
            const p = row.item;
            return (
              <TouchableOpacity
                style={[styles.nearbyCard, glassCard]}
                onPress={() => navigation.navigate('SinglePlayerProfile', { id: p.data.id })}
                accessibilityRole="button"
                accessibilityLabel={tx(`Player profile of ${p.data.display_name}`, `खेलाडी प्रोफाइल: ${p.data.display_name}`)}
              >
                <Avatar name={p.data.display_name} size="md" />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={[styles.nearbyName, { color: tc.cardText }]}>{p.data.display_name}</Text>
                  <Text style={[styles.nearbyDist, { color: tc.mutedText }]}>{p.distanceLabel}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={tc.mutedText} />
              </TouchableOpacity>
            );
          }
          if (row.kind === 'nearbyMatch') {
            const m = row.item;
            return (
              <TouchableOpacity
                style={[styles.nearbyCard, glassCard]}
                onPress={() => navigation.navigate('ChallengeDetail', { id: m.data.id })}
                accessibilityRole="button"
                accessibilityLabel={tx(`Match ${m.data.home_team_name} versus ${m.data.away_team_name}`, `खेल: ${m.data.home_team_name} बनाम ${m.data.away_team_name}`)}
              >
                <View style={[styles.iconTile, { backgroundColor: tc.cardSubtle }]}>
                  <Ionicons name="football-outline" size={20} color={tc.primary} />
                </View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={[styles.nearbyName, { color: tc.cardText }]}>{m.data.home_team_name} {tx('vs', 'बनाम')} {m.data.away_team_name}</Text>
                  <Text style={[styles.nearbyDist, { color: tc.mutedText }]}>{m.distanceLabel} - {m.data.venue}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={tc.mutedText} />
              </TouchableOpacity>
            );
          }
          if (row.kind === 'nearbyTour') {
            const t = row.item;
            return (
              <TouchableOpacity
                style={[styles.nearbyCard, glassCard]}
                onPress={() => navigation.navigate('TournamentDetails', { id: t.data.id })}
                accessibilityRole="button"
                accessibilityLabel={tx(`Tournament ${t.data.name}`, `टुर्नामेन्त: ${t.data.name}`)}
              >
                <View style={[styles.iconTile, { backgroundColor: tc.cardSubtle }]}>
                  <Ionicons name="trophy-outline" size={20} color={tc.primary} />
                </View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={[styles.nearbyName, { color: tc.cardText }]}>{t.data.name}</Text>
                  <Text style={[styles.nearbyDist, { color: tc.mutedText }]}>{t.distanceLabel}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={tc.mutedText} />
              </TouchableOpacity>
            );
          }
          if (row.kind === 'nearbyGround') {
            const g = row.item;
            return (
              <TouchableOpacity
                style={[styles.nearbyCard, glassCard]}
                onPress={() => navigation.navigate('BookGround', { id: g.data.id })}
                accessibilityRole="button"
                accessibilityLabel={tx(`Book ground ${g.data.name}`, `मैदान बुक: ${g.data.name}`)}
              >
                <View style={[styles.iconTile, { backgroundColor: tc.cardSubtle }]}>
                  <Ionicons name="location-outline" size={20} color={tc.primary} />
                </View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={[styles.nearbyName, { color: tc.cardText }]}>{g.data.name}</Text>
                  <Text style={[styles.nearbyDist, { color: tc.mutedText }]}>{g.distanceLabel}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={tc.mutedText} />
              </TouchableOpacity>
            );
          }
          if (row.kind === 'match') {
            const match = row.item;
            return (
              <TouchableOpacity
                style={[styles.matchCard, glassCard]}
                onPress={() => navigation.navigate('MatchDetails', { id: match.id })}
                accessibilityRole="button"
                accessibilityLabel={tx(`Match ${match.home_team_name} versus ${match.away_team_name}`, `खेल: ${match.home_team_name} बनाम ${match.away_team_name}`)}
              >
                <View style={styles.matchIconRow}>
                  <View style={[styles.iconTile, { backgroundColor: tc.cardSubtle }]}>
                    <Ionicons name="football" size={20} color={tc.primary} />
                  </View>
                  <View style={{ flex: 1, marginLeft: 12 }}>
                    <Text style={[styles.matchTitle, { color: tc.cardText }]} numberOfLines={1}>
                      {match.home_team_name} {tx('vs', 'बनाम')} {match.away_team_name}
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
            );
          }
          if (row.kind === 'tour') {
            const tour = row.item;
            return (
              <TouchableOpacity
                style={[styles.tourCard, glassCard]}
                onPress={() => navigation.navigate('TournamentDetails', { id: tour.id })}
                accessibilityRole="button"
                accessibilityLabel={tx(`Tournament ${tour.name}`, `टुर्नामेन्त: ${tour.name}`)}
              >
                <View style={[styles.iconTile, { backgroundColor: tc.cardSubtle }]}>
                  <Ionicons name="trophy" size={20} color={tc.primary} />
                </View>
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={[styles.tourTitle, { color: tc.cardText }]} numberOfLines={2}>{tour.name}</Text>
                  <Text style={[styles.tourDesc, { color: tc.mutedText }]} numberOfLines={1}>{tour.description || tx('Open league tournament', 'खुला लिग टुर्नामेन्त')}</Text>
                  <Text style={[styles.tourMeta, { color: tc.mutedText }]} numberOfLines={1}>{tour.status === 'active' ? tx('In progress', 'चलिरहेको') : tx('Registration open', 'दर्ता खुला')}</Text>
                  <Text style={[styles.startsText, { color: tc.textAccent }]}>{tx('Starts', 'सुरु')} {formatDate(tour.starts_on)}</Text>
                </View>
              </TouchableOpacity>
            );
          }
          const team = row.item;
          return (
            <TouchableOpacity
              style={[styles.teamCard, glassCard]}
              onPress={() => navigation.navigate('TeamProfileDetail', { id: team.id })}
              accessibilityRole="button"
              accessibilityLabel={tx(`Team ${team.name}`, `टोली: ${team.name}`)}
            >
              <Avatar name={team.name} size="md" sport />
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={[styles.teamTitle, { color: tc.cardText }]} numberOfLines={1}>{team.name}</Text>
                <Text style={[styles.teamDesc, { color: tc.mutedText }]} numberOfLines={1}>{team.district} - {team.players_count} {tx('players', 'खेलाडी')}</Text>
                <Text style={[styles.teamMeta, { color: tc.mutedText }]}>{team.wins}{tx('W', 'ज')} {team.draws}{tx('D', 'ब')} {team.losses}{tx('L', 'हार')}</Text>
              </View>
            </TouchableOpacity>
          );
        }}
      />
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
  badgeText: { fontSize: 9, fontWeight: '800' },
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
});

import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useState, useMemo } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { FlatList, Platform, RefreshControl, ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { screenColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';
import { listPerfProps } from '@/lib/list-perf';
import { Button, EmptyState, ErrorState, useToast } from '@/components/ui';

type Standing = {
  rank: number;
  team_id: string;
  team_name: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goals_for: number;
  goals_against: number;
  points: number;
};

type LeagueInfo = {
  id: string;
  name: string;
  sport_id: number;
  status: string;
  starts_on: string;
  ends_on: string;
};

export default function LeagueStandingsScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
    container: commonStyles.screenContainer,
    header: commonStyles.header,
    headerTitle: { color: colors.text, fontSize: 18, fontWeight: 'bold', flex: 1, textAlign: 'center' },
    leagueSwitcher: { flexGrow: 0, flexShrink: 0, marginBottom: 10 },
    leagueSwitcherContent: { paddingHorizontal: 16, gap: 8 },
    leagueChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
    leagueChipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
    leagueChipText: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },
    leagueChipTextActive: { color: colors.onPrimary, fontWeight: '700' },
    leagueInfo: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, marginBottom: 12 },
    leagueSub: { color: colors.textMuted, fontSize: 12 },
    statusPill: { backgroundColor: colors.surface, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 10 },
    statusText: { color: colors.accent, fontSize: 10, fontWeight: 'bold' },
    tableHeader: { flexDirection: 'row', paddingHorizontal: 16, paddingVertical: 8, backgroundColor: colors.surface, borderRadius: 6, marginHorizontal: 16, marginBottom: 4 },
    headerCell: { color: colors.textMuted, fontSize: 12, fontWeight: '600', textAlign: 'center', minWidth: 30 },
    teamCell: { flex: 1, textAlign: 'left' },
    rankCell: { minWidth: 28, textAlign: 'center' },
    pointsCell: { minWidth: 36 },
    loader: commonStyles.loader,
    list: { paddingHorizontal: 16, paddingBottom: 32, paddingTop: 4 },
    row: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 12, marginBottom: 6 },
    myRow: { borderWidth: 1, borderColor: colors.accent },
    cell: { color: colors.textSecondary, fontSize: 13, textAlign: 'center', minWidth: 30 },
    topRank: commonStyles.avatarText,
    pointsBold: { color: colors.text, fontWeight: 'bold' },
  }), [colors]);

  const navigation = useAppNavigation();
  const toast = useToast();
  const { leagueId } = useLocalSearchParams<{ leagueId?: string }>();
  const [selectedLeagueId, setSelectedLeagueId] = useState<string>('');
  const [availableLeagues, setAvailableLeagues] = useState<LeagueInfo[]>([]);
  const [standings, setStandings] = useState<Standing[]>([]);
  const [league, setLeague] = useState<LeagueInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [myTeamId, setMyTeamId] = useState<string | null>(null);

  const activeLeagueId = leagueId ? String(leagueId) : selectedLeagueId;

  const fetchStandings = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError('');

    if (!isSupabaseConfigured) {
      setStandings([]);
      setError('Standings are temporarily unavailable.');
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      let targetId = activeLeagueId;
      if (!leagueId) {
        const { data: leaguesData, error: leaguesErr } = await supabase.rpc('list_leagues', {
          p_sport: null,
          p_status: null,
        });
        if (leaguesErr) throw leaguesErr;
        const rows = (leaguesData ?? []) as LeagueInfo[];
        setAvailableLeagues(rows);
        if (!targetId && rows.length > 0) {
          const preferred = rows.find((l) => l.status === 'active') ?? rows.find((l) => l.status === 'upcoming') ?? rows[0];
          targetId = preferred.id;
          setSelectedLeagueId(preferred.id);
        }
      }

      if (!targetId) {
        setStandings([]);
        setLeague(null);
        return;
      }

      const [standingsResult, leagueResult, memberResult] = await Promise.all([
        supabase.rpc('league_standings', { p_league_id: targetId }),
        supabase.from('leagues').select('id, name, sport_id, status, starts_on, ends_on').eq('id', targetId).maybeSingle(),
        supabase.auth.getUser().then(({ data }) => {
          if (!data.user) return null;
          return supabase.from('team_members').select('team_id').eq('user_id', data.user.id).limit(1).maybeSingle();
        }),
      ]);
      if (standingsResult.error) {
        setError(friendlyError(standingsResult.error));
      } else {
        setStandings((standingsResult.data ?? []) as Standing[]);
        setLeague((leagueResult.data as LeagueInfo | null) ?? null);
        const member = memberResult as { data: { team_id: string } | null } | null;
        setMyTeamId(member?.data?.team_id ?? null);
      }
    } catch (cause: unknown) {
      setError(friendlyError(cause));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [activeLeagueId, leagueId]);

  useFocusEffect(useCallback(() => {
    void fetchStandings();
  }, [fetchStandings]));

  const onRefresh = useCallback(() => {
    void fetchStandings(true);
  }, [fetchStandings]);

  const shareStandings = async () => {
    if (!standings.length) return;
    const lines = [
      `🏆 ${league?.name ?? 'League'} Standings`,
      ...standings.slice(0, 10).map((s) => `${s.rank}. ${s.team_name} — ${s.points} pts (${s.played}P ${s.won}W ${s.drawn}D ${s.lost}L)`),
    ];
    const message = lines.join('\n');
    if (Platform.OS === 'web') {
      await Clipboard.setStringAsync(message);
      toast.success('Standings copied to clipboard!');
      return;
    }
    try {
      await Share.share({ message });
    } catch {
      // Cancelled
    }
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={[styles.header, screenColumn]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={navigation.goBack}>
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={styles.headerTitle} numberOfLines={1}>{league?.name ?? 'League Standings'}</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Share standings" onPress={() => void shareStandings()} disabled={!standings.length}>
          <Ionicons name="share-social-outline" size={20} color={standings.length ? colors.accent : colors.textMuted} />
        </TouchableOpacity>
      </View>

      {!leagueId && availableLeagues.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.leagueSwitcher} contentContainerStyle={styles.leagueSwitcherContent}>
          {availableLeagues.map((item) => {
            const active = item.id === activeLeagueId;
            return (
              <TouchableOpacity
                key={item.id}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[styles.leagueChip, active && styles.leagueChipActive]}
                onPress={() => setSelectedLeagueId(item.id)}
              >
                <Text style={[styles.leagueChipText, active && styles.leagueChipTextActive]} numberOfLines={1}>
                  {item.name}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      ) : null}

      {league ? (
        <View style={[styles.leagueInfo, screenColumn]}>
          <Text style={styles.leagueSub}>{new Date(league.starts_on).toLocaleDateString()} – {new Date(league.ends_on).toLocaleDateString()}</Text>
          <View style={styles.statusPill}><Text style={styles.statusText}>{league.status.toUpperCase()}</Text></View>
        </View>
      ) : null}

      {activeLeagueId ? (
        <View style={[styles.tableHeader, screenColumn]}>
          <Text style={[styles.headerCell, styles.rankCell]}>#</Text>
          <Text style={[styles.headerCell, styles.teamCell]}>Team</Text>
          <Text style={styles.headerCell}>P</Text>
          <Text style={styles.headerCell}>W</Text>
          <Text style={styles.headerCell}>D</Text>
          <Text style={styles.headerCell}>L</Text>
          <Text style={styles.headerCell}>GD</Text>
          <Text style={[styles.headerCell, styles.pointsCell]}>Pts</Text>
        </View>
      ) : null}

      {loading ? <ListSkeleton rows={5} /> : (
        <FlatList
          data={standings}
          keyExtractor={(item) => item.team_id}
          contentContainerStyle={[styles.list, screenColumn]}
          showsVerticalScrollIndicator={false}
          {...listPerfProps}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          ListEmptyComponent={
            error ? (
              <ErrorState title="Could not load standings" message={error} onRetry={() => void fetchStandings()} />
            ) : !activeLeagueId ? (
              <EmptyState
                emoji="🏆"
                title="No leagues yet"
                subtitle="Browse or create a league to see live standings."
                actions={<Button label="Browse Leagues" size="sm" onPress={() => navigation.navigate('LeagueList')} />}
              />
            ) : (
              <EmptyState
                emoji="📊"
                title="No standings available yet"
                subtitle="Standings will update automatically as teams play matches."
                actions={<Button label="View Tournament" size="sm" variant="soft" onPress={() => navigation.navigate('TournamentDetails', { id: activeLeagueId })} />}
              />
            )
          }
          renderItem={({ item }) => {
            const gd = (item.goals_for ?? 0) - (item.goals_against ?? 0);
            return (
              <TouchableOpacity
                style={[styles.row, item.team_id === myTeamId && styles.myRow]}
                accessibilityRole="button"
                accessibilityLabel={`Rank ${item.rank}: ${item.team_name}, ${item.points} points, ${item.won} wins`}
                onPress={() => navigation.navigate('TeamProfileDetail', { id: item.team_id })}
              >
                <Text style={[styles.cell, styles.rankCell, item.rank <= 3 && styles.topRank]}>{item.rank}</Text>
                <Text style={[styles.cell, styles.teamCell]} numberOfLines={1}>{item.team_name}</Text>
                <Text style={styles.cell}>{item.played}</Text>
                <Text style={styles.cell}>{item.won}</Text>
                <Text style={styles.cell}>{item.drawn}</Text>
                <Text style={styles.cell}>{item.lost}</Text>
                <Text style={styles.cell}>{gd > 0 ? `+${gd}` : gd}</Text>
                <Text style={[styles.cell, styles.pointsCell, styles.pointsBold]}>{item.points}</Text>
              </TouchableOpacity>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}



import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useState, useMemo } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Platform, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { screenColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { cachedRpc } from '@/lib/queries';
import { commonStyles } from '@/theme/styles';
import { control } from '@/theme/colors';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';
import { Button, EmptyState, ErrorState, IconButton, Select, useToast, VirtualizedList } from '@/components/ui';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { useLanguage } from '@/lib/i18n';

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
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;
  const styles = useMemo(() => StyleSheet.create({
    container: commonStyles.screenContainer,
    header: commonStyles.header,
    headerTitle: { color: colors.text, fontSize: 18, fontWeight: 'bold', flex: 1, textAlign: 'center' },
    leagueSwitcher: { flexGrow: 0, flexShrink: 0, marginBottom: 10 },
    dropdownRow: { paddingHorizontal: 16, gap: 12, paddingVertical: 2 },
    dropdownItem: { width: control.selectRowWidth, marginBottom: 0 },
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
    rowPressed: { opacity: 0.85 },
    cell: { color: colors.textSecondary, fontSize: 13, textAlign: 'center', minWidth: 30 },
    topRank: commonStyles.avatarText,
    pointsBold: { color: colors.text, fontWeight: 'bold' },
    offlineBar: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.warningSoft, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 8 },
    offlineText: { flex: 1, color: colors.warning, fontSize: 12, fontWeight: '600' },
  }), [colors]);

  const navigation = useAppNavigation();
  const toast = useToast();
  const { isOnline } = useNetworkStatus();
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
      setError(tx('Standings are temporarily unavailable.', 'अङ्कतालिका अस्थायी रूपमा अनुपलब्ध छ।'));
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      let targetId = activeLeagueId;
      if (!leagueId) {
        const { data: leaguesData, error: leaguesErr } = await cachedRpc('list_leagues', {
          p_sport: null,
          p_status: null,
        }, 20000);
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
        cachedRpc('league_standings', { p_league_id: targetId }, 20000),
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
  }, [activeLeagueId, leagueId, tx]);

  useFocusEffect(useCallback(() => {
    void fetchStandings();
  }, [fetchStandings]));

  const onRefresh = useCallback(() => {
    void fetchStandings(true);
  }, [fetchStandings]);

  const shareStandings = async () => {
    if (!standings.length) return;
    const lines = [
      tx(`🏆 ${league?.name ?? 'League'} Standings`, `🏆 ${league?.name ?? 'लिग'} अङ्कतालिका`),
      ...standings.slice(0, 10).map((s) =>
        tx(
          `${s.rank}. ${s.team_name} — ${s.points} pts (${s.played}P ${s.won}W ${s.drawn}D ${s.lost}L)`,
          `${s.rank}. ${s.team_name} — ${s.points} अंक (${s.played}खे ${s.won}जि ${s.drawn}ब ${s.lost}हा)`,
        ),
      ),
    ];
    const message = lines.join('\n');
    if (Platform.OS === 'web') {
      await Clipboard.setStringAsync(message);
      toast.success(tx('Standings copied to clipboard!', 'अङ्कतालिका क्लिपबोर्डमा प्रतिलिपि भयो!'));
      return;
    }
    try {
      await Share.share({ message });
    } catch {
      // Cancelled
    }
  };

  const keyOfStanding = useCallback((item: Standing) => item.team_id, []);

  const renderStandingRow = useCallback((item: Standing) => {
    const gd = (item.goals_for ?? 0) - (item.goals_against ?? 0);
    return (
      <Pressable
        onPress={() => navigation.navigate('TeamProfileDetail', { id: item.team_id })}
        accessibilityRole="button"
        accessibilityLabel={`Rank ${item.rank}: ${item.team_name}, ${item.points} points, ${item.won} wins`}
        style={({ pressed }) => [
          styles.row,
          item.team_id === myTeamId && styles.myRow,
          pressed && styles.rowPressed,
        ]}
      >
        <Text style={[styles.cell, styles.rankCell, item.rank <= 3 && styles.topRank]}>{item.rank}</Text>
        <Text style={[styles.cell, styles.teamCell]} numberOfLines={2}>{item.team_name}</Text>
        <Text style={styles.cell}>{item.played}</Text>
        <Text style={styles.cell}>{item.won}</Text>
        <Text style={styles.cell}>{item.drawn}</Text>
        <Text style={styles.cell}>{item.lost}</Text>
        <Text style={styles.cell}>{gd > 0 ? `+${gd}` : gd}</Text>
        <Text style={[styles.cell, styles.pointsCell, styles.pointsBold]}>{item.points}</Text>
      </Pressable>
    );
  }, [styles, myTeamId, navigation]);

  const offlineBanner = !isOnline && standings.length > 0 ? (
    <View style={styles.offlineBar} accessibilityRole="alert">
      <Ionicons name="cloud-offline-outline" size={control.iconSm} color={colors.warning} />
      <Text style={styles.offlineText}>{tx('Offline — showing cached standings.', 'अफलाइन — भण्डारित अङ्कतालिका देखाइँदैछ।')}</Text>
    </View>
  ) : null;

  const listEmpty = error ? (
    <ErrorState title={tx('Could not load standings', 'अङ्कतालिका लोड गर्न सकिएन')} message={error} onRetry={() => void fetchStandings()} />
  ) : !activeLeagueId ? (
    <EmptyState
      emoji="🏆"
      title={tx('No leagues yet', 'अहिलेसम्म कुनै लिग छैन')}
      subtitle={tx('Browse or create a league to see live standings.', 'प्रत्यक्ष अङ्कतालिका हेर्न लिग ब्राउज वा सिर्जना गर्नुहोस्।')}
      actions={<Button label={tx('Browse Leagues', 'लिगहरू ब्राउज गर्नुहोस्')} size="sm" onPress={() => navigation.navigate('LeagueList')} />}
    />
  ) : (
    <EmptyState
      emoji="📊"
      title={tx('No standings available yet', 'अङ्कतालिका अहिले उपलब्ध छैन')}
      subtitle={tx('Standings will update automatically as teams play matches.', 'टोलीहरूले खेल्दा अङ्कतालिका स्वचालित रूपमा अद्यावधिक हुनेछ।')}
      actions={<Button label={tx('View Tournament', 'प्रतियोगिता हेर्नुहोस्')} size="sm" variant="soft" onPress={() => navigation.navigate('TournamentDetails', { id: activeLeagueId })} />}
    />
  );

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={[styles.header, screenColumn]}>
        <IconButton icon="chevron-back" size="lg" accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')} onPress={navigation.goBack} />
        <Text style={styles.headerTitle} numberOfLines={1}>{league?.name ?? tx('League Standings', 'लिग अङ्कतालिका')}</Text>
        <IconButton
          icon="share-social-outline"
          size="md"
          accessibilityLabel={tx('Share standings', 'अङ्कतालिका सेयर गर्नुहोस्')}
          onPress={() => void shareStandings()}
          disabled={!standings.length}
        />
      </View>

      {!leagueId && availableLeagues.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.leagueSwitcher} contentContainerStyle={styles.dropdownRow}>
          <Select
            label={tx('League', 'लिग')}
            style={styles.dropdownItem}
            value={activeLeagueId || null}
            options={availableLeagues.map((item) => ({ value: item.id, label: item.name, icon: 'trophy-outline' }))}
            onChange={(value) => setSelectedLeagueId(value)}
            placeholder={tx('Select a league', 'लिग चयन गर्नुहोस्')}
            searchable
          />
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
          <Text style={[styles.headerCell, styles.teamCell]}>{tx('Team', 'टोली')}</Text>
          <Text style={styles.headerCell}>{tx('P', 'खे')}</Text>
          <Text style={styles.headerCell}>{tx('W', 'जि')}</Text>
          <Text style={styles.headerCell}>{tx('D', 'ब')}</Text>
          <Text style={styles.headerCell}>{tx('L', 'हा')}</Text>
          <Text style={styles.headerCell}>{tx('GD', 'गान')}</Text>
          <Text style={[styles.headerCell, styles.pointsCell]}>{tx('Pts', 'अंक')}</Text>
        </View>
      ) : null}

      {loading ? <ListSkeleton rows={5} /> : (
        <VirtualizedList
          data={standings}
          loading={false}
          keyOf={keyOfStanding}
          renderItem={renderStandingRow}
          contentContainerStyle={[styles.list, screenColumn]}
          refreshing={refreshing}
          onRefresh={onRefresh}
          refreshTintColor={colors.accent}
          ListHeaderComponent={offlineBanner}
          ListEmptyComponent={listEmpty}
        />
      )}
    </SafeAreaView>
  );
}

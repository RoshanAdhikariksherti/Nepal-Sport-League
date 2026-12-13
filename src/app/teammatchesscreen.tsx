import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, RefreshControl, ScrollView } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { z } from 'zod';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { radii } from '@/theme/colors';
import { useThemeColors } from '@/theme/theme-context';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { Screen, MetricCard, SectionTitle, Skeleton, Button, EmptyState } from '@/components/ui';
import { listPerfProps } from '@/lib/list-perf';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';
import { useLiveUserLocation } from '@/lib/ground-location';

type MyMatch = {
  match_id: string;
  status: string;
  starts_at: string;
  ground_name: string;
  ground_id?: string | null;
  lat?: number | null;
  lng?: number | null;
  my_team_name: string;
  opponent_name: string;
  my_score: number | null;
  opponent_score: number | null;
  result: 'won' | 'lost' | 'draw' | 'no_result' | null;
};

type TeamMatchRow = {
  id: string;
  status: string;
  starts_at: string;
  ground_name: string;
  ground_id: string | null;
  lat: number | null;
  lng: number | null;
  team_a: string;
  team_b: string;
  team_a_row: { name: string } | { name: string }[] | null;
  team_b_row: { name: string } | { name: string }[] | null;
  match_results:
    | { a_primary: number | null; b_primary: number | null; winner: string; status: string }
    | { a_primary: number | null; b_primary: number | null; winner: string; status: string }[]
    | null;
};

const FILTER_TABS = ['all', 'upcoming', 'completed', 'cancelled'] as const;
type FilterTab = (typeof FILTER_TABS)[number];

export default function TeamMatchesScreen() {
  const router = useRouter();
  const navigation = useAppNavigation();
  const { teamId } = useLocalSearchParams<{ teamId?: string }>();
  const colors = useThemeColors();
  const { location: userLocation } = useLiveUserLocation(true);
  const [matches, setMatches] = useState<MyMatch[]>([]);
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [stats, setStats] = useState({ wins: 0, draws: 0, losses: 0 });
  const [errorMsg, setErrorMsg] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void reloadKey;
      setLoading((prev) => (matches.length === 0 ? true : prev));
      setErrorMsg('');
      if (!isSupabaseConfigured) {
        setMatches([]);
        setLoading(false);
        setRefreshing(false);
        return () => {
          active = false;
        };
      }
      void (async () => {
        let rows: MyMatch[];
        if (teamId) {
          if (
            !z
              .string()
              .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)
              .safeParse(teamId).success
          ) {
            throw new Error('Invalid team.');
          }
          const { data, error } = await supabase
            .from('matches')
            .select(
              'id, status, starts_at, ground_name, ground_id, lat, lng, team_a, team_b, team_a_row:teams!matches_team_a_fkey(name), team_b_row:teams!matches_team_b_fkey(name), match_results(a_primary, b_primary, winner, status)',
            )
            .or(`team_a.eq.${teamId},team_b.eq.${teamId}`)
            .order('starts_at', { ascending: false })
            .limit(50);
          if (error) throw error;
          rows = ((data ?? []) as unknown as TeamMatchRow[]).map((match): MyMatch => {
            const isTeamA = match.team_a === teamId;
            const teamA = Array.isArray(match.team_a_row) ? match.team_a_row[0] : match.team_a_row;
            const teamB = Array.isArray(match.team_b_row) ? match.team_b_row[0] : match.team_b_row;
            const result = Array.isArray(match.match_results) ? match.match_results[0] : match.match_results;
            const confirmed = result?.status === 'confirmed';
            const winner = confirmed && match.status === 'completed' ? result.winner : null;
            return {
              match_id: match.id,
              status: match.status,
              starts_at: match.starts_at,
              ground_name: match.ground_name,
              ground_id: match.ground_id,
              lat: match.lat != null ? Number(match.lat) : null,
              lng: match.lng != null ? Number(match.lng) : null,
              my_team_name: (isTeamA ? teamA?.name : teamB?.name) ?? 'Team',
              opponent_name: (isTeamA ? teamB?.name : teamA?.name) ?? 'Opponent',
              my_score: confirmed ? (isTeamA ? result.a_primary : result.b_primary) : null,
              opponent_score: confirmed ? (isTeamA ? result.b_primary : result.a_primary) : null,
              result:
                winner === 'draw'
                  ? 'draw'
                  : winner === 'no_result'
                    ? 'no_result'
                    : winner
                      ? (winner === 'team_a') === isTeamA
                        ? 'won'
                        : 'lost'
                      : null,
            };
          });
        } else {
          const [upcomingRes, playedRes] = await Promise.all([
            supabase.rpc('list_my_matches', { p_tab: 'upcoming', p_limit: 30, p_offset: 0 }),
            supabase.rpc('list_my_matches', { p_tab: 'played', p_limit: 30, p_offset: 0 }),
          ]);
          if (upcomingRes.error) throw upcomingRes.error;
          if (playedRes.error) throw playedRes.error;
          const combined = [...(upcomingRes.data ?? []), ...(playedRes.data ?? [])] as MyMatch[];
          const ids = combined.map((r) => r.match_id).filter(Boolean);
          const geoMap = new Map<string, { ground_id: string | null; lat: number | null; lng: number | null }>();
          if (ids.length > 0) {
            const { data: geoRows } = await supabase
              .from('matches')
              .select('id, ground_id, lat, lng')
              .in('id', ids);
            for (const g of (geoRows ?? []) as { id: string; ground_id: string | null; lat: number | null; lng: number | null }[]) {
              geoMap.set(g.id, {
                ground_id: g.ground_id,
                lat: g.lat != null ? Number(g.lat) : null,
                lng: g.lng != null ? Number(g.lng) : null,
              });
            }
          }
          rows = combined.map((m) => {
            const geo = geoMap.get(m.match_id);
            return {
              ...m,
              ground_id: geo?.ground_id ?? null,
              lat: geo?.lat ?? null,
              lng: geo?.lng ?? null,
            };
          });
        }
        if (!active) return;
        const sorted = rows.sort((a, b) => b.starts_at.localeCompare(a.starts_at));
        setMatches(sorted);
        setStats({
          wins: sorted.filter((row) => row.result === 'won').length,
          draws: sorted.filter((row) => row.result === 'draw').length,
          losses: sorted.filter((row) => row.result === 'lost').length,
        });
      })()
        .catch((cause: unknown) => {
          if (active) {
            setMatches([]);
            setStats({ wins: 0, draws: 0, losses: 0 });
            setErrorMsg(friendlyError(cause));
          }
        })
        .finally(() => {
          if (active) {
            setLoading(false);
            setRefreshing(false);
          }
        });
      return () => {
        active = false;
      };
    }, [teamId, reloadKey, matches.length]),
  );

  const filteredMatches = useMemo(() => {
    if (filterTab === 'all') return matches;
    if (filterTab === 'upcoming') {
      return matches.filter((m) => m.status === 'scheduled' || m.status === 'live');
    }
    return matches.filter((m) => m.status === filterTab);
  }, [matches, filterTab]);

  const statusVariant = (row: MyMatch) => {
    if (row.result === 'won') return { label: 'Won', color: colors.success, bg: colors.successSoft };
    if (row.result === 'lost') return { label: 'Lost', color: colors.danger, bg: colors.dangerSoft };
    if (row.result === 'draw') return { label: 'Draw', color: colors.textSecondary, bg: colors.warningSoft };
    if (row.status === 'cancelled') return { label: 'Cancelled', color: colors.textMuted, bg: colors.surfaceMuted };
    return { label: row.status, color: colors.textSecondary, bg: colors.warningSoft };
  };

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    setReloadKey((value) => value + 1);
  }, []);

  return (
    <Screen
      header={
        <View style={styles.header}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Go back"
            style={styles.backBtn}
            onPress={navigation.goBack}
          >
            <Ionicons name="chevron-back" size={24} color={colors.accent} />
          </TouchableOpacity>
          <Text style={[styles.title, { color: colors.text }]}>Team Matches</Text>
          <View style={{ width: 32 }} />
        </View>
      }
    >
      <FlatList
        showsVerticalScrollIndicator={false}
        style={styles.container}
        data={filteredMatches}
        keyExtractor={(m) => m.match_id}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        {...listPerfProps}
        ListHeaderComponent={
          <>
            <View style={styles.statsRow}>
              <MetricCard label="Wins" value={stats.wins} />
              <MetricCard label="Draws" value={stats.draws} />
              <MetricCard label="Losses" value={stats.losses} />
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
              {FILTER_TABS.map((tab) => {
                const active = filterTab === tab;
                const label = tab === 'all' ? 'All' : tab[0].toUpperCase() + tab.slice(1);
                return (
                  <TouchableOpacity
                    key={tab}
                    style={[
                      styles.filterChip,
                      {
                        backgroundColor: active ? colors.accent : colors.surface,
                        borderColor: active ? colors.accent : colors.border,
                      },
                    ]}
                    onPress={() => setFilterTab(tab)}
                  >
                    <Text
                      style={{
                        color: active ? colors.onPrimary : colors.textSecondary,
                        fontSize: 12,
                        fontWeight: active ? '700' : '600',
                      }}
                    >
                      {label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            <SectionTitle title="Matches" subtitle={`${filteredMatches.length} showing`} />
          </>
        }
        ListEmptyComponent={
          loading ? (
            <Skeleton lines={4} />
          ) : errorMsg ? (
            <View style={styles.errorBlock}>
              <Text style={{ color: colors.danger }}>{errorMsg}</Text>
              <Button label="Try Again" variant="outline" size="sm" onPress={() => setReloadKey((value) => value + 1)} />
            </View>
          ) : (
            <EmptyState
              emoji="⚽"
              title="No matches found"
              subtitle={filterTab === 'all' ? 'Challenge another team to schedule your next match.' : `No ${filterTab} matches yet.`}
            />
          )
        }
        renderItem={({ item: m }) => {
          const badge = statusVariant(m);
          return (
            <View style={[styles.matchCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => router.push({ pathname: '/matchdetailsscreen', params: { id: m.match_id } } as any)}
              >
                <View style={styles.cardTopRow}>
                  <Text style={[styles.matchTitle, { color: colors.text, fontWeight: 'bold', flex: 1 }]} numberOfLines={1}>
                    {m.my_team_name} vs {m.opponent_name}
                  </Text>
                  <View style={[styles.statusBadge, { backgroundColor: badge.bg }]}>
                    <Text style={[styles.statusText, { color: badge.color }]}>{badge.label}</Text>
                  </View>
                </View>
                <Text style={[styles.meta, { color: colors.textSecondary }]}>
                  {new Date(m.starts_at).toLocaleString('en-NP', {
                    day: 'numeric',
                    month: 'short',
                    hour: 'numeric',
                    minute: '2-digit',
                  })}{' '}
                  · {m.ground_name}
                </Text>
                {m.my_score != null && m.opponent_score != null ? (
                  <Text style={[styles.score, { color: colors.accent }]}>
                    Score: {m.my_score} - {m.opponent_score}
                  </Text>
                ) : null}
              </TouchableOpacity>
              <GroundLocationActions
                groundId={m.ground_id}
                groundName={m.ground_name}
                lat={m.lat}
                lng={m.lng}
                userLocation={userLocation}
                compact
                hideTitle
              />
            </View>
          );
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  backBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 18, fontWeight: 'bold' },
  container: { flex: 1, paddingHorizontal: 16 },
  statsRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  filterRow: { gap: 8, paddingBottom: 14 },
  filterChip: { borderRadius: 16, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 6 },
  matchCard: { borderRadius: radii.md, borderWidth: 1, padding: 12, marginBottom: 12 },
  cardTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  matchTitle: { fontSize: 14.5 },
  meta: { fontSize: 11.5, marginTop: 4 },
  score: { fontSize: 13, fontWeight: 'bold', marginTop: 4 },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radii.sm },
  statusText: { fontSize: 10, fontWeight: 'bold', textTransform: 'capitalize' },
  errorBlock: { alignItems: 'center', gap: 10, marginTop: 12 },
});

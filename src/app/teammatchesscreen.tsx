import React, { memo, useCallback, useMemo, useRef, useState } from 'react';
import { View, Text, FlatList, Pressable, StyleSheet, RefreshControl } from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { z } from 'zod';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { cachedRpc, invalidateMatches } from '@/lib/queries';
import { friendlyError } from '@/lib/errors';
import { radii, control, fontSize } from '@/theme/colors';
import { useThemeColors } from '@/theme/theme-context';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useNetworkStatus } from '@/hooks/use-network-status';
import {
  Screen,
  MetricCard,
  SectionTitle,
  Select,
  Skeleton,
  Button,
  EmptyState,
  IconButton,
  StatusPill,
  type StatusTone,
} from '@/components/ui';
import { listPerfProps } from '@/lib/list-perf';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';
import { useLiveUserLocation, type GeoPoint } from '@/lib/ground-location';
import { useLanguage } from '@/lib/i18n';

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

type Translate = (english: string, nepali: string) => string;

/** Map a match's result/status onto the shared StatusPill tone + label (no hand-rolled badge). */
function statusToPill(row: MyMatch, tx: Translate): { label: string; tone: StatusTone } {
  if (row.result === 'won') return { label: tx('Won', 'जिते'), tone: 'success' };
  if (row.result === 'lost') return { label: tx('Lost', 'हारे'), tone: 'danger' };
  if (row.result === 'draw') return { label: tx('Draw', 'बराबरी'), tone: 'warn' };
  if (row.status === 'cancelled') return { label: tx('Cancelled', 'रद्द'), tone: 'muted' };
  if (row.status === 'live') return { label: tx('Live', 'लाइभ'), tone: 'live' };
  if (row.status === 'scheduled') return { label: tx('Scheduled', 'तालिका'), tone: 'info' };
  if (row.status === 'completed') return { label: tx('Completed', 'सकिएको'), tone: 'muted' };
  if (row.status === 'pending') return { label: tx('Pending', 'बाँकी'), tone: 'warn' };
  return { label: row.status, tone: 'warn' };
}

type MatchRowProps = {
  item: MyMatch;
  userLocation: GeoPoint | null;
  onOpen: (matchId: string) => void;
};

/**
 * Memoized match row. VirtualizedList is intentionally NOT used here: its
 * ListSpec exposes no `refreshControl`, no footer slot and no per-row a11y
 * props, and this screen relies on pull-to-refresh + the embedded
 * GroundLocationActions buttons (which must not be swallowed by a row-wide
 * Pressable). We keep a memoized FlatList + listPerfProps instead.
 */
const MatchRow = memo(
  function MatchRow({ item, userLocation, onOpen }: MatchRowProps) {
    const colors = useThemeColors();
    const { language } = useLanguage();
    const tx = useCallback<Translate>(
      (english, nepali) => (language === 'ne' ? nepali : english),
      [language],
    );
    const pill = statusToPill(item, tx);
    const title = `${item.my_team_name} ${tx('vs', 'बिरुद्ध')} ${item.opponent_name}`;
    return (
      <View style={[styles.matchCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${tx('Open match details', 'खेल विवरण खोल्नुहोस्')}: ${title}`}
          onPress={() => onOpen(item.match_id)}
          style={({ pressed }) => (pressed ? styles.rowPressed : undefined)}
        >
          <View style={styles.cardTopRow}>
            <Text style={[styles.matchTitle, { color: colors.text, fontWeight: 'bold', flex: 1 }]}>{title}</Text>
            <StatusPill label={pill.label} tone={pill.tone} />
          </View>
          <Text style={[styles.meta, { color: colors.textSecondary }]}>
            {new Date(item.starts_at).toLocaleString('en-NP', {
              day: 'numeric',
              month: 'short',
              hour: 'numeric',
              minute: '2-digit',
            })}{' '}
            · {item.ground_name}
          </Text>
          {item.my_score != null && item.opponent_score != null ? (
            <Text style={[styles.score, { color: colors.accent }]}>
              {tx('Score', 'स्कोर')}: {item.my_score} - {item.opponent_score}
            </Text>
          ) : null}
        </Pressable>
        <GroundLocationActions
          groundId={item.ground_id}
          groundName={item.ground_name}
          lat={item.lat}
          lng={item.lng}
          userLocation={userLocation}
          compact
          hideTitle
        />
      </View>
    );
  },
  (a, b) => a.item === b.item && a.userLocation === b.userLocation && a.onOpen === b.onOpen,
);

export default function TeamMatchesScreen() {
  const navigation = useAppNavigation();
  const { teamId } = useLocalSearchParams<{ teamId?: string }>();
  const colors = useThemeColors();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
  const { location: userLocation } = useLiveUserLocation(true);
  const { isOnline } = useNetworkStatus();
  const [matches, setMatches] = useState<MyMatch[]>([]);
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [stats, setStats] = useState({ wins: 0, draws: 0, losses: 0 });
  const [errorMsg, setErrorMsg] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const hasDataRef = useRef(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void reloadKey;
      setLoading((prev) => (hasDataRef.current ? prev : true));
      setErrorMsg('');
      if (!isSupabaseConfigured) {
        setMatches([]);
        hasDataRef.current = false;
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
              my_team_name: (isTeamA ? teamA?.name : teamB?.name) ?? tx('Team', 'टोली'),
              opponent_name: (isTeamA ? teamB?.name : teamA?.name) ?? tx('Opponent', 'प्रतिस्पर्धी'),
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
            cachedRpc('list_my_matches', { p_tab: 'upcoming', p_limit: 30, p_offset: 0 }, 12000),
            cachedRpc('list_my_matches', { p_tab: 'played', p_limit: 30, p_offset: 0 }, 12000),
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
        hasDataRef.current = sorted.length > 0;
        setStats({
          wins: sorted.filter((row) => row.result === 'won').length,
          draws: sorted.filter((row) => row.result === 'draw').length,
          losses: sorted.filter((row) => row.result === 'lost').length,
        });
      })()
        .catch((cause: unknown) => {
          if (active) {
            setMatches([]);
            hasDataRef.current = false;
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
    }, [teamId, reloadKey]),
  );

  const filteredMatches = useMemo(() => {
    if (filterTab === 'all') return matches;
    if (filterTab === 'upcoming') {
      return matches.filter((m) => m.status === 'scheduled' || m.status === 'live');
    }
    return matches.filter((m) => m.status === filterTab);
  }, [matches, filterTab]);

  const onOpen = useCallback(
    (matchId: string) => {
      navigation.navigate('MatchDetails', { id: matchId });
    },
    [navigation],
  );

  const renderItem = useCallback(
    ({ item }: { item: MyMatch }) => <MatchRow item={item} userLocation={userLocation} onOpen={onOpen} />,
    [userLocation, onOpen],
  );

  const keyExtractor = useCallback((m: MyMatch) => m.match_id, []);

  const onRefresh = useCallback(() => {
    // Drop the short-TTL match cache so a pull-to-refresh is a genuine refetch
    // (the manual refresh is this screen's live/result signal — there is no
    // realtime subscription in this file to hook into).
    invalidateMatches();
    setRefreshing(true);
    setReloadKey((value) => value + 1);
  }, []);

  return (
    <Screen
      header={
        <View style={styles.header}>
          <IconButton
            icon="chevron-back"
            accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')}
            onPress={navigation.goBack}
          />
          <Text style={[styles.title, { color: colors.text }]}>{tx('Team Matches', 'टोलीका खेलहरू')}</Text>
          <View style={{ width: control.touchTargetMin }} />
        </View>
      }
    >
      {!isOnline && filteredMatches.length > 0 && (
        <View
          style={[styles.offlineBar, { backgroundColor: colors.warningSoft }]}
          accessibilityRole="alert"
        >
          <Ionicons name="cloud-offline-outline" size={control.iconSm} color={colors.warningAccent} />
          <Text style={[styles.offlineText, { color: colors.warningAccent }]}>
            {tx('Offline — showing cached matches.', 'अफलाइन — भण्डारित खेलहरू देखाइँदैछ।')}
          </Text>
        </View>
      )}
      <FlatList
        showsVerticalScrollIndicator={false}
        style={styles.container}
        data={filteredMatches}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        extraData={userLocation}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        {...listPerfProps}
        ListHeaderComponent={
          <>
            <View style={styles.statsRow}>
              <MetricCard label={tx('Wins', 'जित')} value={stats.wins} />
              <MetricCard label={tx('Draws', 'बराबरी')} value={stats.draws} />
              <MetricCard label={tx('Losses', 'हार')} value={stats.losses} />
            </View>
            <Select
              label={tx('Status', 'अवस्था')}
              style={styles.filterSelect}
              value={filterTab}
              options={FILTER_TABS.map((tab) => ({
                value: tab,
                label:
                  tab === 'all'
                    ? tx('All', 'सबै')
                    : tab === 'upcoming'
                      ? tx('Upcoming', 'आगामी')
                      : tab === 'completed'
                        ? tx('Completed', 'सकिएका')
                        : tx('Cancelled', 'रद्द'),
              }))}
              onChange={(v) => setFilterTab(v as FilterTab)}
            />
            <SectionTitle
              title={tx('Matches', 'खेलहरू')}
              subtitle={tx(`${filteredMatches.length} showing`, `${filteredMatches.length} देखाइँदै`)}
            />
          </>
        }
        ListEmptyComponent={
          loading ? (
            <Skeleton lines={4} />
          ) : errorMsg ? (
            <View style={styles.errorBlock}>
              <Text style={{ color: colors.danger }}>{errorMsg}</Text>
              <Button
                label={tx('Try Again', 'फेरि प्रयास गर्नुहोस्')}
                variant="outline"
                size="sm"
                onPress={() => {
                  invalidateMatches();
                  setReloadKey((value) => value + 1);
                }}
              />
            </View>
          ) : (
            <EmptyState
              emoji="⚽"
              title={tx('No matches found', 'कुनै खेल भेटिएन')}
              subtitle={
                filterTab === 'all'
                  ? tx(
                      'Challenge another team to schedule your next match.',
                      'अर्को टोलीलाई चुनौती दिनुहोस् र आफ्नो अर्को खेल तालिकाबद्ध गर्नुहोस्।',
                    )
                  : tx(`No ${filterTab} matches yet.`, `अहिलेसम्म ${filterTab} खेल छैन।`)
              }
            />
          )
        }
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
  title: { fontSize: 18, fontWeight: 'bold' },
  container: { flex: 1, paddingHorizontal: 16 },
  statsRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  filterSelect: { width: control.selectRowWidth, marginBottom: 14 },
  matchCard: { borderRadius: radii.md, borderWidth: 1, padding: 12, marginBottom: 12 },
  rowPressed: { opacity: 0.9 },
  cardTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  matchTitle: { fontSize: 14.5 },
  meta: { fontSize: 11.5, marginTop: 4 },
  score: { fontSize: 13, fontWeight: 'bold', marginTop: 4 },
  offlineBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.sm,
  },
  offlineText: { flex: 1, fontSize: fontSize.caption },
  errorBlock: { alignItems: 'center', gap: 10, marginTop: 12 },
});

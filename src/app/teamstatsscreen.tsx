import React, { useCallback, useMemo, useRef, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, RefreshControl } from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { cachedRpc, invalidateRpc } from '@/lib/queries';
import { queryWithCache, invalidateCache } from '@/lib/query-cache';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useNetworkStatus } from '@/hooks/use-network-status';
import {
  Screen,
  MetricCard,
  SectionTitle,
  Button,
  IconButton,
  StatusPill,
  type StatusTone,
  EmptyState,
  ErrorState,
  Chip,
} from '@/components/ui';
import { useTheme } from '@/theme/theme-context';
import { control } from '@/theme/colors';
import { ListSkeleton } from '@/components/shimmer';
import { useLanguage } from '@/lib/i18n';

type TeamStatsRow = {
  played: number;
  won: number;
  lost: number;
  draw: number;
  late_cancels: number;
  r_count: number;
  rating_avg: number | null;
  reliability_pct: number | null;
  sportsmanship_avg?: number | null;
  punctuality_avg?: number | null;
  skill_avg?: number | null;
};

type MyTeamChoice = {
  team_id: string;
  name: string;
};

/** Short freshness window for hot stat reads — balances 2G data saving with freshness. */
const STATS_TTL_MS = 20_000;

/** Cache keys for the table reads (team_stats is a view, not an RPC, so queryWithCache wraps it). */
const statsCacheKey = (teamId: string) => `team:stats:${teamId}`;
const teamNameCacheKey = (teamId: string) => `team:name:${teamId}`;

/** Drop cached team stats/name for a team so the next read refetches (call after a result update). */
export function invalidateTeamStatsCache(teamId: string): void {
  invalidateCache(statsCacheKey(teamId));
  invalidateCache(teamNameCacheKey(teamId));
  invalidateRpc('list_my_teams');
}

function winRateTone(won: number, played: number): StatusTone {
  if (played <= 0) return 'muted';
  const pct = (won / played) * 100;
  if (pct >= 50) return 'success';
  if (pct >= 30) return 'warn';
  return 'danger';
}

function reliabilityTone(reliability: number | null | undefined): StatusTone {
  if (reliability == null) return 'muted';
  const pct = Number(reliability);
  if (pct >= 80) return 'success';
  if (pct >= 50) return 'warn';
  return 'danger';
}

export default function TeamStatisticsScreen() {
  const { colors, spacing, radii, fontSize } = useTheme();
  const navigation = useAppNavigation();
  const { isOnline } = useNetworkStatus();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
  const styles = useMemo(
    () =>
      StyleSheet.create({
        header: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.sm,
          paddingHorizontal: spacing.base,
          paddingVertical: spacing.md,
        },
        headerTitle: { flex: 1 },
        title: { fontSize: fontSize.h3, fontWeight: '700', color: colors.text },
        container: { flex: 1, paddingHorizontal: spacing.base },
        offline: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.sm,
          backgroundColor: colors.warningSoft,
          borderRadius: radii.md,
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.sm,
          marginBottom: spacing.md,
        },
        offlineText: { color: colors.warningAccent, fontSize: fontSize.small, fontWeight: '600', flex: 1 },
        chipRow: { gap: spacing.sm, paddingBottom: spacing.lg },
        teamName: { fontSize: fontSize.note, fontWeight: '600', color: colors.textMuted, marginBottom: spacing.md },
        chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.base },
        metricsGrid: { flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap', marginBottom: spacing.base },
        actionsRow: {
          flexDirection: 'row',
          gap: spacing.sm,
          flexWrap: 'wrap',
          marginTop: spacing.lg,
          marginBottom: spacing.xxxl,
        },
      }),
    [colors, spacing, radii, fontSize],
  );

  const params = useLocalSearchParams<{ teamId?: string; id?: string }>();
  const initialTeamId = params.teamId ?? params.id ?? '';
  const [selectedTeamId, setSelectedTeamId] = useState(initialTeamId);
  const [myTeams, setMyTeams] = useState<MyTeamChoice[]>([]);
  const [stats, setStats] = useState<TeamStatsRow | null>(null);
  const [teamName, setTeamName] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [emptyMsg, setEmptyMsg] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const hasDataRef = useRef(false);
  // Manual refresh/retry bypasses the short-TTL cache; plain re-focus reuses it.
  const forceFreshRef = useRef(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading((prev) => (hasDataRef.current ? prev : true));
      void reloadKey;
      const forceFresh = forceFreshRef.current;
      forceFreshRef.current = false;
      setErrorMsg(null);
      setEmptyMsg(null);
      if (!isSupabaseConfigured) {
        setStats(null);
        hasDataRef.current = false;
        setErrorMsg(tx('Team statistics are temporarily unavailable.', 'टोली तथ्याङ्क अस्थायी रूपमा उपलब्ध छैन।'));
        setLoading(false);
        setRefreshing(false);
        return () => {
          active = false;
        };
      }
      void (async () => {
        try {
          const { data: auth } = await supabase.auth.getUser();
          let choices: MyTeamChoice[] = [];
          if (auth.user) {
            const myTeamsRes = await cachedRpc<MyTeamChoice[]>('list_my_teams', undefined, STATS_TTL_MS, undefined, forceFresh);
            if (!myTeamsRes.error && myTeamsRes.data) {
              choices = (myTeamsRes.data as MyTeamChoice[]).map((t) => ({
                team_id: t.team_id,
                name: t.name,
              }));
            }
          }
          const targetId = selectedTeamId || initialTeamId || choices[0]?.team_id || '';
          if (!targetId) {
            if (active) {
              setMyTeams([]);
              setStats(null);
              hasDataRef.current = false;
              setEmptyMsg(tx('Join or create a team to see its statistics.', 'तथ्याङ्क हेर्न टोलीमा जोडिनुहोस् वा नयाँ टोली बनाउनुहोस्।'));
            }
            return;
          }

          const statsKey = statsCacheKey(targetId);
          const nameKey = teamNameCacheKey(targetId);
          if (forceFresh) invalidateCache(statsKey);
          // Resolve the display name from the cached team list first; only hit the
          // teams table when the selected team is not among my teams (e.g. deep link).
          const nameFromChoices = choices.find((c) => c.team_id === targetId)?.name ?? '';
          if (!nameFromChoices && forceFresh) invalidateCache(nameKey);
          const [nextStats, resolvedName] = await Promise.all([
            queryWithCache<TeamStatsRow | null>(
              statsKey,
              async () => {
                const res = await supabase
                  .from('team_stats')
                  .select('played, won, lost, draw, late_cancels, r_count, rating_avg, reliability_pct, sportsmanship_avg, punctuality_avg, skill_avg')
                  .eq('team_id', targetId)
                  .maybeSingle();
                if (res.error) throw res.error;
                return (res.data as TeamStatsRow | null) ?? null;
              },
              { ttlMs: STATS_TTL_MS },
            ),
            nameFromChoices
              ? Promise.resolve(nameFromChoices)
              : queryWithCache<string>(
                  nameKey,
                  async () => {
                    const res = await supabase.from('teams').select('name').eq('id', targetId).maybeSingle();
                    if (res.error) throw res.error;
                    return res.data?.name ?? '';
                  },
                  { ttlMs: STATS_TTL_MS },
                ),
          ]);
          if (!active) return;
          const name = resolvedName;

          setMyTeams(choices);
          if (targetId !== selectedTeamId) setSelectedTeamId(targetId);
          setStats(nextStats);
          hasDataRef.current = nextStats !== null;
          setTeamName(name || tx('This team', 'यो टोली'));
        } catch (error) {
          if (active) {
            setStats(null);
            hasDataRef.current = false;
            setErrorMsg(friendlyError(error));
          }
        } finally {
          if (active) {
            setLoading(false);
            setRefreshing(false);
          }
        }
      })();
      return () => {
        active = false;
      };
    }, [initialTeamId, selectedTeamId, reloadKey]),
  );

  const requestReload = useCallback(() => {
    forceFreshRef.current = true;
    setReloadKey((value) => value + 1);
  }, []);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    requestReload();
  }, [requestReload]);

  const winRateText = stats && stats.played > 0 ? `${Math.round((stats.won / stats.played) * 100)}%` : '—';

  return (
    <Screen
      header={
        <View style={styles.header}>
          <IconButton
            icon="chevron-back"
            accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')}
            onPress={navigation.goBack}
          />
          <View style={styles.headerTitle}>
            <Text style={styles.title}>{tx('Team Statistics', 'टोली तथ्याङ्क')}</Text>
          </View>
          <IconButton
            icon="refresh"
            accessibilityLabel={tx('Refresh statistics', 'तथ्याङ्क रिफ्रेस गर्नुहोस्')}
            onPress={requestReload}
            disabled={refreshing}
          />
        </View>
      }
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        style={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
      >
        {!isOnline && (stats !== null || myTeams.length > 0) ? (
          <View style={styles.offline} accessibilityRole="alert">
            <Ionicons name="cloud-offline-outline" size={control.iconMd} color={colors.warningAccent} />
            <Text style={styles.offlineText}>
              {tx('Offline — showing cached statistics.', 'अफलाइन — भण्डारित तथ्याङ्क देखाइँदैछ।')}
            </Text>
          </View>
        ) : null}

        {loading ? (
          <ListSkeleton rows={4} />
        ) : errorMsg ? (
          <ErrorState
            title={tx('Could not load statistics', 'तथ्याङ्क लोड गर्न सकिएन')}
            message={errorMsg}
            retryLabel={tx('Try Again', 'फेरि प्रयास गर्नुहोस्')}
            onRetry={requestReload}
          />
        ) : emptyMsg ? (
          <EmptyState
            emoji="🏟️"
            title={tx('No team selected', 'कुनै टोली छानिएको छैन')}
            subtitle={emptyMsg}
            actions={
              <Button
                label={tx('Create or Join Team', 'टोली बनाउनुहोस् वा जोडिनुहोस्')}
                variant="primary"
                size="sm"
                onPress={() => navigation.navigate('MyTeams')}
              />
            }
          />
        ) : (
          <>
            {myTeams.length > 1 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                {myTeams.map((t) => {
                  const active = t.team_id === selectedTeamId;
                  return (
                    <Chip
                      key={t.team_id}
                      label={t.name}
                      selected={active}
                      onPress={() => {
                        if (t.team_id !== selectedTeamId) {
                          setSelectedTeamId(t.team_id);
                          requestReload();
                        }
                      }}
                    />
                  );
                })}
              </ScrollView>
            ) : null}

            <Text style={styles.teamName}>{teamName}</Text>

            <View style={styles.chipsWrap} accessibilityRole="summary">
              <StatusPill
                label={`${tx('Win rate', 'जित प्रतिशत')} ${winRateText}`}
                tone={winRateTone(stats?.won ?? 0, stats?.played ?? 0)}
                icon="trophy-outline"
              />
              <StatusPill
                label={`${tx('Reliability', 'विश्वसनीयता')} ${
                  stats?.reliability_pct == null ? '—' : `${Math.round(Number(stats.reliability_pct))}%`
                }`}
                tone={reliabilityTone(stats?.reliability_pct)}
                icon="shield-checkmark-outline"
              />
            </View>

            <View style={styles.metricsGrid}>
              <MetricCard label={tx('Played', 'खेलेका')} value={stats?.played ?? 0} />
              <MetricCard label={tx('Won', 'जिते')} value={stats?.won ?? 0} />
              <MetricCard label={tx('Drawn', 'बराबरी')} value={stats?.draw ?? 0} />
              <MetricCard label={tx('Lost', 'हारे')} value={stats?.lost ?? 0} />
            </View>

            <SectionTitle title={tx('Performance & Ratings', 'प्रदर्शन र मूल्याङ्कन')} />
            <InfoRow
              label={tx('Average rating', 'औसत मूल्याङ्कन')}
              value={stats?.rating_avg == null ? '—' : `${Number(stats.rating_avg).toFixed(2)} ★`}
            />
            <InfoRow
              label={tx('Sportsmanship', 'खेल भावना')}
              value={stats?.sportsmanship_avg == null ? '—' : `${Number(stats.sportsmanship_avg).toFixed(1)} / 5`}
            />
            <InfoRow
              label={tx('Punctuality', 'समयबद्धता')}
              value={stats?.punctuality_avg == null ? '—' : `${Number(stats.punctuality_avg).toFixed(1)} / 5`}
            />
            <InfoRow
              label={tx('Match skill', 'खेलीय क्षमता')}
              value={stats?.skill_avg == null ? '—' : `${Number(stats.skill_avg).toFixed(1)} / 5`}
            />
            <InfoRow label={tx('Ratings received', 'प्राप्त मूल्याङ्कन')} value={String(stats?.r_count ?? 0)} />
            <InfoRow label={tx('Late cancellations', 'ढिलो रद्द')} value={String(stats?.late_cancels ?? 0)} />

            {selectedTeamId ? (
              <View style={styles.actionsRow}>
                <Button
                  label={tx('Match History', 'खेल इतिहास')}
                  variant="outline"
                  size="sm"
                  onPress={() => navigation.navigate('TeamMatches', { teamId: selectedTeamId })}
                />
                <Button
                  label={tx('Detailed Reviews', 'विस्तृत समीक्षा')}
                  variant="outline"
                  size="sm"
                  onPress={() => navigation.navigate('TeamDetailedRating', { teamId: selectedTeamId })}
                />
                <Button
                  label={tx('Team Profile', 'टोली प्रोफाइल')}
                  variant="primary"
                  size="sm"
                  onPress={() => navigation.navigate('TeamProfileDetail', { id: selectedTeamId })}
                />
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  const { colors, spacing, fontSize } = useTheme();
  return (
    <View
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        alignItems: 'center',
        paddingVertical: spacing.md,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: colors.border,
      }}
    >
      <Text style={{ fontSize: fontSize.small, color: colors.textMuted }}>{label}</Text>
      <Text style={{ fontSize: fontSize.body, fontWeight: '700', color: colors.text }}>{value}</Text>
    </View>
  );
}

import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, RefreshControl } from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { Screen, MetricCard, SectionTitle, Button } from '@/components/ui';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';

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

export default function TeamStatisticsScreen() {
  const colors = useThemeColors();
  const navigation = useAppNavigation();
  const styles = useMemo(
    () =>
      StyleSheet.create({
        header: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: 16,
          paddingVertical: 12,
        },
        headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
        backBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
        title: { fontSize: 18, fontWeight: 'bold', color: colors.text },
        container: { flex: 1, paddingHorizontal: 16 },
        chipRow: { gap: 8, paddingBottom: 14 },
        chip: {
          backgroundColor: colors.surface,
          borderRadius: 16,
          paddingHorizontal: 12,
          paddingVertical: 7,
          borderWidth: 1,
          borderColor: colors.border,
        },
        chipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
        chipText: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },
        chipTextActive: { color: colors.onPrimary, fontWeight: '700' },
        metricsGrid: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginBottom: 16 },
        statLabel: { fontSize: 13, fontWeight: '600' },
        actionsRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 18, marginBottom: 28 },
        empty: { color: colors.textMuted, textAlign: 'center', paddingVertical: 28 },
        retry: { alignSelf: 'center', marginTop: 12 },
      }),
    [colors],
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
  const [reloadKey, setReloadKey] = useState(0);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading((prev) => (stats === null ? true : prev));
      void reloadKey;
      setErrorMsg(null);
      if (!isSupabaseConfigured) {
        setStats(null);
        setErrorMsg('Team statistics are temporarily unavailable.');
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
            const myTeamsRes = await supabase.rpc('list_my_teams');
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
              setErrorMsg('Join or create a team to see its statistics.');
            }
            return;
          }

          const [statsResult, teamResult] = await Promise.all([
            supabase
              .from('team_stats')
              .select('played, won, lost, draw, late_cancels, r_count, rating_avg, reliability_pct, sportsmanship_avg, punctuality_avg, skill_avg')
              .eq('team_id', targetId)
              .maybeSingle(),
            supabase.from('teams').select('name').eq('id', targetId).maybeSingle(),
          ]);
          if (statsResult.error) throw statsResult.error;
          if (!active) return;

          setMyTeams(choices);
          if (targetId !== selectedTeamId) setSelectedTeamId(targetId);
          setStats((statsResult.data as TeamStatsRow | null) ?? null);
          setTeamName(teamResult.data?.name ?? choices.find((c) => c.team_id === targetId)?.name ?? 'This team');
        } catch (error) {
          if (active) {
            setStats(null);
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
    }, [initialTeamId, selectedTeamId, reloadKey, stats]),
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    setReloadKey((value) => value + 1);
  }, []);

  return (
    <Screen
      header={
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Go back"
              style={styles.backBtn}
              onPress={navigation.goBack}
            >
              <Ionicons name="chevron-back" size={24} color={colors.accent} />
            </TouchableOpacity>
            <Text style={styles.title}>Team Statistics</Text>
          </View>
          <View style={{ width: 24 }} />
        </View>
      }
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        style={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
      >
        {loading ? (
          <ListSkeleton rows={4} />
        ) : errorMsg ? (
          <View>
            <Text style={styles.empty}>{errorMsg}</Text>
            {selectedTeamId ? (
              <Button
                label="Try Again"
                variant="outline"
                size="sm"
                onPress={() => setReloadKey((value) => value + 1)}
                style={styles.retry}
              />
            ) : (
              <Button
                label="Create or Join Team"
                variant="primary"
                size="sm"
                onPress={() => navigation.navigate('MyTeams')}
                style={styles.retry}
              />
            )}
          </View>
        ) : (
          <>
            {myTeams.length > 1 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                {myTeams.map((t) => {
                  const active = t.team_id === selectedTeamId;
                  return (
                    <TouchableOpacity
                      key={t.team_id}
                      style={[styles.chip, active && styles.chipActive]}
                      onPress={() => {
                        if (t.team_id !== selectedTeamId) {
                          setSelectedTeamId(t.team_id);
                          setReloadKey((v) => v + 1);
                        }
                      }}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>{t.name}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            ) : null}

            <Text style={[styles.statLabel, { color: colors.textMuted, marginBottom: 10 }]}>{teamName}</Text>
            <View style={styles.metricsGrid}>
              <MetricCard label="Played" value={stats?.played ?? 0} />
              <MetricCard label="Won" value={stats?.won ?? 0} />
              <MetricCard label="Drawn" value={stats?.draw ?? 0} />
              <MetricCard label="Lost" value={stats?.lost ?? 0} />
            </View>

            <SectionTitle title="Performance & Ratings" />
            <InfoRow
              label="Win rate"
              value={stats && stats.played > 0 ? `${Math.round((stats.won / stats.played) * 100)}%` : '—'}
            />
            <InfoRow
              label="Average rating"
              value={stats?.rating_avg == null ? '—' : `${Number(stats.rating_avg).toFixed(2)} ★`}
            />
            <InfoRow
              label="Sportsmanship"
              value={stats?.sportsmanship_avg == null ? '—' : `${Number(stats.sportsmanship_avg).toFixed(1)} / 5`}
            />
            <InfoRow
              label="Punctuality"
              value={stats?.punctuality_avg == null ? '—' : `${Number(stats.punctuality_avg).toFixed(1)} / 5`}
            />
            <InfoRow
              label="Match skill"
              value={stats?.skill_avg == null ? '—' : `${Number(stats.skill_avg).toFixed(1)} / 5`}
            />
            <InfoRow label="Ratings received" value={String(stats?.r_count ?? 0)} />
            <InfoRow
              label="Reliability"
              value={stats?.reliability_pct == null ? '—' : `${Math.round(Number(stats.reliability_pct))}%`}
            />
            <InfoRow label="Late cancellations" value={String(stats?.late_cancels ?? 0)} />

            {selectedTeamId ? (
              <View style={styles.actionsRow}>
                <Button
                  label="Match History"
                  variant="outline"
                  size="sm"
                  onPress={() => navigation.navigate('TeamMatches', { teamId: selectedTeamId })}
                />
                <Button
                  label="Detailed Reviews"
                  variant="outline"
                  size="sm"
                  onPress={() => navigation.navigate('TeamDetailedRating', { teamId: selectedTeamId })}
                />
                <Button
                  label="Team Profile"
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
  const colors = useThemeColors();
  return (
    <View
      style={{
        flexDirection: 'row',
        justifyContent: 'space-between',
        paddingVertical: 10,
        borderBottomWidth: 1,
        borderBottomColor: colors.border,
      }}
    >
      <Text style={{ fontSize: 12, color: colors.textMuted }}>{label}</Text>
      <Text style={{ fontSize: 14, fontWeight: 'bold', color: colors.text }}>{value}</Text>
    </View>
  );
}

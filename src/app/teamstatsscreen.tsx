import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { Screen, MetricCard, SectionTitle, Button } from '@/components/ui';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';

/**
 * Team statistics.
 *
 * The previous implementation ran `select('*').single()` against `team_stats` with no
 * filter — that query errors as soon as the viewer can see more than one team — and
 * then read columns that do not exist (`matches`/`wins`/`losses` instead of
 * `played`/`won`/`lost`), so every number rendered as 0. This version reads the
 * active team's row and uses the real column names.
 */
type TeamStatsRow = {
  played: number;
  won: number;
  lost: number;
  draw: number;
  late_cancels: number;
  r_count: number;
  rating_avg: number | null;
  reliability_pct: number | null;
};

export default function TeamStatisticsScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
    header: { paddingHorizontal: 16, paddingVertical: 12 },
    title: { fontSize: 18, fontWeight: 'bold' },
    container: { flex: 1, paddingHorizontal: 16 },
    metricsGrid: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginBottom: 16 },
    statRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border },
    statLabel: { fontSize: 12 },
    statValue: { fontSize: 14, fontWeight: 'bold' },
    empty: { color: colors.textMuted, textAlign: 'center', paddingVertical: 28 },
    retry: { alignSelf: 'center', marginTop: 12 },
  }), [colors]);

  const params = useLocalSearchParams<{ teamId?: string; id?: string }>();
  const [teamId, setTeamId] = useState(params.teamId ?? params.id ?? '');
  const [stats, setStats] = useState<TeamStatsRow | null>(null);
  const [teamName, setTeamName] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    void reloadKey; // nonce: incrementing forces this effect to re-run on retry
    setErrorMsg(null);
    if (!isSupabaseConfigured) {
      setStats(null);
      setErrorMsg('Team statistics are temporarily unavailable.');
      setLoading(false);
      return () => { active = false; };
    }
    void (async () => {
      try {
        let id = params.teamId ?? params.id ?? '';
        if (!id) {
          // No team in the route: fall back to the first team the viewer belongs to.
          const { data: auth } = await supabase.auth.getUser();
          if (!auth.user) throw new Error('Sign in to see team statistics.');
          const { data: membership, error: membershipError } = await supabase
            .from('team_members')
            .select('team_id')
            .eq('user_id', auth.user.id)
            .order('joined_at')
            .limit(1)
            .maybeSingle();
          if (membershipError) throw membershipError;
          id = membership?.team_id ?? '';
        }
        if (!id) {
          if (active) { setStats(null); setTeamId(''); setErrorMsg('Join or create a team to see its statistics.'); }
          return;
        }
        const [statsResult, teamResult] = await Promise.all([
          supabase.from('team_stats').select('played, won, lost, draw, late_cancels, r_count, rating_avg, reliability_pct').eq('team_id', id).maybeSingle(),
          supabase.from('teams').select('name').eq('id', id).maybeSingle(),
        ]);
        if (statsResult.error) throw statsResult.error;
        if (!active) return;
        setTeamId(id);
        setStats((statsResult.data as TeamStatsRow | null) ?? null);
        setTeamName(teamResult.data?.name ?? 'This team');
      } catch (error) {
        if (active) { setStats(null); setErrorMsg(friendlyError(error)); }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, [params.teamId, params.id, reloadKey]));

  return (
    <Screen header={<View style={styles.header}>
      <Text style={[styles.title, { color: colors.text }]}>Team Statistics</Text>
    </View>}>
      <ScrollView showsVerticalScrollIndicator={false} style={styles.container}>
        {loading ? (
          <ListSkeleton rows={4} />
        ) : errorMsg ? (
          <View>
            <Text style={styles.empty}>{errorMsg}</Text>
            {teamId ? <Button label="Try Again" variant="outline" size="sm" onPress={() => setReloadKey((value) => value + 1)} style={styles.retry} /> : null}
          </View>
        ) : (
          <>
            <Text style={[styles.statLabel, { color: colors.textMuted, marginBottom: 10 }]}>{teamName}</Text>
            <View style={styles.metricsGrid}>
              <MetricCard label="Played" value={stats?.played ?? 0} />
              <MetricCard label="Won" value={stats?.won ?? 0} />
              <MetricCard label="Drawn" value={stats?.draw ?? 0} />
              <MetricCard label="Lost" value={stats?.lost ?? 0} />
            </View>

            <SectionTitle title="Performance" />
            <InfoRow label="Win rate" value={stats && stats.played > 0 ? `${Math.round((stats.won / stats.played) * 100)}%` : '—'} />
            <InfoRow label="Average rating" value={stats?.rating_avg == null ? '—' : Number(stats.rating_avg).toFixed(2)} />
            <InfoRow label="Ratings received" value={String(stats?.r_count ?? 0)} />
            <InfoRow label="Reliability" value={stats?.reliability_pct == null ? '—' : `${Math.round(Number(stats.reliability_pct))}%`} />
            <InfoRow label="Late cancellations" value={String(stats?.late_cancels ?? 0)} />
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  const colors = useThemeColors();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border }}>
      <Text style={{ fontSize: 12, color: colors.textMuted }}>{label}</Text>
      <Text style={{ fontSize: 14, fontWeight: 'bold', color: colors.text }}>{value}</Text>
    </View>
  );
}

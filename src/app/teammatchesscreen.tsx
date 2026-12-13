import React, { useCallback, useState } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { z } from 'zod';
import { supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { radii } from '@/theme/colors';
import { useThemeColors } from '@/theme/theme-context';
import { Screen, MetricCard, SectionTitle, Skeleton, Button } from '@/components/ui';
import { listPerfProps } from '@/lib/list-perf';

type MyMatch = {
  match_id: string;
  status: string;
  starts_at: string;
  ground_name: string;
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
  team_a: string;
  team_b: string;
  team_a_row: { name: string } | { name: string }[] | null;
  team_b_row: { name: string } | { name: string }[] | null;
  match_results: { a_primary: number | null; b_primary: number | null; winner: string; status: string } | { a_primary: number | null; b_primary: number | null; winner: string; status: string }[] | null;
};

export default function TeamMatchesScreen() {
  const router = useRouter();
  const { teamId } = useLocalSearchParams<{ teamId?: string }>();
  const colors = useThemeColors();
  const [matches, setMatches] = useState<MyMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({ wins: 0, draws: 0, losses: 0 });
  const [errorMsg, setErrorMsg] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useFocusEffect(useCallback(() => {
    let active = true;
    void reloadKey;
    setLoading(true);
    setErrorMsg('');
    void (async () => {
      let rows: MyMatch[];
      if (teamId) {
        if (!z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i).safeParse(teamId).success) throw new Error('Invalid team.');
        const { data, error } = await supabase.from('matches')
          .select('id, status, starts_at, ground_name, team_a, team_b, team_a_row:teams!matches_team_a_fkey(name), team_b_row:teams!matches_team_b_fkey(name), match_results(a_primary, b_primary, winner, status)')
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
            my_team_name: (isTeamA ? teamA?.name : teamB?.name) ?? 'Team',
            opponent_name: (isTeamA ? teamB?.name : teamA?.name) ?? 'Opponent',
            my_score: confirmed ? (isTeamA ? result.a_primary : result.b_primary) : null,
            opponent_score: confirmed ? (isTeamA ? result.b_primary : result.a_primary) : null,
            result: winner === 'draw' ? 'draw' : winner === 'no_result' ? 'no_result' : winner ? ((winner === 'team_a') === isTeamA ? 'won' : 'lost') : null,
          };
        });
      } else {
        const [upcomingRes, playedRes] = await Promise.all([
          supabase.rpc('list_my_matches', { p_tab: 'upcoming', p_limit: 30, p_offset: 0 }),
          supabase.rpc('list_my_matches', { p_tab: 'played', p_limit: 30, p_offset: 0 }),
        ]);
        if (upcomingRes.error) throw upcomingRes.error;
        if (playedRes.error) throw playedRes.error;
        rows = [...(upcomingRes.data ?? []), ...(playedRes.data ?? [])] as MyMatch[];
      }
      if (!active) return;
      setMatches(rows.sort((a, b) => b.starts_at.localeCompare(a.starts_at)).slice(0, 20));
      setStats({
        wins: rows.filter((row) => row.result === 'won').length,
        draws: rows.filter((row) => row.result === 'draw').length,
        losses: rows.filter((row) => row.result === 'lost').length,
      });
    })().catch((cause: unknown) => {
      if (active) { setMatches([]); setStats({ wins: 0, draws: 0, losses: 0 }); setErrorMsg(friendlyError(cause)); }
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [teamId, reloadKey]));

  const statusVariant = (row: MyMatch) => {
    if (row.result === 'won') return { label: 'Won', color: colors.success, bg: colors.successSoft };
    if (row.result === 'lost') return { label: 'Lost', color: colors.danger, bg: colors.dangerSoft };
    if (row.result === 'draw') return { label: 'Draw', color: colors.textSecondary, bg: colors.warningSoft };
    if (row.status === 'cancelled') return { label: 'Cancelled', color: colors.textMuted, bg: colors.surfaceMuted };
    return { label: row.status, color: colors.textSecondary, bg: colors.warningSoft };
  };

  return (
    <Screen header={<View style={styles.header}>
      <Text style={[styles.title, { color: colors.text }]}>Team Matches</Text>
    </View>}>
      <FlatList
        showsVerticalScrollIndicator={false}
        style={styles.container}
        data={matches}
        keyExtractor={(m) => m.match_id}
        {...listPerfProps}
        ListHeaderComponent={
          <>
            <View style={styles.statsRow}>
              <MetricCard label="Wins" value={stats.wins} />
              <MetricCard label="Draws" value={stats.draws} />
              <MetricCard label="Losses" value={stats.losses} />
            </View>
            <SectionTitle title="Recent Matches" subtitle={`${matches.length} matches`} />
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
            <Text style={{ color: colors.textMuted, marginTop: 12 }}>No matches yet.</Text>
          )
        }
        renderItem={({ item: m }) => {
          const badge = statusVariant(m);
          return (
            <TouchableOpacity
              style={[styles.matchCard, { backgroundColor: colors.surface, borderColor: colors.border }]}
              onPress={() => router.push({ pathname: '/matchdetailsscreen', params: { id: m.match_id } } as any)}
            >
              <Text style={[styles.matchTitle, { color: colors.text, fontWeight: 'bold' }]} numberOfLines={1}>
                {m.my_team_name} vs {m.opponent_name}
              </Text>
              <Text style={[styles.meta, { color: colors.textSecondary }]}>
                {new Date(m.starts_at).toLocaleDateString('en-NP', { day: 'numeric', month: 'short' })} · {m.ground_name}
              </Text>
              {m.my_score != null && m.opponent_score != null ? (
                <Text style={[styles.score, { color: colors.accent }]}>{m.my_score} - {m.opponent_score}</Text>
              ) : null}
              <View style={[styles.statusBadge, { backgroundColor: badge.bg }]}>
                <Text style={[styles.statusText, { color: badge.color }]}>{badge.label}</Text>
              </View>
            </TouchableOpacity>
          );
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingVertical: 12 },
  title: { fontSize: 18, fontWeight: 'bold' },
  container: { flex: 1, paddingHorizontal: 16 },
  statsRow: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  matchCard: { borderRadius: radii.md, borderWidth: 1, padding: 12, marginBottom: 10 },
  matchTitle: { fontSize: 14 },
  meta: { fontSize: 11, marginTop: 4 },
  score: { fontSize: 13, fontWeight: 'bold', marginTop: 4 },
  statusBadge: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 4, borderRadius: radii.sm, marginTop: 6 },
  statusText: { fontSize: 10, fontWeight: 'bold' },
  errorBlock: { alignItems: 'center', gap: 10, marginTop: 12 },
});

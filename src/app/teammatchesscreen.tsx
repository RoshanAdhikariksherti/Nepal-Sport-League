import React, { useEffect, useState } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { radii } from '@/theme/colors';
import { useThemeColors } from '@/theme/theme-context';
import { Screen, MetricCard, SectionTitle, Skeleton } from '@/components/ui';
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

export default function TeamMatchesScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const [matches, setMatches] = useState<MyMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState({ wins: 0, draws: 0, losses: 0 });

  useEffect(() => {
    void (async () => {
      const [upcomingRes, playedRes] = await Promise.all([
        supabase.rpc('list_my_matches', { p_tab: 'upcoming', p_limit: 30, p_offset: 0 }),
        supabase.rpc('list_my_matches', { p_tab: 'played', p_limit: 30, p_offset: 0 }),
      ]);
      const upcoming = (!upcomingRes.error && upcomingRes.data ? upcomingRes.data : []) as MyMatch[];
      const played = (!playedRes.error && playedRes.data ? playedRes.data : []) as MyMatch[];

      const combined = [...upcoming, ...played]
        .sort((a, b) => b.starts_at.localeCompare(a.starts_at))
        .slice(0, 20);
      setMatches(combined);

      setStats({
        wins: played.filter((row) => row.result === 'won').length,
        draws: played.filter((row) => row.result === 'draw').length,
        losses: played.filter((row) => row.result === 'lost').length,
      });
      setLoading(false);
    })();
  }, []);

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
});

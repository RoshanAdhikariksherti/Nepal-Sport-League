import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { supabase } from '@/lib/supabase';
import { Screen, MetricCard, SectionTitle } from '@/components/ui';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';

type Stats = { matches: number; wins: number; draws: number; losses: number; goals_for?: number; goals_against?: number; rating_avg?: number };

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
}), [colors]);

  const [stats, setStats] = useState<Stats>({ matches: 0, wins: 0, draws: 0, losses: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      const { data } = await supabase.from('team_stats').select('*').single();
      if (data) setStats(data as Stats);
      setLoading(false);
    })();
  }, []);

  return (
    <Screen header={<View style={styles.header}>
      <Text style={[styles.title, { color: colors.text }]}>Team Statistics</Text>
    </View>}>
      <ScrollView showsVerticalScrollIndicator={false} style={styles.container}>
        {loading ? (
          <ListSkeleton rows={4} />
        ) : (
          <>
            <View style={styles.metricsGrid}>
              <MetricCard label="Matches" value={stats.matches} />
              <MetricCard label="Wins" value={stats.wins} />
              <MetricCard label="Draws" value={stats.draws} />
              <MetricCard label="Losses" value={stats.losses} />
            </View>

            <SectionTitle title="Performance" />
            <View style={styles.statRow}>
              <Text style={[styles.statLabel, { color: colors.textMuted }]}>Goals For</Text>
              <Text style={[styles.statValue, { color: colors.text }]}>{stats.goals_for || 0}</Text>
            </View>
            <View style={styles.statRow}>
              <Text style={[styles.statLabel, { color: colors.textMuted }]}>Goals Against</Text>
              <Text style={[styles.statValue, { color: colors.text }]}>{stats.goals_against || 0}</Text>
            </View>
            <View style={styles.statRow}>
              <Text style={[styles.statLabel, { color: colors.textMuted }]}>Win Rate</Text>
              <Text style={[styles.statValue, { color: colors.text }]}>
                {stats.matches > 0 ? `${Math.round((stats.wins / stats.matches) * 100)}%` : '0%'}
              </Text>
            </View>
            <View style={styles.statRow}>
              <Text style={[styles.statLabel, { color: colors.textMuted }]}>Avg Rating</Text>
              <Text style={[styles.statValue, { color: colors.text }]}>
                {stats.rating_avg?.toFixed(1) || 'N/A'}
              </Text>
            </View>
          </>
        )}
      </ScrollView>
    </Screen>
  );
}


import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { supabase } from '@/lib/supabase';
import { Screen, Card } from '@/components/ui';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';

type Standings = { id: string; team_name: string; position: number; points: number; played: number; wins: number; draws: number; losses: number; goals_for?: number; goals_against?: number };

export default function LeagueTableScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
  header: { paddingHorizontal: 16, paddingVertical: 12 },
  title: { fontSize: 18, fontWeight: 'bold' },
  container: { flex: 1, paddingHorizontal: 16 },
  tableCard: { padding: 12 },
  tableHeader: { flexDirection: 'row', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border },
  colPos: { flex: 0.5, fontSize: 11 },
  colTeam: { flex: 2, fontSize: 11 },
  colStat: { flex: 0.6, fontSize: 11, textAlign: 'center' },
  colPts: { flex: 0.6, fontSize: 11, textAlign: 'center' },
  tableRow: { flexDirection: 'row', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border },
}), [colors]);

  const [standings, setStandings] = useState<Standings[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      const { data } = await supabase.from('standings').select('*').order('points', { ascending: false });
      if (data) setStandings(data as Standings[]);
      setLoading(false);
    })();
  }, []);

  return (
    <Screen header={<View style={styles.header}>
      <Text style={[styles.title, { color: colors.text }]}>League Table</Text>
    </View>}>
      <ScrollView showsVerticalScrollIndicator={false} style={styles.container}>
        {loading ? (
          <ListSkeleton rows={5} />
        ) : (
          <Card style={styles.tableCard}>
            <View style={styles.tableHeader}>
              <Text style={[styles.colPos, { color: colors.textMuted }]}>#</Text>
              <Text style={[styles.colTeam, { color: colors.textMuted }]}>Team</Text>
              <Text style={[styles.colStat, { color: colors.textMuted }]}>P</Text>
              <Text style={[styles.colStat, { color: colors.textMuted }]}>W</Text>
              <Text style={[styles.colStat, { color: colors.textMuted }]}>D</Text>
              <Text style={[styles.colStat, { color: colors.textMuted }]}>L</Text>
              <Text style={[styles.colPts, { color: colors.textMuted }]}>Pts</Text>
            </View>
            {standings.map((s, idx) => (
              <View key={s.id} style={styles.tableRow}>
                <Text style={[styles.colPos, { color: colors.text }]}>{idx + 1}</Text>
                <Text style={[styles.colTeam, { color: colors.text, fontWeight: 'bold' }]}>{s.team_name}</Text>
                <Text style={[styles.colStat, { color: colors.text }]}>{s.played}</Text>
                <Text style={[styles.colStat, { color: colors.text }]}>{s.wins}</Text>
                <Text style={[styles.colStat, { color: colors.text }]}>{s.draws}</Text>
                <Text style={[styles.colStat, { color: colors.text }]}>{s.losses}</Text>
                <Text style={[styles.colPts, { color: colors.accent, fontWeight: 'bold' }]}>{s.points}</Text>
              </View>
            ))}
          </Card>
        )}
      </ScrollView>
    </Screen>
  );
}


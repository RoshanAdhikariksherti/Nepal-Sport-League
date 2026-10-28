import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { supabase } from '@/lib/supabase';
import { radii } from '@/theme/colors';
import { Screen, EmptyState } from '@/components/ui';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';

type Leaderboard = { id: string; display_name: string; points: number; matches_played: number };

export default function LeaderboardScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
  header: { paddingHorizontal: 16, paddingVertical: 12 },
  title: { fontSize: 18, fontWeight: 'bold' },
  container: { flex: 1, paddingHorizontal: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radii.md, backgroundColor: colors.surface, marginBottom: 8 },
  rank: { fontSize: 14, width: 30 },
  info: { flex: 1 },
  name: { fontSize: 14 },
  matches: { fontSize: 10, marginTop: 2 },
  points: { fontSize: 14 },
}), [colors]);

  const go = useAppNavigation();
  const [leaderboard, setLeaderboard] = useState<Leaderboard[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      const { data } = await supabase
        .from('leaderboard')
        .select('*')
        .order('points', { ascending: false })
        .limit(100);
      if (data) setLeaderboard(data as Leaderboard[]);
      setLoading(false);
    })();
  }, []);

  return (
    <Screen header={<View style={styles.header}>
      <Text style={[styles.title, { color: colors.text }]}>Leaderboard</Text>
    </View>}>
      <ScrollView showsVerticalScrollIndicator={false} style={styles.container}>
        {loading ? (
          <ListSkeleton rows={5} />
        ) : leaderboard.length > 0 ? (
          leaderboard.map((p, idx) => (
            <TouchableOpacity key={p.id} style={styles.row} onPress={() => go.navigate('SinglePlayerProfile', { id: p.id })}>
              <Text style={[styles.rank, { color: idx < 3 ? colors.accent : colors.textMuted, fontWeight: 'bold' }]}>#{idx + 1}</Text>
              <View style={styles.info}>
                <Text style={[styles.name, { color: colors.text, fontWeight: 'bold' }]}>{p.display_name}</Text>
                <Text style={[styles.matches, { color: colors.textMuted }]}>{p.matches_played} matches</Text>
              </View>
              <Text style={[styles.points, { color: colors.accent, fontWeight: 'bold' }]}>{p.points}</Text>
            </TouchableOpacity>
          ))
        ) : (
          <EmptyState emoji="🥇" title="No data" subtitle="Leaderboard will appear once matches start." />
        )}
      </ScrollView>
    </Screen>
  );
}


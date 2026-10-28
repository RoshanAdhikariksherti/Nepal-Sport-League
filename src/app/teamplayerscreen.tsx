import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { radii } from '@/theme/colors';
import { Screen, Avatar, EmptyState } from '@/components/ui';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';

type TeamPlayer = { id: string; display_name: string; role?: string; rating_avg?: number; joined_at?: string };

export default function TeamPlayersScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
  header: { paddingHorizontal: 16, paddingVertical: 12 },
  title: { fontSize: 18, fontWeight: 'bold' },
  container: { flex: 1, paddingHorizontal: 16 },
  playerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radii.md, backgroundColor: colors.surface, marginBottom: 10 },
  info: { flex: 1 },
  name: { fontSize: 14, fontWeight: 'bold' },
  role: { fontSize: 11, marginTop: 2 },
  rating: { fontSize: 11, fontWeight: 'bold' },
}), [colors]);

  const router = useRouter();
  const [players, setPlayers] = useState<TeamPlayer[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      const { data } = await supabase.from('team_players').select('player_id').limit(20);
      if (!data) return setLoading(false);
      const ids = data.map(d => d.player_id);
      const { data: profiles } = await supabase.from('profiles').select('*').in('id', ids);
      if (profiles) setPlayers(profiles as TeamPlayer[]);
      setLoading(false);
    })();
  }, []);

  return (
    <Screen header={<View style={styles.header}>
      <Text style={[styles.title, { color: colors.text }]}>Team Players</Text>
    </View>}>
      <ScrollView showsVerticalScrollIndicator={false} style={styles.container}>
        {loading ? (
          <ListSkeleton rows={4} />
        ) : players.length > 0 ? (
          players.map((p) => (
            <TouchableOpacity key={p.id} style={styles.playerRow} onPress={() => router.navigate({ pathname: '/singleplayerprofilescreen', params: { id: p.id } })}>
              <Avatar name={p.display_name} size="md" />
              <View style={styles.info}>
                <Text style={[styles.name, { color: colors.text }]}>{p.display_name}</Text>
                <Text style={[styles.role, { color: colors.textSecondary }]}>{p.role || 'Player'}</Text>
              </View>
              {p.rating_avg && <Text style={[styles.rating, { color: colors.accent }]}>⭐ {p.rating_avg.toFixed(1)}</Text>}
            </TouchableOpacity>
          ))
        ) : (
          <EmptyState emoji="👥" title="No players" subtitle="Invite players to your team." />
        )}
      </ScrollView>
    </Screen>
  );
}


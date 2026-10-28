import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { supabase } from '@/lib/supabase';
import { useThemeColors } from '@/theme/theme-context';
import { Screen, SectionTitle, Card } from '@/components/ui';
import { ListSkeleton } from '@/components/shimmer';

type Lineup = { id: string; display_name: string; position?: string; shirt_number?: number };

export default function LineupScreen() {
  const colors = useThemeColors();
  const [lineup, setLineup] = useState<Lineup[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      const { data } = await supabase.from('lineup').select('*').limit(11);
      if (data) {
        const ids = data.map(d => d.player_id);
        const { data: profiles } = await supabase.from('profiles').select('*').in('id', ids);
        if (profiles) setLineup(profiles as Lineup[]);
      }
      setLoading(false);
    })();
  }, []);

  const groupByPosition = (name: string) =>
    lineup.filter(p => p.position?.toLowerCase() === name.toLowerCase());

  const gks = groupByPosition('goalkeeper');
  const defs = groupByPosition('defender');
  const mids = groupByPosition('midfielder');
  const fws = groupByPosition('forward');

  return (
    <Screen header={<View style={styles.header}>
      <Text style={[styles.title, { color: colors.text }]}>Lineup</Text>
    </View>}>
      <ScrollView showsVerticalScrollIndicator={false} style={styles.container}>
        {loading ? (
          <ListSkeleton rows={4} />
        ) : (
          <>
            {[
              { label: 'Goalkeepers', players: gks, subtitle: `${gks.length} players` },
              { label: 'Defenders', players: defs, subtitle: `${defs.length} players` },
              { label: 'Midfielders', players: mids, subtitle: `${mids.length} players` },
              { label: 'Forwards', players: fws, subtitle: `${fws.length} players` },
            ].map((group) => (
              group.players.length > 0 ? (
                <View key={group.label}>
                  <SectionTitle title={group.label} subtitle={group.subtitle} />
                  {group.players.map((p) => (
                    <Card key={p.id} style={styles.playerRow}>
                      <Text style={[styles.number, { color: colors.primary }]}>{p.shirt_number || '?'}</Text>
                      <Text style={[styles.name, { color: colors.text }]}>{p.display_name}</Text>
                      <Text style={[styles.pos, { color: colors.textSecondary }]}>{p.position}</Text>
                    </Card>
                  ))}
                </View>
              ) : null
            ))}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingVertical: 12 },
  title: { fontSize: 18, fontWeight: 'bold' },
  container: { flex: 1, paddingHorizontal: 16 },
  playerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, marginBottom: 6 },
  number: { fontSize: 16, fontWeight: 'bold', width: 30 },
  name: { flex: 1, fontSize: 14 },
  pos: { fontSize: 11, marginLeft: 8 },
});

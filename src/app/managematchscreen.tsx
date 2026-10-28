import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { supabase } from '@/lib/supabase';
import { useThemeColors } from '@/theme/theme-context';
import { writeDiagnosticLog } from '@/lib/diagnostics';
import { Screen, Card, Button, EmptyState, Skeleton } from '@/components/ui';
import { useAppNavigation } from '@/hooks/use-app-navigation';

type MyMatch = {
  match_id: string;
  status: string;
  starts_at: string;
  ground_name: string;
  my_team_name: string;
  opponent_name: string;
  cancel_reason: string | null;
};

export default function ManageMatchesScreen() {
  const go = useAppNavigation();
  const colors = useThemeColors();
  const [matches, setMatches] = useState<MyMatch[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');

  useEffect(() => {
    void (async () => {
      const tabs = ['upcoming', 'played', 'cancelled'] as const;
      const responses = await Promise.all(
        tabs.map((tab) => supabase.rpc('list_my_matches', { p_tab: tab, p_limit: 30, p_offset: 0 })),
      );
      const seen = new Set<string>();
      const rows: MyMatch[] = [];
      for (const res of responses) {
        if (res.error || !res.data) continue;
        for (const row of res.data as MyMatch[]) {
          if (!seen.has(row.match_id)) {
            seen.add(row.match_id);
            rows.push(row);
          }
        }
      }
      rows.sort((a, b) => b.starts_at.localeCompare(a.starts_at));
      setMatches(rows.slice(0, 50));
      setLoading(false);
    })();
  }, []);

  const handleCancel = async (id: string) => {
    setBusyId(id);
    const { error } = await supabase.rpc('cancel_match', {
      p_match_id: id,
      p_reason: 'Cancelled from manage matches',
    });
    setBusyId('');
    if (!error) {
      setMatches((prev) => prev.filter((m) => m.match_id !== id));
    } else {
      void writeDiagnosticLog('manage.matches.cancel', error);
    }
  };

  return (
    <Screen header={<View style={styles.header}>
      <Text style={[styles.title, { color: colors.text }]}>Manage Matches</Text>
    </View>}>
      <ScrollView showsVerticalScrollIndicator={false} style={styles.container}>
        {loading ? (
          <Skeleton lines={4} />
        ) : matches.length > 0 ? (
          matches.map((m) => (
            <Card key={m.match_id} style={styles.matchCard}>
              <Text style={[styles.title, { color: colors.text, fontWeight: 'bold' }]} numberOfLines={1}>
                {m.my_team_name} vs {m.opponent_name}
              </Text>
              <Text style={[styles.meta, { color: colors.textSecondary }]}>
                {new Date(m.starts_at).toLocaleString('en-NP', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {m.ground_name}
              </Text>
              <Text style={[styles.status, { color: m.status === 'cancelled' ? colors.textMuted : m.status === 'completed' ? colors.success : colors.textSecondary }]}>
                {m.status}{m.cancel_reason ? ` · ${m.cancel_reason}` : ''}
              </Text>
              <View style={styles.actions}>
                <Button label="View" variant="soft" size="sm" onPress={() => go.navigate('MatchDetails', { id: m.match_id })} />
                {m.status !== 'cancelled' && m.status !== 'completed' ? (
                  <Button
                    label={busyId === m.match_id ? 'Cancelling…' : 'Cancel match'}
                    variant="danger"
                    size="sm"
                    loading={busyId === m.match_id}
                    onPress={() => void handleCancel(m.match_id)}
                  />
                ) : null}
              </View>
            </Card>
          ))
        ) : (
          <EmptyState emoji="⚽" title="No matches" subtitle="Publish a match to get started." />
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingVertical: 12 },
  title: { fontSize: 18, fontWeight: 'bold' },
  container: { flex: 1, paddingHorizontal: 16 },
  matchCard: { padding: 12, marginBottom: 10 },
  meta: { fontSize: 11, marginTop: 4 },
  status: { fontSize: 10, fontWeight: 'bold', marginTop: 4 },
  actions: { flexDirection: 'row', gap: 6, marginTop: 8 },
});

import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, StyleSheet } from 'react-native';
import { supabase } from '@/lib/supabase';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useThemeColors } from '@/theme/theme-context';
import { Screen, EmptyState, Skeleton, Pill, Button } from '@/components/ui';
import Ionicons from '@expo/vector-icons/Ionicons';

type Played = {
  match_id: string;
  status: string;
  starts_at: string;
  ground_name: string;
  my_team_name: string;
  opponent_name: string;
  my_score: number | null;
  opponent_score: number | null;
  result: 'won' | 'lost' | 'draw' | 'no_result' | null;
  result_status: string | null;
};

function resultPill(result: Played['result']) {
  if (result === 'won') return { label: 'Won', variant: 'success' as const };
  if (result === 'lost') return { label: 'Lost', variant: 'danger' as const };
  if (result === 'draw') return { label: 'Draw', variant: 'muted' as const };
  if (result === 'no_result') return { label: 'No result', variant: 'warn' as const };
  return { label: 'Awaiting result', variant: 'warn' as const };
}

export default function ResultsScreen() {
  const colors = useThemeColors();
  const navigation = useAppNavigation();

  const styles = useMemo(() => StyleSheet.create({
    container: { paddingHorizontal: 16, paddingBottom: 32 },
    summary: { flexDirection: 'row', gap: 8, marginVertical: 12 },
    summaryCell: { flex: 1, backgroundColor: colors.surface, borderRadius: 10, borderWidth: 1, borderColor: colors.border, paddingVertical: 10, alignItems: 'center' },
    summaryValue: { color: colors.text, fontSize: 18, fontWeight: '800' },
    summaryLabel: { color: colors.textMuted, fontSize: 10.5, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 2 },
    card: { backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 14, marginBottom: 10 },
    top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    date: { color: colors.textMuted, fontSize: 11.5 },
    spacer: { flex: 1 },
    teams: { color: colors.text, fontSize: 14.5, fontWeight: '700', marginTop: 8 },
    scoreRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 8 },
    score: { color: colors.text, fontSize: 16, fontWeight: '800' },
    venue: { color: colors.textMuted, fontSize: 11.5, marginTop: 6 },
    rowActions: { flexDirection: 'row', gap: 8, marginTop: 10 },
    hint: { color: colors.textMuted, fontSize: 11.5, lineHeight: 17, marginTop: 4 },
  }), [colors]);

  const [rows, setRows] = useState<Played[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      const { data, error } = await supabase.rpc('list_my_matches', {
        p_tab: 'played',
        p_limit: 50,
        p_offset: 0,
      });
      if (!error && data) setRows(data as Played[]);
      setLoading(false);
    })();
  }, []);

  const tally = useMemo(() => {
    let won = 0;
    let lost = 0;
    let draw = 0;
    for (const row of rows) {
      if (row.result === 'won') won += 1;
      else if (row.result === 'lost') lost += 1;
      else if (row.result === 'draw') draw += 1;
    }
    return { won, lost, draw };
  }, [rows]);

  return (
    <Screen>
      <View style={{ paddingHorizontal: 16, paddingTop: 12 }}>
        <Text style={{ color: colors.text, fontSize: 18, fontWeight: 'bold' }}>Results</Text>
        <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 4 }}>
          Completed matches and confirmed scores.
        </Text>
      </View>

      {loading ? (
        <View style={styles.container}>
          <Skeleton lines={4} />
        </View>
      ) : !rows.length ? (
        <EmptyState
          emoji="🏁"
          title="No results yet"
          subtitle="Once your matches finish and results are confirmed, they appear here."
        />
      ) : (
        <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
          <View style={styles.summary}>
            <View style={styles.summaryCell}>
              <Text style={[styles.summaryValue, { color: colors.success }]}>{tally.won}</Text>
              <Text style={styles.summaryLabel}>Won</Text>
            </View>
            <View style={styles.summaryCell}>
              <Text style={[styles.summaryValue, { color: colors.text }]}>{tally.draw}</Text>
              <Text style={styles.summaryLabel}>Draw</Text>
            </View>
            <View style={styles.summaryCell}>
              <Text style={[styles.summaryValue, { color: colors.dangerSoft }]}>{tally.lost}</Text>
              <Text style={styles.summaryLabel}>Lost</Text>
            </View>
          </View>

          {rows.map((row) => {
            const pill = resultPill(row.result);
            const pending = row.result_status !== 'confirmed';
            return (
              <View key={row.match_id} style={styles.card}>
                <View style={styles.top}>
                  <Text style={styles.date}>
                    {new Date(row.starts_at).toLocaleDateString('en-NP', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </Text>
                  <View style={styles.spacer} />
                  <Pill label={pill.label} variant={pill.variant} />
                  {row.result_status && row.result_status !== 'confirmed' ? (
                    <Pill label={row.result_status} variant="warn" />
                  ) : null}
                </View>
                <Text style={styles.teams} numberOfLines={1}>
                  {row.my_team_name} vs {row.opponent_name}
                </Text>
                <View style={styles.scoreRow}>
                  <Ionicons name="trophy-outline" size={14} color={colors.accent} />
                  <Text style={styles.score}>
                    {row.my_score != null && row.opponent_score != null
                      ? `${row.my_score} – ${row.opponent_score}`
                      : 'Score pending'}
                  </Text>
                </View>
                <Text style={styles.venue} numberOfLines={1}>{row.ground_name}</Text>
                <View style={styles.rowActions}>
                  <Button
                    label={pending ? 'Submit / view score' : 'Match report'}
                    variant={pending ? 'primary' : 'outline'}
                    size="sm"
                    onPress={() => {
                      if (pending) {
                        navigation.navigate('MatchResultSubmit', { matchId: row.match_id });
                      } else {
                        navigation.navigate('MatchDetails', { id: row.match_id });
                      }
                    }}
                  />
                </View>
              </View>
            );
          })}

          <Text style={styles.hint}>
            Scores show once a result is confirmed by both teams.
          </Text>
        </ScrollView>
      )}
    </Screen>
  );
}

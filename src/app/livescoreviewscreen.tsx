import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { supabase } from '@/lib/supabase';
import { Screen, Card, Scoreboard, Skeleton, Pill } from '@/components/ui';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useThemeColors } from '@/theme/theme-context';

type LiveMatch = {
  match_id: string;
  team_a_name: string;
  team_b_name: string;
  a_primary: number;
  a_secondary: number | null;
  b_primary: number;
  b_secondary: number | null;
  status_text: string | null;
  ground_name: string;
};

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingVertical: 12 },
  title: { fontSize: 18, fontWeight: 'bold' },
  container: { flex: 1, paddingHorizontal: 16 },
  matchCard: { marginBottom: 16 },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8, paddingHorizontal: 8 },
  venue: { fontSize: 11 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  empty: { alignItems: 'center', paddingVertical: 40 },
  emptyEmoji: { fontSize: 48, marginBottom: 12 },
  emptyTitle: { fontSize: 18, fontWeight: 'bold', marginBottom: 6 },
  emptyDesc: { fontSize: 13 },
});

export default function LiveScoreViewScreen() {
  const colors = useThemeColors();

  const go = useAppNavigation();
  const [matches, setMatches] = useState<LiveMatch[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    void (async () => {
      const { data, error } = await supabase.rpc('list_live_matches', { p_limit: 10 });
      if (!error && data) setMatches(data as LiveMatch[]);
      setLoading(false);
    })();
  }, []);

  return (
    <Screen header={<View style={styles.header}>
      <Text style={[styles.title, { color: colors.text }]}>Live Scores</Text>
    </View>}>
      <ScrollView showsVerticalScrollIndicator={false} style={styles.container}>
        {loading ? (
          <Skeleton lines={3} />
        ) : matches.length > 0 ? (
          matches.map((match) => (
            <TouchableOpacity
              key={match.match_id}
              style={styles.matchCard}
              onPress={() =>
                go.navigate('MatchDetails', {
                  id: match.match_id,
                  aName: match.team_a_name,
                  bName: match.team_b_name,
                  scoreA: String(match.a_primary),
                  scoreB: String(match.b_primary),
                  venue: match.ground_name,
                })
              }
            >
              <Card style={{ padding: 10 }}>
                <Scoreboard
                  teamA={match.team_a_name}
                  teamB={match.team_b_name}
                  scoreA={match.a_primary}
                  scoreB={match.b_primary}
                />
                <View style={styles.infoRow}>
                  <Ionicons name="location-outline" size={14} color={colors.textMuted} />
                  <Text style={[styles.venue, { color: colors.textSecondary }]}>{match.ground_name}</Text>
                  {match.status_text ? (
                    <View style={styles.statusRow}>
                      <Pill label={match.status_text} variant="live" />
                    </View>
                  ) : null}
                </View>
              </Card>
            </TouchableOpacity>
          ))
        ) : (
          <View style={styles.empty}>
            <Text style={styles.emptyEmoji}>⚽</Text>
            <Text style={[styles.emptyTitle, { color: colors.text }]}>No live matches</Text>
            <Text style={[styles.emptyDesc, { color: colors.textSecondary }]}>Check back when matches are in progress.</Text>
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}

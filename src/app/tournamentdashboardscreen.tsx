import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { radii } from '@/theme/colors';
import { MetricCard, SectionTitle, Card, Screen } from '@/components/ui';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';

type League = { id: string; name: string; status: string; description: string | null; starts_on: string; ends_on: string };
type Team = { id: string; name: string };

export default function TournamentDashboardScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
  header: { paddingHorizontal: 16, paddingVertical: 12 },
  title: { fontSize: 18, fontWeight: 'bold' },
  container: { flex: 1, paddingHorizontal: 16 },
  tourCard: { padding: 16, marginBottom: 16 },
  name: {},
  status: { fontSize: 12, marginTop: 4 },
  metricsGrid: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  teamRow: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radii.md, backgroundColor: colors.surface, marginBottom: 6 },
  teamName: { flex: 1, fontSize: 14, fontWeight: 'bold' },
}), [colors]);

  const router = useRouter();
  const params = useLocalSearchParams();
  const [tournament, setTournament] = useState<League | null>(null);
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void (async () => {
      const leagueId = params.id ? String(params.id) : '';
      let league: League | null = null;

      if (leagueId) {
        const { data } = await supabase.from('leagues').select('*').eq('id', leagueId).maybeSingle();
        league = (data as League) ?? null;
      } else {
        const { data } = await supabase
          .from('leagues')
          .select('*')
          .neq('status', 'cancelled')
          .order('starts_on', { ascending: true })
          .limit(1)
          .maybeSingle();
        league = (data as League) ?? null;
      }

      if (!active) return;
      setTournament(league);

      if (league) {
        const { data: ltRows } = await supabase
          .from('league_teams')
          .select('team_id')
          .eq('league_id', league.id)
          .limit(20);
        const ids = (ltRows ?? []).map((row) => row.team_id);
        if (ids.length) {
          const { data: teamsData } = await supabase.from('teams').select('id, name').in('id', ids);
          if (active && teamsData) setTeams(teamsData as Team[]);
        }
      }
      if (active) setLoading(false);
    })();
    return () => { active = false; };
  }, [params.id]);

  return (
    <Screen header={<View style={styles.header}>
      <Text style={[styles.title, { color: colors.text }]}>Tournament Dashboard</Text>
    </View>}>
      <ScrollView showsVerticalScrollIndicator={false} style={styles.container}>
        {loading ? (
          <ListSkeleton rows={4} />
        ) : (
          <>
            {tournament ? (
              <Card style={styles.tourCard}>
                <Text style={[styles.name, { color: colors.text, fontSize: 20, fontWeight: 'bold' }]}>{tournament.name}</Text>
                <Text style={[styles.status, { color: colors.textSecondary }]}>
                  {new Date(tournament.starts_on).toLocaleDateString()} → {new Date(tournament.ends_on).toLocaleDateString()} · {tournament.status}
                </Text>
                {tournament.description ? (
                  <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 8, lineHeight: 18 }}>{tournament.description}</Text>
                ) : null}
              </Card>
            ) : (
              <Card style={styles.tourCard}>
                <Text style={{ color: colors.textMuted, fontSize: 13 }}>
                  No tournament yet. Create one to see its dashboard here.
                </Text>
              </Card>
            )}
            <View style={styles.metricsGrid}>
              <MetricCard label="Teams" value={teams.length} note={`${teams.length} of up to 64`} />
              <MetricCard label="Status" value={tournament?.status || 'N/A'} />
            </View>
            <SectionTitle title="Teams" subtitle={`${teams.length} teams`} />
            {teams.map((t) => (
              <TouchableOpacity key={t.id} style={styles.teamRow} onPress={() => router.navigate({ pathname: '/teamprofiledetailscreen', params: { id: t.id } })}>
                <Ionicons name="shield-outline" size={18} color={colors.primary} />
                <Text style={[styles.teamName, { color: colors.text }]}>{t.name}</Text>
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </TouchableOpacity>
            ))}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

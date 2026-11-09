import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { useThemeColors } from '@/theme/theme-context';
import { Screen, Card, Button, EmptyState, Scoreboard, SectionTitle, Pill, Skeleton } from '@/components/ui';
import Ionicons from '@expo/vector-icons/Ionicons';

type MyMatch = {
  match_id: string;
  status: string;
  starts_at: string;
  ground_name: string;
  format: string | null;
  my_team_name: string;
  opponent_name: string;
  my_score: number | null;
  opponent_score: number | null;
  result: 'won' | 'lost' | 'draw' | 'no_result' | null;
  result_status: string | null;
  cancel_reason: string | null;
  league_id: string | null;
};

type Prefill = {
  aName?: string;
  bName?: string;
  scoreA?: string;
  scoreB?: string;
  venue?: string;
};

export default function MatchDetailsScreen() {
  const router = useRouter();
  const colors = useThemeColors();
  const params = useLocalSearchParams();
  const [match, setMatch] = useState<MyMatch | null>(null);
  const [loading, setLoading] = useState(true);

  const prefill: Prefill = useMemo(() => ({
    aName: params.aName ? String(params.aName) : undefined,
    bName: params.bName ? String(params.bName) : undefined,
    scoreA: params.scoreA ? String(params.scoreA) : undefined,
    scoreB: params.scoreB ? String(params.scoreB) : undefined,
    venue: params.venue ? String(params.venue) : undefined,
  }), [params.aName, params.bName, params.scoreA, params.scoreB, params.venue]);

  useEffect(() => {
    void (async () => {
      const id = String(params.id ?? '');
      if (!id) { setLoading(false); return; }
      try {
        const tabs = ['upcoming', 'played', 'cancelled'] as const;
        const responses = await Promise.all(
          tabs.map((tab) => supabase.rpc('list_my_matches', { p_tab: tab, p_limit: 50, p_offset: 0 })),
        );
        let found: MyMatch | null = null;
        for (const res of responses) {
          if (res.error || !res.data) continue;
          const row = (res.data as MyMatch[]).find((item) => item.match_id === id);
          if (row) { found = row; break; }
        }
        if (!found) {
          const { data } = await supabase
            .from('matches')
            .select('*, team_a_row:teams!matches_team_a_fkey(name), team_b_row:teams!matches_team_b_fkey(name)')
            .eq('id', id)
            .maybeSingle();
          if (data) {
            const row = data as any;
            const nameOf = (v: any) => (Array.isArray(v) ? v[0]?.name : v?.name) ?? '';
            const mr = Array.isArray(row.match_results) ? row.match_results[0] : row.match_results;
            const confirmed = mr?.status === 'confirmed';
            const inTeamA = true;
            found = {
              match_id: row.id,
              status: row.status,
              starts_at: row.starts_at,
              ground_name: row.ground_name,
              format: row.format ?? null,
              my_team_name: nameOf(row.team_a_row) || 'Team A',
              opponent_name: nameOf(row.team_b_row) || 'Team B',
              my_score: confirmed && inTeamA ? mr.a_primary ?? null : null,
              opponent_score: confirmed && inTeamA ? mr.b_primary ?? null : null,
              result: null,
              result_status: mr?.status ?? null,
              cancel_reason: row.cancel_reason ?? null,
              league_id: row.league_id ?? null,
            };
          }
        }
        setMatch(found);
      } finally {
        setLoading(false);
      }
    })();
  }, [params.id]);

  const teamA = match?.my_team_name ?? prefill.aName ?? 'Team A';
  const teamB = match?.opponent_name ?? prefill.bName ?? 'Team B';
  const scoreA = match?.my_score ?? (prefill.scoreA ? Number(prefill.scoreA) : 0) ?? 0;
  const scoreB = match?.opponent_score ?? (prefill.scoreB ? Number(prefill.scoreB) : 0) ?? 0;
  const venue = match?.ground_name ?? prefill.venue ?? '';

  const resultLabel =
    match?.result === 'won' ? 'Won' :
    match?.result === 'lost' ? 'Lost' :
    match?.result === 'draw' ? 'Draw' :
    match?.result === 'no_result' ? 'No result' : null;

  if (loading) return <Screen><View style={{ padding: 16 }}><Skeleton lines={5} /></View></Screen>;

  if (!match && !prefill.aName) {
    return (
      <Screen>
        <EmptyState
          emoji="📅"
          title="Match not found"
          subtitle="Only players in this match can view its details. It may also have been cancelled."
        />
      </Screen>
    );
  }

  const showScore = match ? match.result_status === 'confirmed' && match.my_score != null : Boolean(prefill.scoreA);

  return (
    <Screen header={<View style={styles.header}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()}>
        <Ionicons name="chevron-back" size={24} color={colors.primary} />
      </TouchableOpacity>
      <Text style={[styles.title, { color: colors.text }]}>Match Details</Text>
      <View style={{ width: 24 }} />
    </View>}>
      <ScrollView showsVerticalScrollIndicator={false} style={styles.container}>
        <Card style={styles.scorecard}>
          <View style={styles.pillRow}>
            {match ? <Pill label={match.status} variant={match.status === 'completed' ? 'success' : match.status === 'cancelled' ? 'danger' : 'info'} /> : null}
            {resultLabel ? <Pill label={resultLabel} variant={match?.result === 'won' ? 'success' : match?.result === 'lost' ? 'danger' : 'muted'} /> : null}
          </View>
          <Scoreboard
            teamA={teamA}
            teamB={teamB}
            scoreA={showScore ? (scoreA ?? 0) : 0}
            scoreB={showScore ? (scoreB ?? 0) : 0}
          />
          {!showScore ? (
            <Text style={[styles.pending, { color: colors.textMuted }]}>Score not confirmed yet</Text>
          ) : null}
        </Card>

        <SectionTitle title="Match Info" />
        <View style={styles.detailsGrid}>
          <DetailRow icon="location-outline" label="Venue" value={venue || 'TBD'} />
          <DetailRow
            icon="calendar-outline"
            label="Date & Time"
            value={match ? new Date(match.starts_at).toLocaleString('en-NP', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'TBD'}
          />
          <DetailRow icon="options-outline" label="Format" value={match?.format ?? 'Standard'} />
          <DetailRow
            icon="information-circle-outline"
            label="Status"
            value={[match?.status, match?.result_status && match.result_status !== 'confirmed' ? match.result_status : ''].filter(Boolean).join(' · ') || 'Scheduled'}
          />
          {match?.cancel_reason ? (
            <DetailRow icon="close-circle-outline" label="Cancelled" value={match.cancel_reason} />
          ) : null}
        </View>

        <View style={styles.actions}>
          {match && match.result_status !== 'confirmed' && match.status !== 'cancelled' ? (
            <Button label="Submit result" variant="primary" size="sm" onPress={() => router.push({ pathname: '/matchresultsubmitscreen', params: { matchId: match.match_id } } as any)} />
          ) : null}
          {match && match.result_status === 'confirmed' ? (
            <Button label="Rate players" variant="primary" size="sm" onPress={() => router.push({ pathname: '/matchratingscreen', params: { matchId: match.match_id } } as any)} />
          ) : null}
          {match && match.status === 'scheduled' ? (
            <Button label="Set lineup" variant="soft" size="sm" onPress={() => router.push({ pathname: '/lineupscreen', params: { matchId: match.match_id } } as any)} />
          ) : null}
          <Button label="Chat" variant="outline" size="sm" onPress={() => router.push({ pathname: '/matchchatscreen', params: { matchId: String(params.id ?? '') } } as any)} />
          {match?.league_id ? (
            <Button label="League bracket" variant="soft" size="sm" onPress={() => router.push({ pathname: '/bracketscreen', params: { id: match.league_id! } } as any)} />
          ) : null}
        </View>
      </ScrollView>
    </Screen>
  );
}

function DetailRow({ icon, label, value }: { icon: string; label: string; value: string }) {
  const colors = useThemeColors();
  return (
    <View style={styles.detailRow}>
      <Ionicons name={icon as any} size={16} color={colors.textMuted} />
      <View style={styles.detailInfo}>
        <Text style={[styles.detailLabel, { color: colors.textMuted }]}>{label}</Text>
        <Text style={[styles.detailValue, { color: colors.text }]}>{value}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 18, fontWeight: 'bold' },
  container: { flex: 1, paddingHorizontal: 16 },
  scorecard: { padding: 16, marginBottom: 16 },
  pillRow: { flexDirection: 'row', gap: 6, marginBottom: 12 },
  pending: { fontSize: 11.5, textAlign: 'center', marginTop: 8 },
  detailsGrid: { gap: 12, marginBottom: 18 },
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  detailInfo: { flex: 1 },
  detailLabel: { fontSize: 10.5, textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: '700' },
  detailValue: { fontSize: 13.5, fontWeight: 'bold', marginTop: 2 },
  actions: { gap: 8 },
});

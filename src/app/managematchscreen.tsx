import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Modal, TextInput, Alert, Switch } from 'react-native';
import { supabase } from '@/lib/supabase';
import { useThemeColors } from '@/theme/theme-context';
import { writeDiagnosticLog } from '@/lib/diagnostics';
import { Screen, Card, Button, EmptyState, Skeleton, useToast } from '@/components/ui';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { setLiveScoreRpc } from '@/lib/rpc';
import { friendlyError } from '@/lib/errors';

type MyMatch = {
  match_id: string;
  my_team_id: string;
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
  const toast = useToast();
  const [matches, setMatches] = useState<MyMatch[]>([]);
  const [scoreAdminTeamIds, setScoreAdminTeamIds] = useState<Set<string>>(new Set());
  const [liveScoreEligibleMatchIds, setLiveScoreEligibleMatchIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');

  // Live Score modal state
  const [activeScoreMatch, setActiveScoreMatch] = useState<MyMatch | null>(null);
  const [scoreAPrimary, setScoreAPrimary] = useState('0');
  const [scoreASecondary, setScoreASecondary] = useState('');
  const [scoreBPrimary, setScoreBPrimary] = useState('0');
  const [scoreBSecondary, setScoreBSecondary] = useState('');
  const [statusText, setStatusText] = useState('In Progress');
  const [isLive, setIsLive] = useState(true);
  const [submittingScore, setSubmittingScore] = useState(false);

  useEffect(() => {
    void (async () => {
      const { data: authData } = await supabase.auth.getUser();
      const userId = authData.user?.id;
      const tabs = ['upcoming', 'played', 'cancelled'] as const;
      const responses = await Promise.all(
        tabs.map((tab) => supabase.rpc('list_my_matches', { p_tab: tab, p_limit: 30, p_offset: 0 })),
      );
      if (userId) {
        const { data: memberships } = await supabase
          .from('team_members')
          .select('team_id')
          .eq('user_id', userId)
          .in('role', ['admin', 'captain', 'vice_captain']);
        setScoreAdminTeamIds(new Set((memberships ?? []).map((membership) => membership.team_id)));
      }
      const seen = new Set<string>();
      const eligibleMatches = new Set<string>();
      for (const res of responses) {
        if (res.error || !res.data) continue;
        for (const row of res.data as MyMatch[]) {
          const startedAt = Date.parse(row.starts_at);
          const ageHours = (Date.now() - startedAt) / (60 * 60 * 1000);
          if (row.status === 'scheduled' && ageHours >= 0 && ageHours <= 12) {
            eligibleMatches.add(row.match_id);
          }
        }
      }
      setLiveScoreEligibleMatchIds(eligibleMatches);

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
      toast.success('Match cancelled successfully.');
    } else {
      void writeDiagnosticLog('manage.matches.cancel', error);
      toast.error(friendlyError(error));
    }
  };

  const openLiveScoreModal = (m: MyMatch) => {
    setActiveScoreMatch(m);
    setScoreAPrimary('0');
    setScoreASecondary('');
    setScoreBPrimary('0');
    setScoreBSecondary('');
    setStatusText('Live');
    setIsLive(true);
  };

  const handlePublishLiveScore = async () => {
    if (!activeScoreMatch) return;
    const ownPrimary = parseInt(scoreAPrimary, 10);
    const opponentPrimary = parseInt(scoreBPrimary, 10);
    if (isNaN(ownPrimary) || isNaN(opponentPrimary) || ownPrimary < 0 || opponentPrimary < 0) {
      Alert.alert('Invalid score', 'Scores must be non-negative integers.');
      return;
    }
    const ownSecondary = scoreASecondary.trim() ? parseInt(scoreASecondary, 10) : null;
    const opponentSecondary = scoreBSecondary.trim() ? parseInt(scoreBSecondary, 10) : null;

    setSubmittingScore(true);
    try {
      const { data: matchSides, error: matchError } = await supabase
        .from('matches')
        .select('team_a, team_b')
        .eq('id', activeScoreMatch.match_id)
        .single();
      if (matchError) throw matchError;

      const isOwnTeamA = activeScoreMatch.my_team_id === matchSides.team_a;
      const { error } = await setLiveScoreRpc({
        p_match_id: activeScoreMatch.match_id,
        p_a_primary: isOwnTeamA ? ownPrimary : opponentPrimary,
        p_a_secondary: isOwnTeamA ? ownSecondary : opponentSecondary,
        p_b_primary: isOwnTeamA ? opponentPrimary : ownPrimary,
        p_b_secondary: isOwnTeamA ? opponentSecondary : ownSecondary,
        p_status_text: statusText.trim() || null,
        p_is_live: isLive,
      });

      if (error) throw error;

      toast.success('Live score updated successfully!');
      setActiveScoreMatch(null);
    } catch (err) {
      Alert.alert('Could not update live score', friendlyError(err));
    } finally {
      setSubmittingScore(false);
    }
  };

  const header = (
    <View style={styles.header}>
      <Text style={[styles.title, { color: colors.text }]}>Manage Matches</Text>
    </View>
  );

  return (
    <Screen header={header}>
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
                  {liveScoreEligibleMatchIds.has(m.match_id) && scoreAdminTeamIds.has(m.my_team_id) ? (
                   <Button
                     label="Live Score"
                    variant="primary"
                    size="sm"
                    onPress={() => openLiveScoreModal(m)}
                  />
                ) : null}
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

      {/* Live score editor modal */}
      <Modal
        visible={activeScoreMatch !== null}
        animationType="slide"
        transparent
        onRequestClose={() => setActiveScoreMatch(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>Update Live Score</Text>
            {activeScoreMatch ? (
              <Text style={[styles.modalSubtitle, { color: colors.textSecondary }]}>
                {activeScoreMatch.my_team_name} vs {activeScoreMatch.opponent_name}
              </Text>
            ) : null}

            <View style={styles.scoreInputsRow}>
              <View style={styles.scoreInputCol}>
                <Text style={[styles.inputLabel, { color: colors.textSecondary }]} numberOfLines={1}>
                  {activeScoreMatch?.my_team_name ?? 'Team A'}
                </Text>
                <TextInput
                  style={[styles.scoreInput, { backgroundColor: colors.background, color: colors.text, borderColor: colors.border }]}
                  keyboardType="number-pad"
                  value={scoreAPrimary}
                  onChangeText={setScoreAPrimary}
                  placeholder="Goals/Runs"
                  placeholderTextColor={colors.textPlaceholder}
                />
                <TextInput
                  style={[styles.scoreInputSmall, { backgroundColor: colors.background, color: colors.text, borderColor: colors.border }]}
                  keyboardType="number-pad"
                  value={scoreASecondary}
                  onChangeText={setScoreASecondary}
                  placeholder="Sec (opt)"
                  placeholderTextColor={colors.textPlaceholder}
                />
              </View>

              <Text style={[styles.vsText, { color: colors.textMuted }]}>VS</Text>

              <View style={styles.scoreInputCol}>
                <Text style={[styles.inputLabel, { color: colors.textSecondary }]} numberOfLines={1}>
                  {activeScoreMatch?.opponent_name ?? 'Team B'}
                </Text>
                <TextInput
                  style={[styles.scoreInput, { backgroundColor: colors.background, color: colors.text, borderColor: colors.border }]}
                  keyboardType="number-pad"
                  value={scoreBPrimary}
                  onChangeText={setScoreBPrimary}
                  placeholder="Goals/Runs"
                  placeholderTextColor={colors.textPlaceholder}
                />
                <TextInput
                  style={[styles.scoreInputSmall, { backgroundColor: colors.background, color: colors.text, borderColor: colors.border }]}
                  keyboardType="number-pad"
                  value={scoreBSecondary}
                  onChangeText={setScoreBSecondary}
                  placeholder="Sec (opt)"
                  placeholderTextColor={colors.textPlaceholder}
                />
              </View>
            </View>

            <Text style={[styles.inputLabel, { color: colors.textSecondary, marginTop: 12 }]}>Status description</Text>
            <TextInput
              style={[styles.statusInput, { backgroundColor: colors.background, color: colors.text, borderColor: colors.border }]}
              value={statusText}
              onChangeText={setStatusText}
              placeholder="e.g. 1st Half 32', Over 14.2, Halftime"
              placeholderTextColor={colors.textPlaceholder}
              maxLength={60}
            />

            <View style={styles.switchRow}>
              <Text style={[styles.switchLabel, { color: colors.text }]}>Mark as Actively In-Play</Text>
              <Switch value={isLive} onValueChange={setIsLive} trackColor={{ true: colors.primary }} />
            </View>

            <View style={styles.modalActions}>
              <Button
                label="Cancel"
                variant="outline"
                size="md"
                onPress={() => setActiveScoreMatch(null)}
                style={{ flex: 1 }}
              />
              <Button
                label={submittingScore ? 'Publishing…' : 'Publish Score'}
                variant="primary"
                size="md"
                loading={submittingScore}
                onPress={() => void handlePublishLiveScore()}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>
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
  blocked: { alignItems: 'center', justifyContent: 'center', padding: 28, gap: 10, marginTop: 40 },
  blockedTitle: { fontSize: 16, fontWeight: 'bold' },
  blockedText: { fontSize: 13, textAlign: 'center', lineHeight: 19 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 20 },
  modalCard: { borderRadius: 16, padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: 'bold', marginBottom: 4 },
  modalSubtitle: { fontSize: 13, marginBottom: 16 },
  scoreInputsRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  scoreInputCol: { flex: 1, gap: 6 },
  inputLabel: { fontSize: 12, fontWeight: '600', marginBottom: 2 },
  scoreInput: { height: 48, borderRadius: 8, borderWidth: 1, paddingHorizontal: 12, fontSize: 18, fontWeight: 'bold', textAlign: 'center' },
  scoreInputSmall: { height: 36, borderRadius: 6, borderWidth: 1, paddingHorizontal: 8, fontSize: 13, textAlign: 'center' },
  statusInput: { height: 44, borderRadius: 8, borderWidth: 1, paddingHorizontal: 12, fontSize: 14, marginTop: 4 },
  vsText: { fontSize: 16, fontWeight: 'bold', alignSelf: 'center', marginTop: 16 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 14, marginBottom: 18 },
  switchLabel: { fontSize: 14, fontWeight: '500' },
  modalActions: { flexDirection: 'row', gap: 10 },
});

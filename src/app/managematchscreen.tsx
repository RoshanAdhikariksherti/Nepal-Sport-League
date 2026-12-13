import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { supabase } from '@/lib/supabase';
import { useThemeColors } from '@/theme/theme-context';
import { writeDiagnosticLog } from '@/lib/diagnostics';
import { Screen, Card, Button, EmptyState, Skeleton, useToast } from '@/components/ui';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { setLiveScoreRpc } from '@/lib/rpc';
import { friendlyError } from '@/lib/errors';
import { useLiveUserLocation } from '@/lib/ground-location';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';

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

type FilterTab = 'all' | 'upcoming' | 'completed' | 'cancelled';

async function loadManageMatchesPayload() {
  const { data: authData } = await supabase.auth.getUser();
  const userId = authData.user?.id;
  const tabs = ['upcoming', 'played', 'cancelled'] as const;
  const responses = await Promise.all(
    tabs.map((tab) => supabase.rpc('list_my_matches', { p_tab: tab, p_limit: 30, p_offset: 0 })),
  );

  let adminTeamSet = new Set<string>();
  if (userId) {
    const { data: memberships } = await supabase
      .from('team_members')
      .select('team_id')
      .eq('user_id', userId)
      .in('role', ['admin', 'captain', 'vice_captain']);
    adminTeamSet = new Set((memberships ?? []).map((membership) => membership.team_id));
  }

  const nowMs = Date.now();
  const seen = new Set<string>();
  const eligibleMatches = new Set<string>();
  const rows: MyMatch[] = [];
  for (const res of responses) {
    if (res.error || !res.data) continue;
    for (const row of res.data as MyMatch[]) {
      const startedAt = Date.parse(row.starts_at);
      const ageHours = (nowMs - startedAt) / (60 * 60 * 1000);
      if (row.status === 'scheduled' && ageHours >= -0.5 && ageHours <= 12) {
        eligibleMatches.add(row.match_id);
      }
      if (!seen.has(row.match_id)) {
        seen.add(row.match_id);
        rows.push(row);
      }
    }
  }
  rows.sort((a, b) => b.starts_at.localeCompare(a.starts_at));
  return {
    matches: rows.slice(0, 60),
    adminTeamIds: adminTeamSet,
    eligibleMatches,
  };
}

export default function ManageMatchesScreen() {
  const go = useAppNavigation();
  const colors = useThemeColors();
  const toast = useToast();
  const { location: userLocation } = useLiveUserLocation(true);

  const [matches, setMatches] = useState<MyMatch[]>([]);
  const [scoreAdminTeamIds, setScoreAdminTeamIds] = useState<Set<string>>(new Set());
  const [liveScoreEligibleMatchIds, setLiveScoreEligibleMatchIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [activeScoreMatch, setActiveScoreMatch] = useState<MyMatch | null>(null);
  const [scoreAPrimary, setScoreAPrimary] = useState('0');
  const [scoreASecondary, setScoreASecondary] = useState('');
  const [scoreBPrimary, setScoreBPrimary] = useState('0');
  const [scoreBSecondary, setScoreBSecondary] = useState('');
  const [statusText, setStatusText] = useState('In Progress');
  const [isLive, setIsLive] = useState(true);
  const [submittingScore, setSubmittingScore] = useState(false);

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    try {
      const result = await loadManageMatchesPayload();
      setScoreAdminTeamIds(result.adminTeamIds);
      setLiveScoreEligibleMatchIds(result.eligibleMatches);
      setMatches(result.matches);
    } catch (err) {
      toast.error(friendlyError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [toast]);

  useFocusEffect(useCallback(() => {
    void loadData(false);
  }, [loadData]));

  const filteredMatches = useMemo(() => {
    return matches.filter((m) => {
      if (filterTab === 'upcoming' && m.status !== 'scheduled' && m.status !== 'awaiting_result') return false;
      if (filterTab === 'completed' && m.status !== 'completed') return false;
      if (filterTab === 'cancelled' && m.status !== 'cancelled') return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        if (
          !m.my_team_name.toLowerCase().includes(q) &&
          !m.opponent_name.toLowerCase().includes(q) &&
          !m.ground_name.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      return true;
    });
  }, [matches, filterTab, searchQuery]);

  const handleCancel = (m: MyMatch) => {
    Alert.alert(
      'Cancel this match?',
      `${m.my_team_name} vs ${m.opponent_name} will be cancelled for both teams.`,
      [
        { text: 'Keep Match', style: 'cancel' },
        {
          text: 'Cancel Match',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setBusyId(m.match_id);
              const { error } = await supabase.rpc('cancel_match', {
                p_match_id: m.match_id,
                p_reason: 'Cancelled from manage matches',
              });
              setBusyId('');
              if (!error) {
                setMatches((prev) =>
                  prev.map((row) =>
                    row.match_id === m.match_id
                      ? { ...row, status: 'cancelled', cancel_reason: 'Cancelled from manage matches' }
                      : row,
                  ),
                );
                toast.success('Match cancelled successfully.');
              } else {
                void writeDiagnosticLog('manage.matches.cancel', error);
                toast.error(friendlyError(error));
              }
            })();
          },
        },
      ],
    );
  };

  const openLiveScoreModal = async (m: MyMatch) => {
    setActiveScoreMatch(m);
    setScoreAPrimary('0');
    setScoreASecondary('');
    setScoreBPrimary('0');
    setScoreBSecondary('');
    setStatusText('Live');
    setIsLive(true);

    try {
      const [{ data: matchSides }, { data: liveRow }] = await Promise.all([
        supabase.from('matches').select('team_a').eq('id', m.match_id).maybeSingle(),
        supabase.from('match_live').select('*').eq('match_id', m.match_id).maybeSingle(),
      ]);
      if (liveRow && matchSides) {
        const isOwnA = m.my_team_id === matchSides.team_a;
        setScoreAPrimary(String(isOwnA ? liveRow.a_primary : liveRow.b_primary));
        const ownSec = isOwnA ? liveRow.a_secondary : liveRow.b_secondary;
        setScoreASecondary(ownSec != null ? String(ownSec) : '');
        setScoreBPrimary(String(isOwnA ? liveRow.b_primary : liveRow.a_primary));
        const oppSec = isOwnA ? liveRow.b_secondary : liveRow.a_secondary;
        setScoreBSecondary(oppSec != null ? String(oppSec) : '');
        setStatusText(liveRow.status_text || 'Live');
        setIsLive(Boolean(liveRow.is_live));
      }
    } catch {
      // Keep default values if no existing live score
    }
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
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={go.goBack}>
        <Ionicons name="chevron-back" size={24} color={colors.accent} />
      </TouchableOpacity>
      <Text style={[styles.title, { color: colors.text }]}>Manage Matches</Text>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Create match" onPress={() => go.navigate('CreateMatch')}>
        <Ionicons name="add-circle-outline" size={24} color={colors.accent} />
      </TouchableOpacity>
    </View>
  );

  return (
    <Screen header={header}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        style={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadData(true)} tintColor={colors.accent} />}
      >
        <View style={[styles.searchRow, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Ionicons name="search-outline" size={16} color={colors.textMuted} />
          <TextInput
            style={[styles.searchInput, { color: colors.text }]}
            placeholder="Search matches or ground..."
            placeholderTextColor={colors.textPlaceholder}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery ? (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={16} color={colors.textMuted} />
            </TouchableOpacity>
          ) : null}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
          {(['all', 'upcoming', 'completed', 'cancelled'] as const).map((tab) => {
            const active = filterTab === tab;
            return (
              <TouchableOpacity
                key={tab}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? colors.accent : colors.surface,
                    borderColor: active ? colors.accent : colors.border,
                  },
                ]}
                onPress={() => setFilterTab(tab)}
              >
                <Text style={{ color: active ? colors.onPrimary : colors.textSecondary, fontSize: 12, fontWeight: '600', textTransform: 'capitalize' }}>
                  {tab}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {loading ? (
          <Skeleton lines={4} />
        ) : filteredMatches.length > 0 ? (
          filteredMatches.map((m) => (
            <Card key={m.match_id} style={styles.matchCard}>
              <Text style={[styles.cardTitle, { color: colors.text }]} numberOfLines={1}>
                {m.my_team_name} vs {m.opponent_name}
              </Text>
              <Text style={[styles.meta, { color: colors.textSecondary }]}>
                {new Date(m.starts_at).toLocaleString('en-NP', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {m.ground_name}
              </Text>
              <Text style={[styles.status, { color: m.status === 'cancelled' ? colors.textMuted : m.status === 'completed' ? colors.success : colors.accent }]}>
                {m.status.replace('_', ' ')}{m.cancel_reason ? ` · ${m.cancel_reason}` : ''}
              </Text>

              <GroundLocationActions
                groundName={m.ground_name}
                userLocation={userLocation}
                compact
                hideTitle
              />

              <View style={styles.actions}>
                <Button label="View" variant="soft" size="sm" onPress={() => go.navigate('MatchDetails', { id: m.match_id })} />
                {m.status === 'scheduled' ? (
                  <Button label="Lineup" variant="soft" size="sm" onPress={() => go.navigate('Lineup', { matchId: m.match_id })} />
                ) : null}
                {(m.status === 'scheduled' || m.status === 'awaiting_result' || m.status === 'disputed') ? (
                  <Button label="Result" variant="outline" size="sm" onPress={() => go.navigate('MatchResultSubmit', { matchId: m.match_id })} />
                ) : null}
                {liveScoreEligibleMatchIds.has(m.match_id) && scoreAdminTeamIds.has(m.my_team_id) ? (
                  <Button
                    label="Live Score"
                    variant="primary"
                    size="sm"
                    onPress={() => void openLiveScoreModal(m)}
                  />
                ) : null}
                {m.status === 'scheduled' && scoreAdminTeamIds.has(m.my_team_id) ? (
                  <Button
                    label={busyId === m.match_id ? 'Cancelling…' : 'Cancel'}
                    variant="danger"
                    size="sm"
                    loading={busyId === m.match_id}
                    onPress={() => handleCancel(m)}
                  />
                ) : null}
              </View>
            </Card>
          ))
        ) : (
          <EmptyState
            emoji="⚽"
            title={searchQuery ? 'No matching fixtures' : 'No matches found'}
            subtitle={searchQuery ? 'Try adjusting your search or filter.' : 'Publish a match to get started.'}
            actions={<Button label="Publish a Match" variant="primary" size="sm" onPress={() => go.navigate('CreateMatch')} />}
          />
        )}
      </ScrollView>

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
              <Switch value={isLive} onValueChange={setIsLive} trackColor={{ true: colors.primary }} thumbColor={colors.onPrimary} />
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
  header: { paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 18, fontWeight: 'bold' },
  cardTitle: { fontSize: 15, fontWeight: 'bold' },
  container: { flex: 1, paddingHorizontal: 16 },
  searchRow: { flexDirection: 'row', alignItems: 'center', borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, height: 40, marginBottom: 10, gap: 8 },
  searchInput: { flex: 1, fontSize: 13 },
  filterRow: { gap: 8, paddingBottom: 12 },
  filterChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, borderWidth: 1 },
  matchCard: { padding: 14, marginBottom: 10 },
  meta: { fontSize: 11.5, marginTop: 4 },
  status: { fontSize: 11, fontWeight: 'bold', marginTop: 4, textTransform: 'capitalize' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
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

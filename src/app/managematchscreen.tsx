import React, { useCallback, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { useThemeColors } from '@/theme/theme-context';
import { writeDiagnosticLog } from '@/lib/diagnostics';
import { useRealtimeChannel } from '@/hooks/use-realtime-channel';
import {
  Button,
  Card,
  EmptyState,
  IconButton,
  Screen,
  ScreenHeader,
  Select,
  StatusPill,
  SwitchRow,
  VirtualizedList,
  showConfirm,
  showToast,
  useToast,
  type StatusTone,
} from '@/components/ui';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { setLiveScoreRpc } from '@/lib/rpc';
import { friendlyError } from '@/lib/errors';
import { useLiveUserLocation } from '@/lib/ground-location';
import { useLanguage } from '@/lib/i18n';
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

function statusTone(status: string): StatusTone {
  switch (status) {
    case 'completed':
      return 'success';
    case 'cancelled':
      return 'muted';
    case 'awaiting_result':
    case 'disputed':
      return 'warn';
    case 'live':
      return 'live';
    default:
      return 'info';
  }
}

export default function ManageMatchesScreen() {
  const go = useAppNavigation();
  const colors = useThemeColors();
  const toast = useToast();
  const { isOnline } = useNetworkStatus();
  const { location: userLocation } = useLiveUserLocation(true);
  const { language } = useLanguage();
  const tx = useCallback(
    (english: string, nepali: string) => (language === 'ne' ? nepali : english),
    [language],
  );

  const [matches, setMatches] = useState<MyMatch[]>([]);
  const [scoreAdminTeamIds, setScoreAdminTeamIds] = useState<Set<string>>(new Set());
  const [liveScoreEligibleMatchIds, setLiveScoreEligibleMatchIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<unknown>(null);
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
      setError(null);
    } catch (err) {
      setError(err);
      toast.error(friendlyError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [toast]);

  useFocusEffect(useCallback(() => {
    void loadData(false);
  }, [loadData]));

  // Match status changes (opponent accepts, result submitted/confirmed, cancel) are
  // published realtime; refetch (RLS-scoped) on change so the list stays live without
  // manual pull-to-refresh. Self-healing `useRealtimeChannel` replaces the previous raw
  // supabase.channel: it pauses on background, resumes on foreground, releases on blur,
  // and dedups identical table subscriptions across screens (audit R-01/02/03).
  useRealtimeChannel({
    name: 'manage-matches',
    table: 'matches',
    event: '*',
    enabled: isSupabaseConfigured,
    debounceMs: 900,
    onEvent: () => void loadData(false),
  });
  useRealtimeChannel({
    name: 'manage-match-results',
    table: 'match_results',
    event: '*',
    enabled: isSupabaseConfigured,
    debounceMs: 900,
    onEvent: () => void loadData(false),
  });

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

  const handleCancel = useCallback(async (m: MyMatch) => {
    const ok = await showConfirm({
      title: tx('Cancel this match?', 'यो खेल रद्द गर्ने?'),
      message: tx(`${m.my_team_name} vs ${m.opponent_name} will be cancelled for both teams.`, `${m.my_team_name} र ${m.opponent_name} दुवै टोलीका लागि रद्द हुनेछ।`),
      confirmText: tx('Cancel Match', 'खेल रद्द'),
      cancelText: tx('Keep Match', 'खेल राख्नुहोस्'),
      destructive: true,
    });
    if (!ok) return;
    setBusyId(m.match_id);
    const { error: cancelError } = await supabase.rpc('cancel_match', {
      p_match_id: m.match_id,
      p_reason: 'Cancelled from manage matches',
    });
    setBusyId('');
    if (!cancelError) {
      setMatches((prev) =>
        prev.map((row) =>
          row.match_id === m.match_id
            ? { ...row, status: 'cancelled', cancel_reason: 'Cancelled from manage matches' }
            : row,
        ),
      );
      toast.success(tx('Match cancelled successfully.', 'खेल सफलतापूर्वक रद्द भयो।'));
    } else {
      void writeDiagnosticLog('manage.matches.cancel', cancelError);
      toast.error(friendlyError(cancelError));
    }
  }, [toast, tx]);

  const openLiveScoreModal = useCallback(async (m: MyMatch) => {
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
        supabase
          .from('match_live')
          .select('match_id, a_primary, a_secondary, b_primary, b_secondary, status_text, is_live')
          .eq('match_id', m.match_id)
          .maybeSingle(),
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
  }, []);

  const handlePublishLiveScore = useCallback(async () => {
    if (!activeScoreMatch) return;
    const ownPrimary = parseInt(scoreAPrimary, 10);
    const opponentPrimary = parseInt(scoreBPrimary, 10);
    if (isNaN(ownPrimary) || isNaN(opponentPrimary) || ownPrimary < 0 || opponentPrimary < 0) {
      showToast.error(tx('Scores must be non-negative integers.', 'स्कोर गैर-ऋणात्मक पूर्णांक हुनुपर्छ।'), tx('Invalid score', 'अमान्य स्कोर'));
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
      const { error: liveError } = await setLiveScoreRpc({
        p_match_id: activeScoreMatch.match_id,
        p_a_primary: isOwnTeamA ? ownPrimary : opponentPrimary,
        p_a_secondary: isOwnTeamA ? ownSecondary : opponentSecondary,
        p_b_primary: isOwnTeamA ? opponentPrimary : ownPrimary,
        p_b_secondary: isOwnTeamA ? opponentSecondary : ownSecondary,
        p_status_text: statusText.trim() || null,
        p_is_live: isLive,
      });

      if (liveError) throw liveError;

      toast.success(tx('Live score updated successfully!', 'प्रत्यक्ष नतिजा सफलतापूर्वक अद्यावधिक भयो!'));
      setActiveScoreMatch(null);
      void loadData(false);
    } catch (err) {
      showToast.error(friendlyError(err), tx('Could not update live score', 'प्रत्यक्ष नतिजा अद्यावधिक गर्न सकिएन'));
    } finally {
      setSubmittingScore(false);
    }
  }, [activeScoreMatch, scoreAPrimary, scoreASecondary, scoreBPrimary, scoreBSecondary, statusText, isLive, loadData, toast, tx]);

  const renderMatchRow = useCallback((m: MyMatch) => (
    <Card style={styles.matchCard}>
      <Text style={[styles.cardTitle, { color: colors.text }]} numberOfLines={2}>
        {m.my_team_name} vs {m.opponent_name}
      </Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]}>
        {new Date(m.starts_at).toLocaleString('en-NP', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · {m.ground_name}
      </Text>
      <View style={styles.statusRow}>
        <StatusPill label={m.status.replace('_', ' ')} tone={statusTone(m.status)} />
        {m.cancel_reason ? (
          <Text style={[styles.cancelReason, { color: colors.textMuted }]} numberOfLines={2}>
            {m.cancel_reason}
          </Text>
        ) : null}
      </View>

      <GroundLocationActions
        groundName={m.ground_name}
        userLocation={userLocation}
        compact
        hideTitle
      />

      <View style={styles.actions}>
        <Button label={tx('View', 'हेर्नुहोस्')} variant="soft" size="sm" onPress={() => go.navigate('MatchDetails', { id: m.match_id })} />
        {m.status === 'scheduled' ? (
          <Button label={tx('Lineup', 'लाइनअप')} variant="soft" size="sm" onPress={() => go.navigate('Lineup', { matchId: m.match_id })} />
        ) : null}
        {(m.status === 'scheduled' || m.status === 'awaiting_result' || m.status === 'disputed') ? (
          <Button label={tx('Result', 'नतिजा')} variant="outline" size="sm" onPress={() => go.navigate('MatchResultSubmit', { matchId: m.match_id })} />
        ) : null}
        {liveScoreEligibleMatchIds.has(m.match_id) && scoreAdminTeamIds.has(m.my_team_id) ? (
          <Button
            label={tx('Live Score', 'प्रत्यक्ष नतिजा')}
            variant="primary"
            size="sm"
            onPress={() => void openLiveScoreModal(m)}
          />
        ) : null}
        {m.status === 'scheduled' && scoreAdminTeamIds.has(m.my_team_id) ? (
          <Button
            label={busyId === m.match_id ? tx('Cancelling…', 'रद्द हुँदै…') : tx('Cancel', 'रद्द')}
            variant="danger"
            size="sm"
            loading={busyId === m.match_id}
            onPress={() => void handleCancel(m)}
          />
        ) : null}
      </View>
    </Card>
  ), [colors, tx, userLocation, liveScoreEligibleMatchIds, scoreAdminTeamIds, busyId, go, openLiveScoreModal, handleCancel]);

  const listExtraData = useMemo(
    () => ({ busyId, liveScoreEligibleMatchIds, scoreAdminTeamIds, colors, userLocation }),
    [busyId, liveScoreEligibleMatchIds, scoreAdminTeamIds, colors, userLocation],
  );

  const header = (
    <ScreenHeader
      title={tx('Manage Matches', 'खेल व्यवस्थापन')}
      left={<IconButton icon="chevron-back" accessibilityLabel={tx('Go back', 'पछाडि')} onPress={go.goBack} />}
      right={<IconButton icon="add-circle-outline" accessibilityLabel={tx('Create match', 'खेल बनाउनुहोस्')} onPress={() => go.navigate('CreateMatch')} />}
    />
  );

  const listHeader = (
    <>
      {isOnline ? null : (
        <View style={[styles.offlineBanner, { backgroundColor: colors.warningSoft, borderColor: colors.border }]}>
          <Ionicons name="cloud-offline-outline" size={16} color={colors.warning} />
          <Text style={[styles.offlineText, { color: colors.warning }]} numberOfLines={2}>
            {tx('You are offline. Showing the last loaded matches.', 'तपाईं अफलाइन हुनुहुन्छ। भर्खरै लोड भएका खेल देखाइँदैछ।')}
          </Text>
        </View>
      )}

      <View style={[styles.searchRow, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <Ionicons name="search-outline" size={16} color={colors.textMuted} />
        <TextInput
          style={[styles.searchInput, { color: colors.text }]}
          accessibilityLabel={tx('Search matches', 'खेल खोज्नुहोस्')}
          placeholder={tx('Search matches or ground...', 'खेल वा मैदान खोज्नुहोस्...')}
          placeholderTextColor={colors.textPlaceholder}
          value={searchQuery}
          onChangeText={setSearchQuery}
        />
        {searchQuery ? (
          <IconButton
            icon="close-circle"
            size="sm"
            accessibilityLabel={tx('Clear search', 'खोज खाली गर्नुहोस्')}
            onPress={() => setSearchQuery('')}
            style={styles.clearSearch}
          />
        ) : null}
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dropdownRow}>
        <Select
          label={tx('Status', 'स्थिति')}
          style={styles.filterSelect}
          value={filterTab}
          options={[
            { value: 'all', label: tx('All', 'सबै') },
            { value: 'upcoming', label: tx('Upcoming', 'आगामी') },
            { value: 'completed', label: tx('Completed', 'सम्पन्न') },
            { value: 'cancelled', label: tx('Cancelled', 'रद्द') },
          ]}
          onChange={(v) => setFilterTab(v as FilterTab)}
        />
      </ScrollView>
    </>
  );

  return (
    <Screen header={header} scroll={false}>
      <VirtualizedList
        style={styles.list}
        data={filteredMatches}
        loading={loading}
        error={error}
        onRetry={() => void loadData(false)}
        keyOf={(m) => m.match_id}
        renderItem={renderMatchRow}
        extraData={listExtraData}
        refreshing={refreshing}
        onRefresh={() => void loadData(true)}
        refreshTintColor={colors.accent}
        skeleton={4}
        skeletonVariant="card"
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={
          <EmptyState
            emoji="⚽"
            title={searchQuery ? tx('No matching fixtures', 'कुनै मिल्ने तालिका भेटिएन') : tx('No matches found', 'कुनै खेल भेटिएन')}
            subtitle={searchQuery ? tx('Try adjusting your search or filter.', 'आफ्नो खोज वा फिल्टर समायोजन गर्नुहोस्।') : tx('Publish a match to get started.', 'सुरु गर्न खेल प्रकाशित गर्नुहोस्।')}
            actions={<Button label={tx('Publish a Match', 'खेल प्रकाशित गर्नुहोस्')} variant="primary" size="sm" onPress={() => go.navigate('CreateMatch')} />}
          />
        }
      />

      <Modal
        visible={activeScoreMatch !== null}
        animationType="slide"
        transparent
        onRequestClose={() => setActiveScoreMatch(null)}
      >
        <Pressable
          style={[styles.modalOverlay, { backgroundColor: colors.scrim }]}
          accessibilityViewIsModal
          onPress={() => setActiveScoreMatch(null)}
        >
          <Pressable
            onPress={() => undefined}
            style={[styles.modalCard, { backgroundColor: colors.surface }]}
          >
            <Text style={[styles.modalTitle, { color: colors.text }]}>{tx('Update Live Score', 'प्रत्यक्ष नतिजा अद्यावधिक गर्नुहोस्')}</Text>
            {activeScoreMatch ? (
              <Text style={[styles.modalSubtitle, { color: colors.textSecondary }]} numberOfLines={2}>
                {activeScoreMatch.my_team_name} vs {activeScoreMatch.opponent_name}
              </Text>
            ) : null}

            <View style={styles.scoreInputsRow}>
              <View style={styles.scoreInputCol}>
                <Text style={[styles.inputLabel, { color: colors.textSecondary }]} numberOfLines={2}>
                  {activeScoreMatch?.my_team_name ?? tx('Team A', 'टोली क')}
                </Text>
                <TextInput
                  style={[styles.scoreInput, { backgroundColor: colors.background, color: colors.text, borderColor: colors.border }]}
                  accessibilityLabel={tx('Team score', 'टोली स्कोर')}
                  keyboardType="number-pad"
                  value={scoreAPrimary}
                  onChangeText={setScoreAPrimary}
                  placeholder={tx('Goals/Runs', 'गोल/रन')}
                  placeholderTextColor={colors.textPlaceholder}
                />
                <TextInput
                  style={[styles.scoreInputSmall, { backgroundColor: colors.background, color: colors.text, borderColor: colors.border }]}
                  accessibilityLabel={tx('Secondary score (optional)', 'दोस्रो स्कोर (वैकल्पिक)')}
                  keyboardType="number-pad"
                  value={scoreASecondary}
                  onChangeText={setScoreASecondary}
                  placeholder={tx('Sec (opt)', 'सेकेन्ड (वैकल्पिक)')}
                  placeholderTextColor={colors.textPlaceholder}
                />
              </View>

              <Text style={[styles.vsText, { color: colors.textMuted }]}>{tx('VS', 'बनाम')}</Text>

              <View style={styles.scoreInputCol}>
                <Text style={[styles.inputLabel, { color: colors.textSecondary }]} numberOfLines={2}>
                  {activeScoreMatch?.opponent_name ?? tx('Team B', 'टोली ख')}
                </Text>
                <TextInput
                  style={[styles.scoreInput, { backgroundColor: colors.background, color: colors.text, borderColor: colors.border }]}
                  accessibilityLabel={tx('Opponent score', 'प्रतिद्वन्द्वी स्कोर')}
                  keyboardType="number-pad"
                  value={scoreBPrimary}
                  onChangeText={setScoreBPrimary}
                  placeholder={tx('Goals/Runs', 'गोल/रन')}
                  placeholderTextColor={colors.textPlaceholder}
                />
                <TextInput
                  style={[styles.scoreInputSmall, { backgroundColor: colors.background, color: colors.text, borderColor: colors.border }]}
                  accessibilityLabel={tx('Opponent secondary score (optional)', 'प्रतिद्वन्द्वी दोस्रो स्कोर (वैकल्पिक)')}
                  keyboardType="number-pad"
                  value={scoreBSecondary}
                  onChangeText={setScoreBSecondary}
                  placeholder={tx('Sec (opt)', 'सेकेन्ड (वैकल्पिक)')}
                  placeholderTextColor={colors.textPlaceholder}
                />
              </View>
            </View>

            <Text style={[styles.inputLabel, { color: colors.textSecondary, marginTop: 12 }]}>{tx('Status description', 'स्थिति विवरण')}</Text>
            <TextInput
              style={[styles.statusInput, { backgroundColor: colors.background, color: colors.text, borderColor: colors.border }]}
              accessibilityLabel={tx('Status description', 'स्थिति विवरण')}
              value={statusText}
              onChangeText={setStatusText}
              placeholder={tx("e.g. 1st Half 32', Over 14.2, Halftime", "जस्तै: पहिलो हाफ ३२', ओभर १४.२, विराम")}
              placeholderTextColor={colors.textPlaceholder}
              maxLength={60}
            />

            <SwitchRow
              label={tx('Mark as Actively In-Play', 'सक्रिय खेलका रूपमा चिन्ह लगाउनुहोस्')}
              value={isLive}
              onValueChange={setIsLive}
              style={styles.switchRow}
            />

            <View style={styles.modalActions}>
              <Button
                label={tx('Cancel', 'रद्द')}
                variant="outline"
                size="md"
                onPress={() => setActiveScoreMatch(null)}
                style={{ flex: 1 }}
              />
              <Button
                label={submittingScore ? tx('Publishing…', 'प्रकाशित हुँदै…') : tx('Publish Score', 'नतिजा प्रकाशित गर्नुहोस्')}
                variant="primary"
                size="md"
                loading={submittingScore}
                onPress={() => void handlePublishLiveScore()}
                style={{ flex: 1 }}
              />
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { flex: 1 },
  listContent: { paddingHorizontal: 16, paddingBottom: 24 },
  offlineBanner: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, borderWidth: 1, padding: 10, marginBottom: 10 },
  offlineText: { flex: 1, fontSize: 12.5, fontWeight: '600' },
  searchRow: { flexDirection: 'row', alignItems: 'center', borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, minHeight: 44, marginBottom: 10, gap: 8 },
  searchInput: { flex: 1, fontSize: 13 },
  clearSearch: { width: 32, height: 32 },
  dropdownRow: { gap: 12, paddingVertical: 2, paddingRight: 4, marginBottom: 12 },
  filterSelect: { width: 160, marginBottom: 0 },
  matchCard: { padding: 14, marginBottom: 10 },
  cardTitle: { fontSize: 15, fontWeight: 'bold' },
  meta: { fontSize: 11.5, marginTop: 4 },
  statusRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  cancelReason: { fontSize: 11 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  modalOverlay: { flex: 1, justifyContent: 'center', padding: 20 },
  modalCard: { borderRadius: 16, padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: 'bold', marginBottom: 4 },
  modalSubtitle: { fontSize: 13, marginBottom: 16 },
  scoreInputsRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  scoreInputCol: { flex: 1, gap: 6 },
  inputLabel: { fontSize: 12, fontWeight: '600', marginBottom: 2 },
  scoreInput: { height: 48, borderRadius: 8, borderWidth: 1, paddingHorizontal: 12, fontSize: 18, fontWeight: 'bold', textAlign: 'center' },
  scoreInputSmall: { height: 44, borderRadius: 6, borderWidth: 1, paddingHorizontal: 8, fontSize: 13, textAlign: 'center' },
  statusInput: { height: 44, borderRadius: 8, borderWidth: 1, paddingHorizontal: 12, fontSize: 14, marginTop: 4 },
  vsText: { fontSize: 16, fontWeight: 'bold', alignSelf: 'center', marginTop: 16 },
  switchRow: { marginTop: 14, marginBottom: 18 },
  modalActions: { flexDirection: 'row', gap: 10 },
});

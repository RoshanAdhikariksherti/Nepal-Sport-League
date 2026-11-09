import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, ScrollView, TouchableOpacity, StyleSheet, Modal, TextInput } from 'react-native';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { useThemeColors } from '@/theme/theme-context';
import { Screen, Card, Button, EmptyState, Scoreboard, SectionTitle, Pill, Skeleton, useToast } from '@/components/ui';
import Ionicons from '@expo/vector-icons/Ionicons';
import { friendlyError } from '@/lib/errors';
import { radii } from '@/theme/colors';

type MyMatch = {
  match_id: string;
  status: string;
  starts_at: string;
  ground_name: string;
  format: string | null;
  team_a_id?: string;
  team_b_id?: string;
  my_team_name: string;
  opponent_name: string;
  my_score: number | null;
  opponent_score: number | null;
  result: 'won' | 'lost' | 'draw' | 'no_result' | null;
  result_status: string | null;
  cancel_reason: string | null;
  league_id: string | null;
};

type LineupPlayer = {
  team_id: string;
  team_name: string;
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  position: string | null;
  source: string;
  is_captain: boolean;
};

type TimeProposal = {
  id: string;
  match_id: string;
  proposed_by: string;
  proposed_by_name: string;
  proposed_by_team: string;
  proposed_by_team_name: string;
  starts_at: string;
  note: string | null;
  status: 'pending' | 'accepted' | 'declined' | 'withdrawn';
  created_at: string;
  can_respond: boolean;
  is_my_proposal: boolean;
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
  const toast = useToast();
  const params = useLocalSearchParams();

  const [match, setMatch] = useState<MyMatch | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [lineup, setLineup] = useState<LineupPlayer[]>([]);
  const [proposals, setProposals] = useState<TimeProposal[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedTeamTab, setSelectedTeamTab] = useState<'a' | 'b'>('a');

  // Reschedule proposal modal state
  const [rescheduleModalVisible, setRescheduleModalVisible] = useState(false);
  const [selectedDateOffset, setSelectedDateOffset] = useState(1); // Days from tomorrow
  const [proposedTime, setProposedTime] = useState('17:00');
  const [rescheduleNote, setRescheduleNote] = useState('');
  const [proposing, setProposing] = useState(false);
  const [respondingId, setRespondingId] = useState<string | null>(null);

  const matchId = String(params.id ?? '');

  const prefill: Prefill = useMemo(() => ({
    aName: params.aName ? String(params.aName) : undefined,
    bName: params.bName ? String(params.bName) : undefined,
    scoreA: params.scoreA ? String(params.scoreA) : undefined,
    scoreB: params.scoreB ? String(params.scoreB) : undefined,
    venue: params.venue ? String(params.venue) : undefined,
  }), [params.aName, params.bName, params.scoreA, params.scoreB, params.venue]);

  // Load match details, lineup, and proposals
  const loadMatchData = useCallback(async () => {
    if (!matchId) {
      setLoading(false);
      return;
    }
    try {
      const [authRes, listRes, directRes, lineupRes, proposalsRes] = await Promise.all([
        supabase.auth.getUser(),
        supabase.rpc('list_my_matches', { p_tab: 'upcoming', p_limit: 50, p_offset: 0 }),
        supabase.from('matches')
          .select('*, team_a_row:teams!matches_team_a_fkey(id, name), team_b_row:teams!matches_team_b_fkey(id, name)')
          .eq('id', matchId)
          .maybeSingle(),
        supabase.rpc('get_match_lineup', { p_match_id: matchId }),
        supabase.rpc('get_match_time_proposals', { p_match_id: matchId }),
      ]);

      const uid = authRes.data.user?.id ?? null;
      setCurrentUserId(uid);

      if (lineupRes.data) {
        setLineup(lineupRes.data as LineupPlayer[]);
      }

      if (proposalsRes.data) {
        setProposals(proposalsRes.data as TimeProposal[]);
      }

      let found: MyMatch | null = null;
      if (listRes.data && Array.isArray(listRes.data)) {
        const item = (listRes.data as MyMatch[]).find((m) => m.match_id === matchId);
        if (item) found = item;
      }

      if (!found && directRes.data) {
        const row = directRes.data as any;
        const nameOf = (v: any) => (Array.isArray(v) ? v[0]?.name : v?.name) ?? '';
        const idOf = (v: any) => (Array.isArray(v) ? v[0]?.id : v?.id) ?? '';
        const mr = Array.isArray(row.match_results) ? row.match_results[0] : row.match_results;
        const confirmed = mr?.status === 'confirmed';

        found = {
          match_id: row.id,
          status: row.status,
          starts_at: row.starts_at,
          ground_name: row.ground_name,
          format: row.format ?? null,
          team_a_id: idOf(row.team_a_row) || row.team_a,
          team_b_id: idOf(row.team_b_row) || row.team_b,
          my_team_name: nameOf(row.team_a_row) || 'Team A',
          opponent_name: nameOf(row.team_b_row) || 'Team B',
          my_score: confirmed ? mr.a_primary ?? null : null,
          opponent_score: confirmed ? mr.b_primary ?? null : null,
          result: null,
          result_status: mr?.status ?? null,
          cancel_reason: row.cancel_reason ?? null,
          league_id: row.league_id ?? null,
        };
      }

      setMatch(found);
    } catch {
      // Graceful fallback
    } finally {
      setLoading(false);
    }
  }, [matchId]);

  useFocusEffect(useCallback(() => {
    let active = true;
    void loadMatchData();
    return () => { active = false; };
  }, [loadMatchData]));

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

  // Active pending proposal
  const pendingProposal = useMemo(() => {
    return proposals.find((p) => p.status === 'pending') ?? null;
  }, [proposals]);

  // Handle responding to reschedule proposal
  const handleRespondProposal = async (proposalId: string, accept: boolean) => {
    setRespondingId(proposalId);
    try {
      const { error } = await supabase.rpc('respond_match_time', {
        p_proposal_id: proposalId,
        p_accept: accept,
      });
      if (error) throw error;
      toast.success(
        accept ? 'New match time accepted!' : 'Reschedule proposal declined.',
        accept ? 'Time Updated' : 'Proposal Declined'
      );
      void loadMatchData();
    } catch (err) {
      toast.error(friendlyError(err), 'Response Failed');
    } finally {
      setRespondingId(null);
    }
  };

  // Handle submitting new match time proposal
  const handleSubmitReschedule = async () => {
    if (!match) return;
    setProposing(true);
    try {
      const targetDate = new Date();
      targetDate.setDate(targetDate.getDate() + selectedDateOffset);
      const dateStr = targetDate.toISOString().split('T')[0];
      const startsAt = new Date(`${dateStr}T${proposedTime}:00`).toISOString();

      const { error } = await supabase.rpc('propose_match_time', {
        p_match_id: match.match_id,
        p_starts_at: startsAt,
        p_note: rescheduleNote.trim() || null,
      });

      if (error) throw error;

      toast.success('Reschedule proposal sent to opposing team!', 'Proposal Sent');
      setRescheduleModalVisible(false);
      setRescheduleNote('');
      void loadMatchData();
    } catch (err) {
      toast.error(friendlyError(err), 'Could Not Propose Time');
    } finally {
      setProposing(false);
    }
  };

  // Group lineup by team
  const lineupTeamA = useMemo(() => {
    return lineup.filter((p) => p.team_name.toLowerCase() === teamA.toLowerCase() || p.team_id === match?.team_a_id);
  }, [lineup, teamA, match?.team_a_id]);

  const lineupTeamB = useMemo(() => {
    return lineup.filter((p) => p.team_name.toLowerCase() === teamB.toLowerCase() || p.team_id === match?.team_b_id);
  }, [lineup, teamB, match?.team_b_id]);

  const activeLineup = selectedTeamTab === 'a' ? lineupTeamA : lineupTeamB;
  const isUserInLineup = useMemo(() => {
    return lineup.some((p) => p.user_id === currentUserId);
  }, [lineup, currentUserId]);

  const styles = useMemo(() => StyleSheet.create({
    header: {
      paddingHorizontal: 16,
      paddingVertical: 12,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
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
    actions: { gap: 8, marginBottom: 24 },

    // Proposals Banner
    proposalCard: {
      backgroundColor: colors.surfaceAlt,
      borderWidth: 1,
      borderColor: colors.accent,
      borderRadius: radii.md,
      padding: 14,
      marginBottom: 16,
      gap: 8,
    },
    proposalTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
    },
    proposalTitle: {
      fontSize: 14,
      fontWeight: 'bold',
      color: colors.text,
    },
    proposalText: {
      fontSize: 13,
      color: colors.textSecondary,
      lineHeight: 18,
    },
    proposalNote: {
      fontSize: 12,
      color: colors.text,
      fontStyle: 'italic',
      backgroundColor: colors.surface,
      padding: 8,
      borderRadius: radii.sm,
    },
    proposalActionRow: {
      flexDirection: 'row',
      gap: 10,
      marginTop: 4,
    },

    // Lineup Section
    lineupCard: {
      padding: 14,
      marginBottom: 18,
      gap: 12,
    },
    lineupHeaderRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
    },
    lineupTeamTabs: {
      flexDirection: 'row',
      gap: 8,
      marginVertical: 4,
    },
    lineupTabBtn: {
      flex: 1,
      paddingVertical: 8,
      borderRadius: radii.sm,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      borderWidth: 1,
      borderColor: colors.border,
    },
    lineupTabBtnActive: {
      backgroundColor: colors.accent,
      borderColor: colors.accent,
    },
    lineupTabText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.textSecondary,
    },
    lineupTabTextActive: {
      color: colors.background,
      fontWeight: 'bold',
    },
    playerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingVertical: 8,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    playerHighlight: {
      backgroundColor: colors.surfaceNeutral,
      borderRadius: radii.sm,
      paddingHorizontal: 6,
    },
    avatar: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarText: {
      fontSize: 12,
      fontWeight: 'bold',
      color: colors.accent,
    },
    playerInfo: { flex: 1 },
    playerName: {
      fontSize: 13.5,
      fontWeight: '600',
      color: colors.text,
    },
    playerPosition: {
      fontSize: 11,
      color: colors.textMuted,
    },
    mySelectionBadge: {
      backgroundColor: colors.accent,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 10,
    },
    mySelectionText: {
      fontSize: 10,
      fontWeight: 'bold',
      color: colors.background,
    },
    lineupEmpty: {
      color: colors.textMuted,
      fontSize: 12.5,
      textAlign: 'center',
      paddingVertical: 14,
    },

    // Reschedule Modal
    modalOverlay: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.5)',
      justifyContent: 'center',
      padding: 20,
    },
    modalContent: {
      backgroundColor: colors.surface,
      borderRadius: radii.lg,
      padding: 18,
      gap: 12,
    },
    modalTitle: {
      fontSize: 16,
      fontWeight: 'bold',
      color: colors.text,
    },
    dateSelectorRow: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 6,
    },
    dateChip: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: radii.sm,
      backgroundColor: colors.surfaceAlt,
      borderWidth: 1,
      borderColor: colors.border,
    },
    dateChipActive: {
      backgroundColor: colors.accent,
      borderColor: colors.accent,
    },
    dateChipText: {
      fontSize: 12,
      color: colors.textSecondary,
    },
    dateChipTextActive: {
      color: colors.background,
      fontWeight: 'bold',
    },
    timeInput: {
      backgroundColor: colors.surfaceAlt,
      borderRadius: radii.md,
      padding: 10,
      color: colors.text,
      fontSize: 14,
      borderWidth: 1,
      borderColor: colors.border,
    },
    modalBtns: {
      flexDirection: 'row',
      justifyContent: 'flex-end',
      gap: 10,
      marginTop: 8,
    },
  }), [colors]);

  if (loading) {
    return (
      <Screen>
        <View style={{ padding: 16 }}>
          <Skeleton lines={5} />
        </View>
      </Screen>
    );
  }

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

  const availableDateChips = [
    { label: 'Tomorrow', offset: 1 },
    { label: '+2 Days', offset: 2 },
    { label: '+3 Days', offset: 3 },
    { label: '+5 Days', offset: 5 },
    { label: '+7 Days', offset: 7 },
  ];

  return (
    <Screen header={
      <View style={styles.header}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={24} color={colors.primary} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]}>Match Details</Text>
        <View style={{ width: 24 }} />
      </View>
    }>
      <ScrollView showsVerticalScrollIndicator={false} style={styles.container}>
        <Card style={styles.scorecard}>
          <View style={styles.pillRow}>
            {match ? <Pill label={match.status} variant={match.status === 'completed' ? 'success' : match.status === 'cancelled' ? 'danger' : 'info'} /> : null}
            {resultLabel ? <Pill label={resultLabel} variant={match?.result === 'won' ? 'success' : match?.result === 'lost' ? 'danger' : 'muted'} /> : null}
            {isUserInLineup ? <Pill label="In Lineup ⭐" variant="success" /> : null}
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

        {/* M-04: Pending Reschedule Proposal Banner */}
        {pendingProposal ? (
          <View style={styles.proposalCard}>
            <View style={styles.proposalTitleRow}>
              <Ionicons name="time-outline" size={18} color={colors.accent} />
              <Text style={styles.proposalTitle}>Reschedule Request</Text>
            </View>
            <Text style={styles.proposalText}>
              <Text style={{ fontWeight: 'bold' }}>{pendingProposal.proposed_by_team_name}</Text> proposed to reschedule this match to{' '}
              <Text style={{ fontWeight: 'bold' }}>
                {new Date(pendingProposal.starts_at).toLocaleString('en-NP', {
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </Text>.
            </Text>
            {pendingProposal.note ? (
              <Text style={styles.proposalNote}>&ldquo;{pendingProposal.note}&rdquo;</Text>
            ) : null}

            {pendingProposal.can_respond ? (
              <View style={styles.proposalActionRow}>
                <Button
                  label="Accept New Time"
                  variant="primary"
                  size="sm"
                  loading={respondingId === pendingProposal.id}
                  onPress={() => void handleRespondProposal(pendingProposal.id, true)}
                />
                <Button
                  label="Decline"
                  variant="outline"
                  size="sm"
                  onPress={() => void handleRespondProposal(pendingProposal.id, false)}
                />
              </View>
            ) : pendingProposal.is_my_proposal ? (
              <Text style={{ fontSize: 12, color: colors.textMuted, fontStyle: 'italic' }}>
                Waiting for the opposing team to accept or decline…
              </Text>
            ) : null}
          </View>
        ) : null}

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

        {/* M-03: Read-Only Player Lineup View */}
        <SectionTitle title="Player Lineup" />
        <Card style={styles.lineupCard}>
          <View style={styles.lineupHeaderRow}>
            <Text style={{ fontSize: 13, fontWeight: 'bold', color: colors.text }}>
              Starting Selection ({lineup.length} players announced)
            </Text>
            {match && match.status === 'scheduled' ? (
              <TouchableOpacity onPress={() => router.push({ pathname: '/lineupscreen', params: { matchId: match.match_id } } as any)}>
                <Text style={{ fontSize: 12, fontWeight: 'bold', color: colors.accent }}>Edit Squad</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {/* Team Switcher Tabs */}
          <View style={styles.lineupTeamTabs}>
            <TouchableOpacity
              style={[styles.lineupTabBtn, selectedTeamTab === 'a' && styles.lineupTabBtnActive]}
              onPress={() => setSelectedTeamTab('a')}
            >
              <Text style={[styles.lineupTabText, selectedTeamTab === 'a' && styles.lineupTabTextActive]} numberOfLines={1}>
                {teamA} ({lineupTeamA.length})
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.lineupTabBtn, selectedTeamTab === 'b' && styles.lineupTabBtnActive]}
              onPress={() => setSelectedTeamTab('b')}
            >
              <Text style={[styles.lineupTabText, selectedTeamTab === 'b' && styles.lineupTabTextActive]} numberOfLines={1}>
                {teamB} ({lineupTeamB.length})
              </Text>
            </TouchableOpacity>
          </View>

          {/* Active Team Lineup */}
          {activeLineup.length > 0 ? (
            activeLineup.map((player) => {
              const isMe = player.user_id === currentUserId;
              const initials = player.display_name.split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('');
              return (
                <View key={player.user_id} style={[styles.playerRow, isMe && styles.playerHighlight]}>
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>{initials}</Text>
                  </View>
                  <View style={styles.playerInfo}>
                    <Text style={styles.playerName}>{player.display_name}</Text>
                    <Text style={styles.playerPosition}>
                      {player.position || 'Player'}
                      {player.is_captain ? ' · Captain' : ''}
                      {player.source === 'spot' ? ' · Recruited Spot' : ''}
                    </Text>
                  </View>
                  {isMe ? (
                    <View style={styles.mySelectionBadge}>
                      <Text style={styles.mySelectionText}>You</Text>
                    </View>
                  ) : null}
                </View>
              );
            })
          ) : (
            <Text style={styles.lineupEmpty}>
              Lineup has not been published yet for {selectedTeamTab === 'a' ? teamA : teamB}.
            </Text>
          )}
        </Card>

        {/* Actions */}
        <View style={styles.actions}>
          {match && match.result_status !== 'confirmed' && match.status !== 'cancelled' ? (
            <Button label="Submit result" variant="primary" size="sm" onPress={() => router.push({ pathname: '/matchresultsubmitscreen', params: { matchId: match.match_id } } as any)} />
          ) : null}
          {match && match.result_status === 'confirmed' ? (
            <Button label="Rate players" variant="primary" size="sm" onPress={() => router.push({ pathname: '/matchratingscreen', params: { matchId: match.match_id } } as any)} />
          ) : null}
          {match && match.status === 'scheduled' ? (
            <>
              <Button label="Set lineup" variant="soft" size="sm" onPress={() => router.push({ pathname: '/lineupscreen', params: { matchId: match.match_id } } as any)} />
              <Button
                label="Reschedule Match"
                variant="outline"
                size="sm"
                onPress={() => setRescheduleModalVisible(true)}
              />
            </>
          ) : null}
          <Button label="Chat" variant="outline" size="sm" onPress={() => router.push({ pathname: '/matchchatscreen', params: { matchId } } as any)} />
          {match?.league_id ? (
            <Button label="League bracket" variant="soft" size="sm" onPress={() => router.push({ pathname: '/bracketscreen', params: { id: match.league_id! } } as any)} />
          ) : null}
        </View>
      </ScrollView>

      {/* M-04: Propose Reschedule Sheet / Modal */}
      <Modal visible={rescheduleModalVisible} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Propose New Match Time</Text>
            <Text style={{ fontSize: 13, color: colors.textSecondary }}>
              Pick a new day and kick-off time. The opposing team will receive a proposal notification to confirm or decline.
            </Text>

            <Text style={{ fontSize: 12, fontWeight: 'bold', color: colors.text }}>Select Date:</Text>
            <View style={styles.dateSelectorRow}>
              {availableDateChips.map((chip) => (
                <TouchableOpacity
                  key={chip.offset}
                  style={[styles.dateChip, selectedDateOffset === chip.offset && styles.dateChipActive]}
                  onPress={() => setSelectedDateOffset(chip.offset)}
                >
                  <Text style={[styles.dateChipText, selectedDateOffset === chip.offset && styles.dateChipTextActive]}>
                    {chip.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={{ fontSize: 12, fontWeight: 'bold', color: colors.text }}>Kick-off Time (HH:MM):</Text>
            <TextInput
              style={styles.timeInput}
              value={proposedTime}
              onChangeText={setProposedTime}
              placeholder="17:00"
              placeholderTextColor={colors.textMuted}
            />

            <Text style={{ fontSize: 12, fontWeight: 'bold', color: colors.text }}>Reason (optional):</Text>
            <TextInput
              style={[styles.timeInput, { minHeight: 60 }]}
              value={rescheduleNote}
              onChangeText={setRescheduleNote}
              placeholder="e.g. Ground renovation / Heavy rain forecasted"
              placeholderTextColor={colors.textMuted}
              multiline
            />

            <View style={styles.modalBtns}>
              <Button
                label="Cancel"
                variant="outline"
                size="sm"
                onPress={() => setRescheduleModalVisible(false)}
              />
              <Button
                label={proposing ? 'Sending…' : 'Send Proposal'}
                variant="primary"
                size="sm"
                loading={proposing}
                onPress={() => void handleSubmitReschedule()}
              />
            </View>
          </View>
        </View>
      </Modal>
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
  detailRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  detailInfo: { flex: 1 },
  detailLabel: { fontSize: 10.5, textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: '700' },
  detailValue: { fontSize: 13.5, fontWeight: 'bold', marginTop: 2 },
});

import React, { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter, useLocalSearchParams, useFocusEffect } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { useThemeColors } from '@/theme/theme-context';
import { Screen, Card, Button, EmptyState, Scoreboard, SectionTitle, Pill, Skeleton, useToast } from '@/components/ui';
import Ionicons from '@expo/vector-icons/Ionicons';
import { friendlyError } from '@/lib/errors';
import { radii } from '@/theme/colors';
import { useLiveUserLocation } from '@/lib/ground-location';
import { selectGroundsWithPricing, type GroundPricingFields } from '@/lib/ground-pricing';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';
import { useLanguage } from '@/lib/i18n';

type MyMatch = {
  match_id: string;
  status: string;
  starts_at: string;
  ground_name: string;
  ground_id?: string | null;
  ground_lat?: number | null;
  ground_lng?: number | null;
  format: string | null;
  team_a_id?: string;
  team_b_id?: string;
  my_team_id?: string;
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
  const { location: userLocation } = useLiveUserLocation(true);
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;

  const [match, setMatch] = useState<MyMatch | null>(null);
  const [groundPricing, setGroundPricing] = useState<GroundPricingFields | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [isCaptainOrAdmin, setIsCaptainOrAdmin] = useState(false);
  const [lineup, setLineup] = useState<LineupPlayer[]>([]);
  const [proposals, setProposals] = useState<TimeProposal[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [selectedTeamTab, setSelectedTeamTab] = useState<'a' | 'b'>('a');

  const [rescheduleModalVisible, setRescheduleModalVisible] = useState(false);
  const [selectedDateOffset, setSelectedDateOffset] = useState(1);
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

  const loadMatchData = useCallback(async (isRefresh = false) => {
    if (!matchId) {
      setLoading(false);
      setRefreshing(false);
      return;
    }
    if (isRefresh) setRefreshing(true);
    setLoadError(null);
    try {
      const [authRes, upcomingRes, playedRes, directRes, lineupRes, proposalsRes] = await Promise.all([
        supabase.auth.getUser(),
        supabase.rpc('list_my_matches', { p_tab: 'upcoming', p_limit: 50, p_offset: 0 }),
        supabase.rpc('list_my_matches', { p_tab: 'played', p_limit: 50, p_offset: 0 }),
        supabase.from('matches')
          .select('*, challenge:challenges(ground_id, lat, lng), team_a_row:teams!matches_team_a_fkey(id, name), team_b_row:teams!matches_team_b_fkey(id, name), match_results(a_primary, b_primary, winner, status)')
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
      const upcomingList = Array.isArray(upcomingRes.data) ? (upcomingRes.data as MyMatch[]) : [];
      const playedList = Array.isArray(playedRes.data) ? (playedRes.data as MyMatch[]) : [];
      const fromRpc = [...upcomingList, ...playedList].find((m) => m.match_id === matchId);
      if (fromRpc) found = fromRpc;

      const directRow = directRes.data as any;
      const directChallenge = directRow
        ? (Array.isArray(directRow.challenge) ? directRow.challenge[0] : directRow.challenge)
        : null;
      const gId = directChallenge?.ground_id ?? null;
      const gLat = directRow?.lat != null
        ? Number(directRow.lat)
        : directChallenge?.lat != null
          ? Number(directChallenge.lat)
          : null;
      const gLng = directRow?.lng != null
        ? Number(directRow.lng)
        : directChallenge?.lng != null
          ? Number(directChallenge.lng)
          : null;

      if (found) {
        found = {
          ...found,
          team_a_id: directRow?.team_a ?? found.team_a_id,
          team_b_id: directRow?.team_b ?? found.team_b_id,
          ground_id: gId,
          ground_lat: gLat,
          ground_lng: gLng,
        };
      } else if (directRow) {
        const nameOf = (v: any) => (Array.isArray(v) ? v[0]?.name : v?.name) ?? '';
        const idOf = (v: any) => (Array.isArray(v) ? v[0]?.id : v?.id) ?? '';
        const mr = Array.isArray(directRow.match_results) ? directRow.match_results[0] : directRow.match_results;
        const confirmed = mr?.status === 'confirmed';
        const teamAId = idOf(directRow.team_a_row) || directRow.team_a;
        const teamBId = idOf(directRow.team_b_row) || directRow.team_b;

        found = {
          match_id: directRow.id,
          status: directRow.status,
          starts_at: directRow.starts_at,
          ground_name: directRow.ground_name,
          ground_id: gId,
          ground_lat: gLat,
          ground_lng: gLng,
          format: directRow.format ?? null,
          team_a_id: teamAId,
          team_b_id: teamBId,
          my_team_name: nameOf(directRow.team_a_row) || 'Team A',
          opponent_name: nameOf(directRow.team_b_row) || 'Team B',
          my_score: confirmed ? mr.a_primary ?? null : null,
          opponent_score: confirmed ? mr.b_primary ?? null : null,
          result: confirmed && mr.winner === 'draw' ? 'draw' : confirmed && mr.winner === 'no_result' ? 'no_result' : null,
          result_status: mr?.status ?? null,
          cancel_reason: directRow.cancel_reason ?? null,
          league_id: directRow.league_id ?? null,
        };
      }

      if (uid && found && (found.team_a_id || found.team_b_id)) {
        const ids = [found.team_a_id, found.team_b_id].filter(Boolean) as string[];
        const { data: adminRows } = await supabase
          .from('team_members')
          .select('team_id')
          .eq('user_id', uid)
          .in('team_id', ids)
          .in('role', ['admin', 'captain', 'vice_captain']);
        setIsCaptainOrAdmin((adminRows?.length ?? 0) > 0);
      } else {
        setIsCaptainOrAdmin(false);
      }

      setMatch(found);
      if (gId) {
        selectGroundsWithPricing<GroundPricingFields & { id: string }>({ id: gId, limit: 1 })
          .then((rows) => setGroundPricing(rows[0] ?? null))
          .catch(() => undefined);
      } else {
        setGroundPricing(null);
      }
    } catch (err) {
      setLoadError(friendlyError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [matchId]);

  useFocusEffect(useCallback(() => {
    void loadMatchData(false);
  }, [loadMatchData]));

  const teamA = match?.my_team_name ?? prefill.aName ?? tx('Team A', 'टोली अ');
  const teamB = match?.opponent_name ?? prefill.bName ?? tx('Team B', 'टोली ब');
  const scoreA = match?.my_score ?? (prefill.scoreA ? Number(prefill.scoreA) : 0) ?? 0;
  const scoreB = match?.opponent_score ?? (prefill.scoreB ? Number(prefill.scoreB) : 0) ?? 0;
  const venue = match?.ground_name ?? prefill.venue ?? '';

  const resultLabel =
    match?.result === 'won' ? tx('Won', 'जितिएको') :
    match?.result === 'lost' ? tx('Lost', 'हारिएको') :
    match?.result === 'draw' ? tx('Draw', 'बराबरी') :
    match?.result === 'no_result' ? tx('No result', 'नतिजा छैन') : null;

  const pendingProposal = useMemo(() => proposals.find((p) => p.status === 'pending') ?? null, [proposals]);

  const handleRespondProposal = async (proposalId: string, accept: boolean) => {
    setRespondingId(proposalId);
    try {
      const { error } = await supabase.rpc('respond_match_time', {
        p_proposal_id: proposalId,
        p_accept: accept,
      });
      if (error) throw error;
      toast.success(
        accept ? tx('New match time accepted!', 'नयाँ खेल समय स्वीकार गरियो!') : tx('Reschedule proposal declined.', 'समय परिवर्तन प्रस्ताव अस्वीकार भयो।'),
        accept ? tx('Time Updated', 'समय अद्यावधिक') : tx('Proposal Declined', 'प्रस्ताव अस्वीकृत')
      );
      void loadMatchData(false);
    } catch (err) {
      toast.error(friendlyError(err), tx('Response Failed', 'प्रतिक्रिया असफल'));
    } finally {
      setRespondingId(null);
    }
  };

  const handleSubmitReschedule = async () => {
    if (!match) return;
    if (!/^([01]\d|2[0-3]):([0-5]\d)$/.test(proposedTime.trim())) {
      toast.warn(tx('Enter kick-off time as HH:MM (e.g. 17:00).', 'खेल सुरु समय HH:MM मा लेख्नुहोस् (जस्तै 17:00)।'));
      return;
    }
    setProposing(true);
    try {
      const targetDate = new Date();
      targetDate.setDate(targetDate.getDate() + selectedDateOffset);
      const pad = (v: number) => String(v).padStart(2, '0');
      const dateStr = `${targetDate.getFullYear()}-${pad(targetDate.getMonth() + 1)}-${pad(targetDate.getDate())}`;
      const startsAt = new Date(`${dateStr}T${proposedTime.trim()}:00`).toISOString();

      const { error } = await supabase.rpc('propose_match_time', {
        p_match_id: match.match_id,
        p_starts_at: startsAt,
        p_note: rescheduleNote.trim() || null,
      });

      if (error) throw error;

      toast.success(tx('Reschedule proposal sent to opposing team!', 'समय परिवर्तन प्रस्ताव प्रतिद्वन्द्वी टोलीलाई पठाइयो!'), tx('Proposal Sent', 'प्रस्ताव पठाइयो'));
      setRescheduleModalVisible(false);
      setRescheduleNote('');
      void loadMatchData(false);
    } catch (err) {
      toast.error(friendlyError(err), tx('Could Not Propose Time', 'समय प्रस्ताव गर्न सकिएन'));
    } finally {
      setProposing(false);
    }
  };

  const handleCancelMatch = () => {
    if (!match || cancelling) return;
    Alert.alert(
      tx('Cancel this match?', 'यो खेल रद्द गर्ने?'),
      tx('Cancelling within 6 hours of kick-off may affect team reliability.', 'खेल सुरु हुनुभन्दा ६ घण्टाभित्र रद्द गर्दा टोलीको विश्वसनीयतामा असर पर्न सक्छ।'),
      [
        { text: tx('Keep match', 'खेल राख्नुहोस्'), style: 'cancel' },
        {
          text: tx('Cancel match', 'खेल रद्द'),
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setCancelling(true);
              try {
                const { error } = await supabase.rpc('cancel_match', {
                  p_match_id: match.match_id,
                  p_reason: 'Cancelled from match details',
                });
                if (error) throw error;
                toast.success(tx('Match cancelled.', 'खेल रद्द गरियो।'));
                void loadMatchData(false);
              } catch (err) {
                toast.error(friendlyError(err), tx('Could not cancel', 'रद्द गर्न सकिएन'));
              } finally {
                setCancelling(false);
              }
            })();
          },
        },
      ],
    );
  };

  const lineupTeamA = useMemo(() => {
    return lineup.filter((p) => p.team_name.toLowerCase() === teamA.toLowerCase() || p.team_id === match?.team_a_id);
  }, [lineup, teamA, match?.team_a_id]);

  const lineupTeamB = useMemo(() => {
    return lineup.filter((p) => p.team_name.toLowerCase() === teamB.toLowerCase() || p.team_id === match?.team_b_id);
  }, [lineup, teamB, match?.team_b_id]);

  const activeLineup = selectedTeamTab === 'a' ? lineupTeamA : lineupTeamB;
  const isUserInLineup = useMemo(() => lineup.some((p) => p.user_id === currentUserId), [lineup, currentUserId]);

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
    pillRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 },
    teamLinksRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 10, marginTop: 10 },
    teamLink: { fontSize: 11.5, fontWeight: '700', color: colors.accent },
    pending: { fontSize: 11.5, textAlign: 'center', marginTop: 8 },
    detailsGrid: { gap: 12, marginBottom: 18 },
    detailRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    detailInfo: { flex: 1 },
    detailLabel: { fontSize: 10.5, textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: '700' },
    detailValue: { fontSize: 13.5, fontWeight: 'bold', marginTop: 2 },
    actions: { gap: 8, marginBottom: 28 },

    proposalCard: {
      backgroundColor: colors.surfaceAlt,
      borderWidth: 1,
      borderColor: colors.accent,
      borderRadius: radii.md,
      padding: 14,
      marginBottom: 16,
      gap: 8,
    },
    proposalTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    proposalTitle: { fontSize: 14, fontWeight: 'bold', color: colors.text },
    proposalText: { fontSize: 13, color: colors.textSecondary, lineHeight: 18 },
    proposalNote: {
      fontSize: 12,
      color: colors.text,
      fontStyle: 'italic',
      backgroundColor: colors.surface,
      padding: 8,
      borderRadius: radii.sm,
    },
    proposalActionRow: { flexDirection: 'row', gap: 10, marginTop: 4 },

    lineupCard: { padding: 14, marginBottom: 18, gap: 12 },
    lineupHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    lineupTeamTabs: { flexDirection: 'row', gap: 8, marginVertical: 4 },
    lineupTabBtn: {
      flex: 1,
      paddingVertical: 8,
      borderRadius: radii.sm,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      borderWidth: 1,
      borderColor: colors.border,
    },
    lineupTabBtnActive: { backgroundColor: colors.accent, borderColor: colors.accent },
    lineupTabText: { fontSize: 12, fontWeight: '600', color: colors.textSecondary },
    lineupTabTextActive: { color: colors.onPrimary, fontWeight: 'bold' },
    playerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 10,
      paddingVertical: 8,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    playerHighlight: { backgroundColor: colors.surfaceNeutral, borderRadius: radii.sm, paddingHorizontal: 6 },
    avatar: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: colors.surfaceAlt,
      alignItems: 'center',
      justifyContent: 'center',
    },
    avatarText: { fontSize: 12, fontWeight: 'bold', color: colors.accent },
    playerInfo: { flex: 1 },
    playerName: { fontSize: 13.5, fontWeight: '600', color: colors.text },
    playerPosition: { fontSize: 11, color: colors.textMuted },
    mySelectionBadge: { backgroundColor: colors.accent, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
    mySelectionText: { fontSize: 10, fontWeight: 'bold', color: colors.onPrimary },
    lineupEmpty: { color: colors.textMuted, fontSize: 12.5, textAlign: 'center', paddingVertical: 14 },

    modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', padding: 20 },
    modalContent: { backgroundColor: colors.surface, borderRadius: radii.lg, padding: 18, gap: 12 },
    modalTitle: { fontSize: 16, fontWeight: 'bold', color: colors.text },
    dateSelectorRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
    dateChip: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: radii.sm,
      backgroundColor: colors.surfaceAlt,
      borderWidth: 1,
      borderColor: colors.border,
    },
    dateChipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
    dateChipText: { fontSize: 12, color: colors.textSecondary },
    dateChipTextActive: { color: colors.onPrimary, fontWeight: 'bold' },
    timeInput: {
      backgroundColor: colors.surfaceAlt,
      borderRadius: radii.md,
      padding: 10,
      color: colors.text,
      fontSize: 14,
      borderWidth: 1,
      borderColor: colors.border,
    },
    modalBtns: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 8 },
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
      <Screen
        header={
          <View style={styles.header}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Go back', 'फर्कनुहोस्')} onPress={() => router.back()}>
              <Ionicons name="chevron-back" size={24} color={colors.primary} />
            </TouchableOpacity>
            <Text style={[styles.title, { color: colors.text }]}>{tx('Match Details', 'खेल विवरण')}</Text>
            <View style={{ width: 24 }} />
          </View>
        }
      >
        <EmptyState
          emoji={loadError ? '⚠️' : '📅'}
          title={loadError ? tx('Could not load match', 'खेल लोड गर्न सकिएन') : tx('Match not found', 'खेल भेटिएन')}
          subtitle={loadError ?? tx('Only players in this match can view its details. It may also have been cancelled.', 'यो खेलका खेलाडीहरूले मात्र विवरण हेर्न सक्छन्। यो रद्द पनि भएको हुन सक्छ।')}
          actions={
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {loadError ? <Button label={tx('Retry', 'पुनःप्रयास')} variant="primary" size="sm" onPress={() => void loadMatchData(false)} /> : null}
              <Button label={tx('My Matches', 'मेरा खेलहरू')} variant={loadError ? 'outline' : 'primary'} size="sm" onPress={() => router.push('/mymatcheslistscreen')} />
            </View>
          }
        />
      </Screen>
    );
  }

  const showScore = match ? match.result_status === 'confirmed' && match.my_score != null : Boolean(prefill.scoreA);

  const availableDateChips = [
    { label: 'Tomorrow', labelNe: 'भोलि', offset: 1 },
    { label: '+2 Days', labelNe: '+२ दिन', offset: 2 },
    { label: '+3 Days', labelNe: '+३ दिन', offset: 3 },
    { label: '+5 Days', labelNe: '+५ दिन', offset: 5 },
    { label: '+7 Days', labelNe: '+७ दिन', offset: 7 },
  ];

  return (
    <Screen header={
      <View style={styles.header}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Go back', 'फर्कनुहोस्')} onPress={() => router.back()}>
          <Ionicons name="chevron-back" size={24} color={colors.primary} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text }]}>{tx('Match Details', 'खेल विवरण')}</Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Refresh match', 'खेल रिफ्रेस')} onPress={() => void loadMatchData(true)}>
          <Ionicons name="refresh-outline" size={20} color={colors.primary} />
        </TouchableOpacity>
      </View>
    }>
      <ScrollView
        showsVerticalScrollIndicator={false}
        style={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadMatchData(true)} tintColor={colors.accent} />}
      >
        <Card style={styles.scorecard}>
          <View style={styles.pillRow}>
            {match ? <Pill label={match.status.replace('_', ' ')} variant={match.status === 'completed' ? 'success' : match.status === 'cancelled' ? 'danger' : 'info'} /> : null}
            {resultLabel ? <Pill label={resultLabel} variant={match?.result === 'won' ? 'success' : match?.result === 'lost' ? 'danger' : 'muted'} /> : null}
            {isUserInLineup ? <Pill label={tx('In Lineup ⭐', 'लाइनअपमा ⭐')} variant="success" /> : null}
          </View>
          <Scoreboard
            teamA={teamA}
            teamB={teamB}
            scoreA={showScore ? (scoreA ?? 0) : 0}
            scoreB={showScore ? (scoreB ?? 0) : 0}
          />
          {match?.team_a_id && match?.team_b_id ? (
            <View style={styles.teamLinksRow}>
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => router.push({ pathname: '/teamprofiledetailscreen', params: { id: match.team_a_id! } })}
              >
                <Text style={styles.teamLink}>{tx('View', 'हेर्नुहोस्')} {teamA} →</Text>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                onPress={() => router.push({ pathname: '/teamprofiledetailscreen', params: { id: match.team_b_id! } })}
              >
                <Text style={styles.teamLink}>{tx('View', 'हेर्नुहोस्')} {teamB} →</Text>
              </TouchableOpacity>
            </View>
          ) : null}
          {!showScore ? (
            <Text style={[styles.pending, { color: colors.textMuted }]}>{tx('Score not confirmed yet', 'स्कोर अझ पुष्टि भएको छैन')}</Text>
          ) : null}
        </Card>

        {pendingProposal ? (
          <View style={styles.proposalCard}>
            <View style={styles.proposalTitleRow}>
              <Ionicons name="time-outline" size={18} color={colors.accent} />
              <Text style={styles.proposalTitle}>{tx('Reschedule Request', 'समय परिवर्तन अनुरोध')}</Text>
            </View>
            <Text style={styles.proposalText}>
              <Text style={{ fontWeight: 'bold' }}>{pendingProposal.proposed_by_team_name}</Text> {tx('proposed to reschedule this match to', 'ले यो खेलको समय परिवर्तन गर्न प्रस्ताव गर्यो')}{' '}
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
                  label={tx('Accept New Time', 'नयाँ समय स्वीकार')}
                  variant="primary"
                  size="sm"
                  loading={respondingId === pendingProposal.id}
                  onPress={() => void handleRespondProposal(pendingProposal.id, true)}
                />
                <Button
                  label={tx('Decline', 'अस्वीकार')}
                  variant="outline"
                  size="sm"
                  onPress={() => void handleRespondProposal(pendingProposal.id, false)}
                />
              </View>
            ) : pendingProposal.is_my_proposal ? (
              <Text style={{ fontSize: 12, color: colors.textMuted, fontStyle: 'italic' }}>
                {tx('Waiting for the opposing team to accept or decline…', 'प्रतिद्वन्द्वी टोलीको स्वीकृति वा अस्वीृतिको पर्खाइमा…')}
              </Text>
            ) : null}
          </View>
        ) : null}

        <SectionTitle title={tx('Match Info & Ground Tracking', 'खेल जानकारी र मैदान ट्र्याकिङ')} />
        <Card style={{ padding: 14, marginBottom: 16 }}>
          <View style={styles.detailsGrid}>
            <DetailRow
              icon="calendar-outline"
              label={tx('Date & Time', 'मिति र समय')}
              value={match ? new Date(match.starts_at).toLocaleString('en-NP', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : tx('TBD', 'तय हुने')}
            />
            <DetailRow icon="options-outline" label={tx('Format', 'ढाँचा')} value={match?.format ?? tx('Standard', 'मानक')} />
            <DetailRow
              icon="information-circle-outline"
              label={tx('Status', 'अवस्था')}
              value={[match?.status?.replace('_', ' '), match?.result_status && match.result_status !== 'confirmed' ? match.result_status : ''].filter(Boolean).join(' · ') || tx('Scheduled', 'तय भएको')}
            />
            {match?.cancel_reason ? (
              <DetailRow icon="close-circle-outline" label={tx('Cancelled', 'रद्द')} value={match.cancel_reason} />
            ) : null}
          </View>

          <GroundLocationActions
            groundId={match?.ground_id}
            groundName={venue || tx('Match Ground', 'खेल मैदान')}
            lat={match?.ground_lat}
            lng={match?.ground_lng}
            pricing={groundPricing}
            userLocation={userLocation}
          />
        </Card>

        <SectionTitle title={tx('Player Lineup', 'खेलाडी लाइनअप')} />
        <Card style={styles.lineupCard}>
          <View style={styles.lineupHeaderRow}>
            <Text style={{ fontSize: 13, fontWeight: 'bold', color: colors.text }}>
              {tx('Starting Selection', 'प्रारम्भिक चयन')} ({lineup.length} {tx('players announced', 'खेलाडी घोषित')})
            </Text>
            {match && match.status === 'scheduled' ? (
              <TouchableOpacity onPress={() => router.push({ pathname: '/lineupscreen', params: { matchId: match.match_id } } as any)}>
                <Text style={{ fontSize: 12, fontWeight: 'bold', color: colors.accent }}>{tx('Edit Squad', 'खेलाडी टोली सम्पादन')}</Text>
              </TouchableOpacity>
            ) : null}
          </View>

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

          {activeLineup.length > 0 ? (
            activeLineup.map((player) => {
              const isMe = player.user_id === currentUserId;
              const initials = player.display_name.split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('');
              return (
                <TouchableOpacity
                  key={player.user_id}
                  accessibilityRole="button"
                  style={[styles.playerRow, isMe && styles.playerHighlight]}
                  onPress={() => router.push({ pathname: '/singleplayerprofilescreen', params: { id: player.user_id } })}
                >
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>{initials}</Text>
                  </View>
                  <View style={styles.playerInfo}>
                    <Text style={styles.playerName}>{player.display_name}</Text>
                    <Text style={styles.playerPosition}>
                      {player.position || tx('Player', 'खेलाडी')}
                      {player.is_captain ? ` · ${tx('Captain', 'कप्तान')}` : ''}
                      {player.source === 'spot' ? ` · ${tx('Recruited Spot', 'भर्ना स्थान')}` : ''}
                    </Text>
                  </View>
                  {isMe ? (
                    <View style={styles.mySelectionBadge}>
                      <Text style={styles.mySelectionText}>{tx('You', 'तपाईं')}</Text>
                    </View>
                  ) : (
                    <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                  )}
                </TouchableOpacity>
              );
            })
          ) : (
            <Text style={styles.lineupEmpty}>
              {tx('Lineup has not been published yet for', 'लाइनअप अझ प्रकाशित भएको छैन')} {selectedTeamTab === 'a' ? teamA : teamB}.
            </Text>
          )}
        </Card>

        <View style={styles.actions}>
          {match && match.result_status !== 'confirmed' && match.status !== 'cancelled' ? (
            <Button label={tx('Submit / View Result', 'नतिजा पेश / हेर्नुहोस्')} variant="primary" size="sm" onPress={() => router.push({ pathname: '/matchresultsubmitscreen', params: { matchId: match.match_id } } as any)} />
          ) : null}
          {match && match.result_status === 'confirmed' ? (
            <>
              <Button label={tx('Rate Opponent Team', 'प्रतिद्वन्द्वी टोली मूल्याङ्कन')} variant="primary" size="sm" onPress={() => router.push({ pathname: '/matchratingscreen', params: { matchId: match.match_id } } as any)} />
              <Button label={tx('Rate Individual Players', 'व्यक्तिगत खेलाडी मूल्याङ्कन')} variant="soft" size="sm" onPress={() => router.push({ pathname: '/rateindividualplayersscreen', params: { matchId: match.match_id } } as any)} />
            </>
          ) : null}
          {match && match.status === 'scheduled' ? (
            <>
              <Button label={tx('Set Lineup', 'लाइनअप तोक्नुहोस्')} variant="soft" size="sm" onPress={() => router.push({ pathname: '/lineupscreen', params: { matchId: match.match_id } } as any)} />
              {isCaptainOrAdmin ? (
                <Button
                  label={tx('Recruit Extra Players', 'थप खेलाडी भर्ना')}
                  variant="soft"
                  size="sm"
                  onPress={() => router.push({ pathname: '/postopenspotsscreen', params: { matchId: match.match_id } } as any)}
                />
              ) : null}
              <Button
                label={tx('Reschedule Match', 'खेल समय परिवर्तन')}
                variant="outline"
                size="sm"
                onPress={() => setRescheduleModalVisible(true)}
              />
            </>
          ) : null}
          <Button label={tx('Match Chat', 'खेल च्याट')} variant="outline" size="sm" onPress={() => router.push({ pathname: '/matchchatscreen', params: { matchId } } as any)} />
          {match?.league_id ? (
            <Button label={tx('League Bracket', 'लिग ब्राकेट')} variant="soft" size="sm" onPress={() => router.push({ pathname: '/bracketscreen', params: { id: match.league_id! } } as any)} />
          ) : null}
          {match && match.status === 'scheduled' && isCaptainOrAdmin ? (
            <Button
              label={cancelling ? tx('Cancelling…', 'रद्द हुँदै…') : tx('Cancel Match', 'खेल रद्द')}
              variant="danger"
              size="sm"
              loading={cancelling}
              onPress={handleCancelMatch}
            />
          ) : null}
        </View>
      </ScrollView>

      <Modal visible={rescheduleModalVisible} transparent animationType="slide" onRequestClose={() => setRescheduleModalVisible(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>{tx('Propose New Match Time', 'नयाँ खेल समय प्रस्ताव')}</Text>
            <Text style={{ fontSize: 13, color: colors.textSecondary }}>
              {tx('Pick a new day and kick-off time. The opposing team will receive a proposal notification to confirm or decline.', 'नयाँ दिन र खेल सुरु समय रोज्नुहोस्। प्रतिद्वन्द्वी टोलीलाई पुष्टि वा अस्वीकृतिको सूचना आउनेछ।')}
            </Text>

            <Text style={{ fontSize: 12, fontWeight: 'bold', color: colors.text }}>{tx('Select Date:', 'मिति रोज्नुहोस्:')}</Text>
            <View style={styles.dateSelectorRow}>
              {availableDateChips.map((chip) => (
                <TouchableOpacity
                  key={chip.offset}
                  style={[styles.dateChip, selectedDateOffset === chip.offset && styles.dateChipActive]}
                  onPress={() => setSelectedDateOffset(chip.offset)}
                >
                  <Text style={[styles.dateChipText, selectedDateOffset === chip.offset && styles.dateChipTextActive]}>
                    {tx(chip.label, chip.labelNe)}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <Text style={{ fontSize: 12, fontWeight: 'bold', color: colors.text }}>{tx('Kick-off Time (HH:MM):', 'खेल सुरु समय (HH:MM):')}</Text>
            <TextInput
              style={styles.timeInput}
              value={proposedTime}
              onChangeText={setProposedTime}
              placeholder="17:00"
              placeholderTextColor={colors.textMuted}
              maxLength={5}
            />

            <Text style={{ fontSize: 12, fontWeight: 'bold', color: colors.text }}>{tx('Reason (optional):', 'कारण (वैकल्पिक):')}</Text>
            <TextInput
              style={[styles.timeInput, { minHeight: 60 }]}
              value={rescheduleNote}
              onChangeText={setRescheduleNote}
              placeholder={tx('e.g. Ground renovation / Heavy rain forecasted', 'जस्तै: मैदान मर्मत / भारी वर्षाको पूर्वानुमान')}
              placeholderTextColor={colors.textMuted}
              multiline
              maxLength={200}
            />

            <View style={styles.modalBtns}>
              <Button
                label={tx('Cancel', 'रद्द')}
                variant="outline"
                size="sm"
                onPress={() => setRescheduleModalVisible(false)}
              />
              <Button
                label={proposing ? tx('Sending…', 'पठाउँदै…') : tx('Send Proposal', 'प्रस्ताव पठाउनुहोस्')}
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

import { friendlyError } from '@/lib/errors';
import { debounce } from '@/lib/debounce';
import { realtimeStatusLogger } from '@/lib/diagnostics';
import { memo, useCallback, useMemo, useState } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  RefreshControl,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconButton,
  Screen,
  ScreenHeader,
  Select,
  StatusPill,
  TextArea,
  showConfirm,
  useToast,
} from '@/components/ui';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { invalidateMatches, invalidateChallenges } from '@/lib/queries';
import { useThemeColors } from '@/theme/theme-context';
import { control, fontSize, radii, spacing } from '@/theme/colors';
import { FormSkeleton } from '@/components/shimmer';
import { selectGroundsWithPricing, type GroundPricingFields } from '@/lib/ground-pricing';
import { useLiveUserLocation } from '@/lib/ground-location';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';
import { useLanguage } from '@/lib/i18n';
import { buildChallengeShareMessage } from '@/lib/share-links';

type Challenge = {
  id: string;
  team_id: string;
  team_name: string;
  sport_id: number;
  sport_name: string;
  ground_id?: string | null;
  ground_name: string;
  lat?: number | null;
  lng?: number | null;
  starts_at: string;
  players_per_side: number;
  skill: string;
  format: string | null;
  notes: string | null;
  status: string;
  target_team_id?: string | null;
};
type TeamOption = { team_id: string; teams: { name: string; sport_id: number } | { name: string; sport_id: number }[] };
type RequestRow = {
  id: string;
  team_id: string;
  status: string;
  message?: string | null;
  created_at: string;
  team: { name: string } | { name: string }[];
};

type RequestCardProps = {
  request: RequestRow;
  styles: ReturnType<typeof createStyles>;
  teamLabel: string;
  requestedLabel: string;
  declineLabel: string;
  acceptLabel: string;
  busy: boolean;
  onOpenTeam: (teamId: string) => void;
  onDecide: (requestId: string) => void;
  onAccept: (requestId: string) => void;
};

const RequestCard = memo(function RequestCard({
  request,
  styles,
  teamLabel,
  requestedLabel,
  declineLabel,
  acceptLabel,
  busy,
  onOpenTeam,
  onDecide,
  onAccept,
}: RequestCardProps) {
  const relation = Array.isArray(request.team) ? request.team[0] : request.team;
  return (
    <Card style={styles.requestCard}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${teamLabel}: ${relation?.name ?? teamLabel}`}
        onPress={() => onOpenTeam(request.team_id)}
      >
        <Text style={styles.reqTeam}>{relation?.name ?? teamLabel} →</Text>
      </Pressable>
      <Text style={styles.reqCap}>{requestedLabel} {new Date(request.created_at).toLocaleDateString()}</Text>
      {request.message ? <Text style={styles.reqMessage}>&ldquo;{request.message}&rdquo;</Text> : null}
      <View style={styles.reqActionRow}>
        <Button
          label={declineLabel}
          variant="outline"
          size="md"
          style={{ flex: 1 }}
          disabled={busy}
          onPress={() => onDecide(request.id)}
        />
        <Button
          label={acceptLabel}
          variant="primary"
          size="md"
          style={{ flex: 1 }}
          disabled={busy}
          onPress={() => onAccept(request.id)}
        />
      </View>
    </Card>
  );
});

function createStyles(colors: ReturnType<typeof useThemeColors>) {
  return StyleSheet.create({
    content: { paddingBottom: spacing.xl },
    vsRow: { flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center' },
    teamBox: { alignItems: 'center', width: 118 },
    avatar: {
      width: 44,
      height: 44,
      borderRadius: radii.pill,
      backgroundColor: colors.surfaceAlt,
      justifyContent: 'center',
      alignItems: 'center',
      marginBottom: spacing.xs,
    },
    placeholderAvatar: { backgroundColor: colors.surfaceNeutral },
    avatarText: { color: colors.text, fontSize: fontSize.body, fontWeight: '700' },
    teamName: { color: colors.text, fontSize: fontSize.small, fontWeight: '600', textAlign: 'center' },
    teamLinkHint: { color: colors.accent, fontSize: fontSize.label, marginTop: 2 },
    vsText: { color: colors.accent, fontSize: fontSize.h3, fontWeight: '800' },
    cardGap: { marginBottom: spacing.base },
    infoTitle: { color: colors.text, fontWeight: '700', fontSize: fontSize.body, marginBottom: spacing.xs },
    infoSub: { color: colors.textSecondary, fontSize: fontSize.small, marginTop: spacing.xs },
    sectionTitle: { color: colors.text, fontSize: fontSize.h3, fontWeight: '700', marginTop: spacing.md, marginBottom: spacing.base },
    dropdownRow: { gap: spacing.md, paddingVertical: 2, paddingRight: spacing.xs, marginBottom: spacing.md },
    dropdownItem: { width: control.selectRowWidth, marginBottom: 0 },
    requestCard: { marginBottom: spacing.md },
    reqTeam: { color: colors.text, fontWeight: '700', fontSize: fontSize.body },
    reqCap: { color: colors.textMuted, fontSize: fontSize.caption, marginTop: spacing.xs },
    reqMessage: { color: colors.textSecondary, fontSize: fontSize.small, fontStyle: 'italic', marginTop: spacing.xs },
    reqActionRow: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.md },
  });
}

function statusTone(status: string): 'success' | 'danger' | 'warn' | 'live' | 'info' | 'muted' {
  if (status === 'open') return 'live';
  if (status === 'accepted' || status === 'scheduled' || status === 'completed') return 'success';
  if (status === 'cancelled') return 'danger';
  if (status === 'declined' || status === 'expired') return 'warn';
  return 'muted';
}

export default function ChallengeDetailScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => createStyles(colors), [colors]);

  const navigation = useAppNavigation();
  const toast = useToast();
  const { language } = useLanguage();
  const tx = useCallback((english: string, nepali: string) => language === 'ne' ? nepali : english, [language]);
  const { location: userLocation } = useLiveUserLocation(true);
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [groundPricing, setGroundPricing] = useState<GroundPricingFields | null>(null);
  const [linkedMatchId, setLinkedMatchId] = useState<string | null>(null);
  const [teams, setTeams] = useState<{ id: string; name: string; sportId: number }[]>([]);
  const [selectedRequestTeamId, setSelectedRequestTeamId] = useState('');
  const [requestMessage, setRequestMessage] = useState('');
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [myRequest, setMyRequest] = useState<string | null>(null);
  const [myRequestId, setMyRequestId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async (activeCheck: () => boolean, isRefresh = false) => {
    if (isRefresh && activeCheck()) setRefreshing(true);
    if (!isSupabaseConfigured || !id) {
      if (activeCheck()) { setLoading(false); setRefreshing(false); }
      return;
    }
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!auth.user) throw new Error(tx('Sign in to view challenge details and send team requests.', 'चुनौती विवरण हेर्न र टोली अनुरोध पठाउन साइन इन गर्नुहोस्।'));
      const [challengeResult, teamResult, matchResult] = await Promise.all([
        supabase.from('challenges').select('id, team_id, sport_id, ground_id, ground_name, lat, lng, starts_at, players_per_side, skill, format, notes, status, target_team_id, teams!challenges_team_id_fkey(name), sports(name)').eq('id', id).maybeSingle(),
        supabase.from('team_members').select('team_id, teams!inner(name, sport_id)').eq('user_id', auth.user.id).in('role', ['admin', 'captain', 'vice_captain']).order('joined_at'),
        supabase.from('matches').select('id').eq('challenge_id', id).maybeSingle(),
      ]);
      if (challengeResult.error) throw challengeResult.error;
      if (teamResult.error) throw teamResult.error;
      if (!activeCheck()) return;
      setLoadError(null);
      setLinkedMatchId(matchResult.data?.id ?? null);
      const raw = challengeResult.data;
      if (!raw) { setChallenge(null); setGroundPricing(null); return; }
      const relation = Array.isArray(raw.teams) ? raw.teams[0] : raw.teams;
      const sportRelation = Array.isArray(raw.sports) ? raw.sports[0] : raw.sports;
      const value: Challenge = { ...raw, lat: raw.lat != null ? Number(raw.lat) : null, lng: raw.lng != null ? Number(raw.lng) : null, team_name: relation?.name ?? 'Team', sport_name: sportRelation?.name ?? 'Unknown sport' };
      setChallenge(value);
      if (raw.ground_id) {
        selectGroundsWithPricing<GroundPricingFields & { id: string }>({ id: raw.ground_id, limit: 1 })
          .then((rows) => { if (activeCheck()) setGroundPricing(rows[0] ?? null); })
          .catch(() => undefined);
      } else {
        setGroundPricing(null);
      }
      const mine = ((teamResult.data ?? []) as unknown as TeamOption[]).map((row) => {
        const t = Array.isArray(row.teams) ? row.teams[0] : row.teams;
        return { id: row.team_id, name: t?.name ?? 'Team', sportId: t?.sport_id ?? 0 };
      });
      setTeams(mine);
      const matchingMine = mine.filter((team) => team.sportId === raw.sport_id && team.id !== value.team_id);
      setSelectedRequestTeamId((current) => matchingMine.some((team) => team.id === current) ? current : matchingMine[0]?.id ?? '');
      if (mine.some((team) => team.id === value.team_id)) {
        const { data, error } = await supabase.from('challenge_requests').select('id, team_id, status, message, created_at, team:teams(name)').eq('challenge_id', id).order('created_at', { ascending: true });
        if (error) throw error;
        if (activeCheck()) setRequests((data ?? []) as unknown as RequestRow[]);
      } else if (matchingMine.length) {
        const { data, error } = await supabase
          .from('challenge_requests')
          .select('id, status')
          .eq('challenge_id', id)
          .in('team_id', matchingMine.map((t) => t.id))
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        if (!error && activeCheck()) {
          setMyRequest(data?.status ?? null);
          setMyRequestId(data?.status === 'pending' ? (data?.id ?? null) : null);
        }
      }
    } catch (error) {
      if (activeCheck()) {
        setLoadError(friendlyError(error));
        toast.error(friendlyError(error), tx('Could not load challenge', 'चुनौती लोड गर्न सकिएन'));
      }
    } finally {
      if (activeCheck()) { setLoading(false); setRefreshing(false); }
    }
  }, [id, toast, tx]);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    void load(() => active, false);
    // Live incoming requests: `challenge_requests` is in the realtime publication, so a
    // host captain sees new team requests without leaving/re-entering the screen. We only
    // use the event as a "something changed" trigger and refetch via the RLS-scoped load,
    // so no row contents are read from the payload.
    let scheduled: ReturnType<typeof debounce> | null = null;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    if (isSupabaseConfigured && id) {
      scheduled = debounce(() => { if (active) void load(() => active, false); }, 900);
      channel = supabase
        .channel(`challenge-detail:${id}:${Date.now()}:${Math.random().toString(36).slice(2, 7)}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'challenge_requests', filter: `challenge_id=eq.${id}` }, () => { scheduled?.run(); })
        .subscribe(realtimeStatusLogger('challenge-detail'));
    }
    return () => {
      active = false;
      scheduled?.cancel();
      if (channel) void supabase.removeChannel(channel);
    };
  }, [load, id]));

  const isOwner = !!challenge && teams.some((team) => team.id === challenge.team_id);
  const isTargetAdmin =
    !!challenge && !!challenge.target_team_id && challenge.target_team_id !== challenge.team_id
    && !isOwner && teams.some((team) => team.id === challenge.target_team_id);

  const respondDirected = async (accept: boolean) => {
    if (!challenge || busy) return;
    setBusy(true);
    const { data, error } = await supabase.rpc('respond_directed_challenge', {
      p_challenge_id: challenge.id,
      p_accept: accept,
    });
    setBusy(false);
    if (error) {
      toast.error(friendlyError(error), tx('Could not respond', 'जवाफ दिन सकिएन'));
      return;
    }
    if (accept && typeof data === 'string') {
      toast.success(tx('Challenge accepted! Match scheduled.', 'चुनौती स्वीकार भयो! खेल तालिकाबद्ध भयो।'));
      navigation.navigate('MatchDetails', { id: data });
    } else {
      toast.success(accept ? tx('Challenge accepted!', 'चुनौती स्वीकार भयो!') : tx('Challenge declined.', 'चुनौती अस्वीकार भयो।'));
      void load(() => true, false);
    }
  };
  const requestTeams = useMemo(
    () => challenge ? teams.filter((team) => team.sportId === challenge.sport_id && team.id !== challenge.team_id) : [],
    [challenge, teams],
  );

  const requestPlay = async () => {
    if (!challenge || !requestTeams.length || !selectedRequestTeamId) return;
    setBusy(true);
    const { data, error } = await supabase.rpc('request_challenge', {
      p_challenge_id: challenge.id,
      p_team_id: selectedRequestTeamId,
      p_message: requestMessage.trim() || null,
    });
    setBusy(false);
    if (error) {
      toast.error(friendlyError(error), tx('Could not request', 'अनुरोध गर्न सकिएन'));
      return;
    }
    setMyRequest('pending');
    setMyRequestId(typeof data === 'string' ? data : null);
    setRequestMessage('');
    toast.success(tx('Challenge request sent! Waiting for owner approval.', 'चुनौती अनुरोध पठाइयो! मालिकको स्वीकृति पर्खिरहेको छ।'));
  };

  const handleWithdrawRequest = async () => {
    if (!myRequestId || busy) return;
    const ok = await showConfirm({
      title: tx('Withdraw your request?', 'आफ्नो अनुरोध फिर्ता गर्ने?'),
      message: tx('The host team will no longer see your request. You can request again while the challenge is open.', 'आयोजक टोलीले तपाईंको अनुरोध अब देख्ने छैन। चुनौती खुला रहेसम्म तपाईंले फेरि अनुरोध गर्न सक्नुहुन्छ।'),
      cancelText: tx('Keep request', 'अनुरोध राख्नुहोस्'),
      confirmText: tx('Withdraw', 'फिर्ता लिनुहोस्'),
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    const { error } = await supabase.rpc('withdraw_challenge_request', { p_request_id: myRequestId });
    setBusy(false);
    if (error) {
      toast.error(friendlyError(error), tx('Could not withdraw request', 'अनुरोध फिर्ता गर्न सकिएन'));
      return;
    }
    invalidateChallenges();
    setMyRequest(null);
    setMyRequestId(null);
    toast.success(tx('Your request was withdrawn.', 'तपाईंको अनुरोध फिर्ता लिइयो।'), tx('Withdrawn', 'फिर्ता लिइयो'));
  };

  const decide = useCallback(async (requestId: string, accept: boolean) => {
    setBusy(true);
    const { data, error } = await supabase.rpc('decide_challenge_request', { p_request_id: requestId, p_accept: accept });
    setBusy(false);
    if (error) {
      toast.error(friendlyError(error), tx('Could not update request', 'अनुरोध अद्यावधिक गर्न सकिएन'));
      return;
    }
    invalidateMatches();
    invalidateChallenges();
    if (accept && typeof data === 'string') {
      toast.success(tx('Challenge accepted! Match scheduled.', 'चुनौती स्वीकार भयो! खेल तालिकाबद्ध भयो।'));
      navigation.navigate('MatchDetails', { id: data });
    } else {
      setRequests((current) => current.filter((row) => row.id !== requestId));
      toast.success(accept ? tx('Challenge accepted!', 'चुनौती स्वीकार भयो!') : tx('Request declined.', 'अनुरोध अस्वीकार भयो।'));
    }
  }, [toast, tx, navigation]);

  const handleOpenTeam = useCallback((teamId: string) => {
    navigation.navigate('TeamProfileDetail', { id: teamId });
  }, [navigation]);
  const handleDecideDecline = useCallback((requestId: string) => { void decide(requestId, false); }, [decide]);
  const handleDecideAccept = useCallback((requestId: string) => { void decide(requestId, true); }, [decide]);

  const handleCancelChallenge = async () => {
    if (!challenge || busy) return;
    const ok = await showConfirm({
      title: tx('Cancel this challenge?', 'यो चुनौती रद्द गर्ने?'),
      message: tx('Pending requests will be declined and teams notified.', 'बाँकी अनुरोधहरू अस्वीकार गरिनेछ र टोलीहरूलाई सूचित गरिनेछ।'),
      cancelText: tx('Keep open', 'खुला राख्नुहोस्'),
      confirmText: tx('Cancel challenge', 'चुनौती रद्द गर्नुहोस्'),
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    const { error } = await supabase.rpc('cancel_challenge', { p_challenge_id: challenge.id });
    setBusy(false);
    if (error) {
      toast.error(friendlyError(error));
      return;
    }
    setChallenge((prev) => (prev ? { ...prev, status: 'cancelled' } : prev));
    toast.success(tx('Challenge cancelled.', 'चुनौती रद्द गरियो।'));
  };

  const handleRefresh = useCallback(() => { void load(() => true, true); }, [load]);
  const handleRetry = useCallback(() => { void load(() => true, true); }, [load]);
  const openTeam = useCallback(() => {
    if (challenge) handleOpenTeam(challenge.team_id);
  }, [challenge, handleOpenTeam]);

  const handleShareChallenge = async () => {
    if (!challenge) return;
    try {
      await Share.share({
        message: buildChallengeShareMessage({
          challengeId: challenge.id,
          teamName: challenge.team_name,
          sportName: challenge.sport_name,
          startsAt: challenge.starts_at,
          groundName: challenge.ground_name,
          playersPerSide: challenge.players_per_side,
          skill: challenge.skill,
          format: challenge.format,
          status: challenge.status,
        }),
      });
    } catch {
      // Share sheet dismissed
    }
  };

  return (
    <Screen
      contentStyle={styles.content}
      header={
        <ScreenHeader
          title={tx('Challenge details', 'चुनौती विवरण')}
          left={
            <IconButton
              icon="chevron-back"
              variant="ghost"
              accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')}
              onPress={navigation.goBack}
            />
          }
          right={
            <IconButton
              icon="share-social-outline"
              variant="ghost"
              accessibilityLabel={tx('Share challenge', 'चुनौती साझा गर्नुहोस्')}
              disabled={!challenge}
              onPress={() => void handleShareChallenge()}
            />
          }
        />
      }
      scrollViewProps={{
        refreshControl: (
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} tintColor={colors.accent} />
        ),
      }}
    >
      {loading ? <FormSkeleton rows={3} /> : loadError && !challenge ? (
        <ErrorState
          title={tx('Could not load challenge', 'चुनौती लोड गर्न सकिएन')}
          message={loadError}
          retryLabel={tx('Try again', 'फेरि प्रयास गर्नुहोस्')}
          onRetry={handleRetry}
        />
      ) : !challenge ? (
        <EmptyState
          emoji="🏆"
          title={tx('Challenge unavailable', 'चुनौती उपलब्ध छैन')}
          subtitle={tx('This challenge is unavailable or no ID was provided.', 'यो चुनौती उपलब्ध छैन वा कुनै ID दिइएको छैन।')}
          actions={
            <Button label={tx('Browse Open Challenges', 'खुला चुनौतीहरू हेर्नुहोस्')} variant="primary" size="sm" onPress={() => navigation.navigate('OpenChallenges')} />
          }
        />
      ) : (
        <>
          <Card style={styles.cardGap}>
            <View style={styles.vsRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${tx('View team profile', 'टोली प्रोफाइल हेर्नुहोस्')}: ${challenge.team_name}`}
                style={styles.teamBox}
                onPress={openTeam}
              >
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>
                    {challenge.team_name.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('')}
                  </Text>
                </View>
                <Text style={styles.teamName}>{challenge.team_name}</Text>
                <Text style={styles.teamLinkHint}>{tx('View profile', 'प्रोफाइल हेर्नुहोस्')}</Text>
              </Pressable>
              <Text style={styles.vsText}>VS</Text>
              <View style={styles.teamBox}>
                <View style={[styles.avatar, styles.placeholderAvatar]}>
                  <Text style={styles.avatarText}>{challenge.status === 'open' ? '?' : '✓'}</Text>
                </View>
                <StatusPill
                  label={challenge.status === 'open' ? tx('Open challenge', 'खुला चुनौती') : challenge.status}
                  tone={statusTone(challenge.status)}
                />
              </View>
            </View>
          </Card>

          <Card style={styles.cardGap}>
            <Text style={styles.infoTitle}>{challenge.sport_name} · {challenge.format ?? `${challenge.players_per_side} ${tx('a side', 'जना प्रति टोली')}`}</Text>
            <Text style={styles.infoSub}>{tx('When', 'मिति')}: {new Date(challenge.starts_at).toLocaleString()}</Text>
            <Text style={styles.infoSub}>{tx('Level', 'सीप स्तर')}: {challenge.skill} · {challenge.players_per_side} {tx('per side', 'जना प्रति टोली')}</Text>
            {challenge.notes ? <Text style={styles.infoSub}>{challenge.notes}</Text> : null}

            <GroundLocationActions
              groundId={challenge.ground_id}
              groundName={challenge.ground_name}
              lat={challenge.lat}
              lng={challenge.lng}
              pricing={groundPricing}
              userLocation={userLocation}
            />
          </Card>

          {linkedMatchId ? (
            <Button
              label={tx('Open Scheduled Match', 'तालिकाबद्ध खेल खोल्नुहोस्')}
              variant="primary"
              size="sm"
              onPress={() => navigation.navigate('MatchDetails', { id: linkedMatchId })}
              style={{ marginBottom: spacing.base }}
            />
          ) : null}

          {isOwner ? (
            <>
              <Text style={styles.sectionTitle}>{tx('Team requests', 'टोली अनुरोधहरू')}</Text>
              {requests.filter((r) => r.status === 'pending').length ? (
                requests.filter((r) => r.status === 'pending').map((request) => (
                  <RequestCard
                    key={request.id}
                    request={request}
                    styles={styles}
                    busy={busy}
                    teamLabel={tx('Team', 'टोली')}
                    requestedLabel={tx('Requested', 'अनुरोध गरिएको')}
                    declineLabel={tx('Decline', 'अस्वीकार')}
                    acceptLabel={tx('Accept & schedule', 'स्वीकार गरी तालिका बनाउनुहोस्')}
                    onOpenTeam={handleOpenTeam}
                    onDecide={handleDecideDecline}
                    onAccept={handleDecideAccept}
                  />
                ))
              ) : (
                <EmptyState
                  emoji="📨"
                  title={tx('No pending requests yet.', 'अहिलेसम्म कुनै अनुरोध छैन।')}
                />
              )}

              {challenge.status === 'open' ? (
                <Button
                  label={tx('Cancel Challenge', 'चुनौती रद्द गर्नुहोस्')}
                  variant="danger"
                  size="sm"
                  loading={busy}
                  onPress={handleCancelChallenge}
                  style={{ marginTop: spacing.sm }}
                />
              ) : null}
            </>
          ) : (
            <>
              {isTargetAdmin && challenge.status === 'open' ? (
                <>
                  <Text style={styles.sectionTitle}>{tx("You've been challenged", 'तपाईंलाई चुनौती दिइएको छ')}</Text>
                  <Card style={styles.cardGap}>
                    <Text style={styles.infoSub}>
                      {tx(`${challenge.team_name} invited your team. Accept to schedule the match, or decline.`, `${challenge.team_name} ले तपाईंको टोलीलाई निमन्त्रणा गरेको छ। खेल तालिकाबद्ध गर्न स्वीकार गर्नुहोस् वा अस्वीकार गर्नुहोस्।`)}
                    </Text>
                    <View style={styles.reqActionRow}>
                      <Button
                        label={tx('Decline', 'अस्वीकार')}
                        variant="outline"
                        size="md"
                        style={{ flex: 1 }}
                        disabled={busy}
                        onPress={() => void respondDirected(false)}
                      />
                      <Button
                        label={busy ? tx('Working…', 'काम भइरहेको…') : tx('Accept & schedule', 'स्वीकार गरी तालिका बनाउनुहोस्')}
                        variant="primary"
                        size="md"
                        style={{ flex: 1 }}
                        loading={busy}
                        disabled={busy}
                        onPress={() => void respondDirected(true)}
                      />
                    </View>
                  </Card>
                </>
              ) : (
                <>
                  <Text style={styles.sectionTitle}>{tx('Play this challenge', 'यो चुनौती खेल्नुहोस्')}</Text>
                  {requestTeams.length ? (
                    <>
                      <View style={styles.dropdownRow}>
                        <Select
                          label={tx('Your team', 'तपाईंको टोली')}
                          style={styles.dropdownItem}
                          value={selectedRequestTeamId || null}
                          options={requestTeams.map((team) => ({
                            value: team.id,
                            label: team.name,
                            icon: 'shield-checkmark-outline',
                          }))}
                          onChange={(value) => setSelectedRequestTeamId(value)}
                          placeholder={tx('Select a team', 'टोली छान्नुहोस्')}
                        />
                      </View>
                      {!myRequest && challenge.status === 'open' ? (
                        <TextArea
                          label={tx('Message to host (optional)', 'आयोजकलाई सन्देश (ऐच्छिक)')}
                          placeholder={tx('Optional message to the host captain (e.g. kit color, preferred format)...', 'आयोजक कप्तानलाई ऐच्छिक सन्देश (जस्तै: जर्सी रङ, मनपर्ने ढाँचा)...')}
                          value={requestMessage}
                          onChangeText={setRequestMessage}
                          maxLength={200}
                        />
                      ) : null}
                      {myRequest === 'pending' ? (
                        <Button
                          label={busy ? tx('Working…', 'काम भइरहेको…') : tx('Withdraw request', 'अनुरोध फिर्ता लिनुहोस्')}
                          variant="danger"
                          size="md"
                          loading={busy}
                          disabled={busy || !myRequestId}
                          onPress={() => void handleWithdrawRequest()}
                        />
                      ) : (
                        <Button
                          label={busy
                            ? tx('Sending…', 'पठाउँदै…')
                            : myRequest
                              ? `${tx('Request', 'अनुरोध')} ${myRequest}`
                              : challenge.status !== 'open'
                                ? `${tx('Challenge', 'चुनौती')} ${challenge.status}`
                                : `${tx('Request with', 'सँग अनुरोध')} ${requestTeams.find((team) => team.id === selectedRequestTeamId)?.name ?? tx('team', 'टोली')}`}
                          variant="primary"
                          size="md"
                          loading={busy}
                          disabled={busy || !!myRequest || challenge.status !== 'open' || !selectedRequestTeamId}
                          onPress={() => void requestPlay()}
                        />
                      )}
                    </>
                  ) : (
                    <EmptyState
                      emoji="🛡️"
                      title={tx('No eligible team', 'कुनै योग्य टोली छैन')}
                      subtitle={tx('A captain or vice-captain team in this sport is required to request this challenge.', 'यो चुनौतीको लागि अनुरोध गर्न यस खेलमा कप्तान वा उप-कप्तान भएको टोली आवश्यक छ।')}
                    />
                  )}
                </>
              )}
            </>
          )}
        </>
      )}
    </Screen>
  );
}

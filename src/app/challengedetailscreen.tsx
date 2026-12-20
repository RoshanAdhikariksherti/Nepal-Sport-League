import { friendlyError } from '@/lib/errors';
import { debounce } from '@/lib/debounce';
import { realtimeStatusLogger } from '@/lib/diagnostics';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useMemo, useState } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { Button, Select, useToast } from '@/components/ui';
import { screenColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { FormSkeleton } from '@/components/shimmer';
import { selectGroundsWithPricing, type GroundPricingFields } from '@/lib/ground-pricing';
import { useLiveUserLocation } from '@/lib/ground-location';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';
import { useLanguage } from '@/lib/i18n';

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

export default function ChallengeDetailScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
    container: commonStyles.screenContainer,
    header: commonStyles.header,
    headerTitle: commonStyles.headerTitle,
    content: commonStyles.content,
    vsCard: { backgroundColor: colors.surface, borderRadius: 10, padding: 16, flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', marginBottom: 16 },
    teamBox: { alignItems: 'center', width: 118 },
    avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceAlt, justifyContent: 'center', alignItems: 'center', marginBottom: 6 },
    placeholderAvatar: { backgroundColor: colors.surfaceNeutral },
    avatarText: commonStyles.avatarText,
    teamName: { color: colors.text, fontSize: 12, fontWeight: '600', textAlign: 'center' },
    teamLinkHint: { color: colors.accent, fontSize: 10, marginTop: 2 },
    vsText: { color: colors.accent, fontSize: 18, fontWeight: 'bold' },
    infoCard: { backgroundColor: colors.surface, borderRadius: 10, padding: 14, marginBottom: 16 },
    infoTitle: { color: colors.text, fontWeight: 'bold', fontSize: 14, marginBottom: 4 },
    infoSub: { color: colors.textSecondary, fontSize: 12, marginTop: 4 },
    sectionTitle: { color: colors.text, fontSize: 15, fontWeight: 'bold', marginTop: 12, marginBottom: 10 },
    dropdownRow: { gap: 12, paddingVertical: 2, paddingRight: 4, marginBottom: 10 },
    dropdownItem: { width: 160, marginBottom: 0 },
    messageInput: {
      backgroundColor: colors.surface,
      color: colors.text,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 12,
      paddingVertical: 10,
      fontSize: 13,
      marginBottom: 12,
      minHeight: 60,
      textAlignVertical: 'top',
    },
    requestCard: { backgroundColor: colors.surface, borderRadius: 10, padding: 14, marginBottom: 12 },
    reqTeam: { color: colors.text, fontWeight: 'bold', fontSize: 14 },
    reqCap: { color: colors.textMuted, fontSize: 11, marginTop: 4 },
    reqMessage: { color: colors.textSecondary, fontSize: 12, fontStyle: 'italic', marginTop: 6 },
    reqActionRow: { flexDirection: 'row', gap: 10, marginTop: 12 },
    declineBtn: { flex: 1, backgroundColor: colors.surfaceNeutral, paddingVertical: 10, borderRadius: 6, alignItems: 'center' },
    declineText: { color: colors.danger, fontWeight: 'bold', fontSize: 12 },
    acceptBtn: { flex: 1, backgroundColor: colors.accent, paddingVertical: 11, paddingHorizontal: 14, borderRadius: 8, alignItems: 'center' },
    acceptText: { color: colors.onPrimary, fontWeight: 'bold', fontSize: 13 },
    disabled: { opacity: 0.5 },
    emptyText: { color: colors.textMuted, fontSize: 13, textAlign: 'center', paddingVertical: 20 },
  }), [colors]);

  const navigation = useAppNavigation();
  const toast = useToast();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;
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
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState(false);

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
          .select('status')
          .eq('challenge_id', id)
          .in('team_id', matchingMine.map((t) => t.id))
          .limit(1)
          .maybeSingle();
        if (!error && activeCheck()) setMyRequest(data?.status ?? null);
      }
    } catch (error) {
      if (activeCheck()) toast.error(friendlyError(error), tx('Could not load challenge', 'चुनौती लोड गर्न सकिएन'));
    } finally {
      if (activeCheck()) { setLoading(false); setRefreshing(false); }
    }
  }, [id, toast]);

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
        .channel(`challenge-detail:${id}`)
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
    const { error } = await supabase.rpc('request_challenge', {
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
    setRequestMessage('');
    toast.success(tx('Challenge request sent! Waiting for owner approval.', 'चुनौती अनुरोध पठाइयो! मालिकको स्वीकृति पर्खिरहेको छ।'));
  };

  const decide = async (requestId: string, accept: boolean) => {
    setBusy(true);
    const { data, error } = await supabase.rpc('decide_challenge_request', { p_request_id: requestId, p_accept: accept });
    setBusy(false);
    if (error) {
      toast.error(friendlyError(error), tx('Could not update request', 'अनुरोध अद्यावधिक गर्न सकिएन'));
      return;
    }
    if (accept && typeof data === 'string') {
      toast.success(tx('Challenge accepted! Match scheduled.', 'चुनौती स्वीकार भयो! खेल तालिकाबद्ध भयो।'));
      navigation.navigate('MatchDetails', { id: data });
    } else {
      setRequests((current) => current.filter((row) => row.id !== requestId));
      toast.success(accept ? tx('Challenge accepted!', 'चुनौती स्वीकार भयो!') : tx('Request declined.', 'अनुरोध अस्वीकार भयो।'));
    }
  };

  const handleCancelChallenge = () => {
    if (!challenge || busy) return;
    Alert.alert(
      tx('Cancel this challenge?', 'यो चुनौती रद्द गर्ने?'),
      tx('Pending requests will be declined and teams notified.', 'बाँकी अनुरोधहरू अस्वीकार गरिनेछ र टोलीहरूलाई सूचित गरिनेछ।'),
      [
        { text: tx('Keep open', 'खुला राख्नुहोस्'), style: 'cancel' },
        {
          text: tx('Cancel challenge', 'चुनौती रद्द गर्नुहोस्'),
          style: 'destructive',
          onPress: () => {
            void (async () => {
              setBusy(true);
              const { error } = await supabase.rpc('cancel_challenge', { p_challenge_id: challenge.id });
              setBusy(false);
              if (error) {
                toast.error(friendlyError(error));
                return;
              }
              setChallenge((prev) => (prev ? { ...prev, status: 'cancelled' } : prev));
              toast.success(tx('Challenge cancelled.', 'चुनौती रद्द गरियो।'));
            })();
          },
        },
      ],
    );
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={[styles.header, screenColumn]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')} onPress={navigation.goBack}>
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{tx('Challenge details', 'चुनौती विवरण')}</Text>
        <View style={{ width: 24 }} />
      </View>
      <ScrollView
        contentContainerStyle={[styles.content, screenColumn]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(() => true, true)} tintColor={colors.accent} />}
      >
        {loading ? <FormSkeleton rows={3} /> : !challenge ? (
          <View style={{ alignItems: 'center', paddingVertical: 32, gap: 12 }}>
            <Text style={styles.emptyText}>{tx('This challenge is unavailable or no ID was provided.', 'यो चुनौती उपलब्ध छैन वा कुनै ID दिइएको छैन।')}</Text>
            <Button label={tx('Browse Open Challenges', 'खुला चुनौतीहरू हेर्नुहोस्')} variant="primary" size="sm" onPress={() => navigation.navigate('OpenChallenges')} />
          </View>
        ) : (
          <>
            <View style={styles.vsCard}>
              <TouchableOpacity
                accessibilityRole="button"
                style={styles.teamBox}
                onPress={() => navigation.navigate('TeamProfileDetail', { id: challenge.team_id })}
              >
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>
                    {challenge.team_name.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('')}
                  </Text>
                </View>
                <Text style={styles.teamName}>{challenge.team_name}</Text>
                <Text style={styles.teamLinkHint}>{tx('View profile', 'प्रोफाइल हेर्नुहोस्')}</Text>
              </TouchableOpacity>
              <Text style={styles.vsText}>VS</Text>
              <View style={styles.teamBox}>
                <View style={[styles.avatar, styles.placeholderAvatar]}>
                  <Text style={styles.avatarText}>{challenge.status === 'open' ? '?' : '✓'}</Text>
                </View>
                <Text style={styles.teamName}>{challenge.status === 'open' ? tx('Open challenge', 'खुला चुनौती') : challenge.status}</Text>
              </View>
            </View>

            <View style={styles.infoCard}>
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
            </View>

            {linkedMatchId ? (
              <Button
                label={tx('Open Scheduled Match', 'तालिकाबद्ध खेल खोल्नुहोस्')}
                variant="primary"
                size="sm"
                onPress={() => navigation.navigate('MatchDetails', { id: linkedMatchId })}
                style={{ marginBottom: 16 }}
              />
            ) : null}

            {isOwner ? (
              <>
                <Text style={styles.sectionTitle}>{tx('Team requests', 'टोली अनुरोधहरू')}</Text>
                {requests.filter((r) => r.status === 'pending').length ? (
                  requests.filter((r) => r.status === 'pending').map((request) => {
                    const t = Array.isArray(request.team) ? request.team[0] : request.team;
                    return (
                      <View key={request.id} style={styles.requestCard}>
                        <TouchableOpacity onPress={() => navigation.navigate('TeamProfileDetail', { id: request.team_id })}>
                          <Text style={styles.reqTeam}>{t?.name ?? tx('Team', 'टोली')} →</Text>
                        </TouchableOpacity>
                        <Text style={styles.reqCap}>{tx('Requested', 'अनुरोध गरिएको')} {new Date(request.created_at).toLocaleDateString()}</Text>
                        {request.message ? <Text style={styles.reqMessage}>&ldquo;{request.message}&rdquo;</Text> : null}
                        <View style={styles.reqActionRow}>
                          <TouchableOpacity style={styles.declineBtn} disabled={busy} onPress={() => void decide(request.id, false)}>
                            <Text style={styles.declineText}>{tx('Decline', 'अस्वीकार')}</Text>
                          </TouchableOpacity>
                          <TouchableOpacity style={styles.acceptBtn} disabled={busy} onPress={() => void decide(request.id, true)}>
                            <Text style={styles.acceptText}>{tx('Accept & schedule', 'स्वीकार गरी तालिका बनाउनुहोस्')}</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    );
                  })
                ) : (
                  <Text style={styles.emptyText}>{tx('No pending requests yet.', 'अहिलेसम्म कुनै अनुरोध छैन।')}</Text>
                )}

                {challenge.status === 'open' ? (
                  <Button
                    label={tx('Cancel Challenge', 'चुनौती रद्द गर्नुहोस्')}
                    variant="danger"
                    size="sm"
                    loading={busy}
                    onPress={handleCancelChallenge}
                    style={{ marginTop: 8 }}
                  />
                ) : null}
              </>
            ) : (
              <>
                {isTargetAdmin && challenge.status === 'open' ? (
                  <>
                    <Text style={styles.sectionTitle}>{tx("You've been challenged", 'तपाईंलाई चुनौती दिइएको छ')}</Text>
                    <View style={styles.infoCard}>
                      <Text style={styles.infoSub}>
                        {tx(`${challenge.team_name} invited your team. Accept to schedule the match, or decline.`, `${challenge.team_name} ले तपाईंको टोलीलाई निमन्त्रणा गरेको छ। खेल तालिकाबद्ध गर्न स्वीकार गर्नुहोस् वा अस्वीकार गर्नुहोस्।`)}
                      </Text>
                      <View style={styles.reqActionRow}>
                        <TouchableOpacity style={styles.declineBtn} disabled={busy} onPress={() => void respondDirected(false)}>
                          <Text style={styles.declineText}>{tx('Decline', 'अस्वीकार')}</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.acceptBtn} disabled={busy} onPress={() => void respondDirected(true)}>
                          <Text style={styles.acceptText}>{busy ? tx('Working…', 'काम भइरहेको…') : tx('Accept & schedule', 'स्वीकार गरी तालिका बनाउनुहोस्')}</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </>
                ) : (
                <>
                <Text style={styles.sectionTitle}>{tx('Play this challenge', 'यो चुनौती खेल्नुहोस्')}</Text>
                {requestTeams.length ? (
                  <>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.dropdownRow}>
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
                    </ScrollView>
                    {!myRequest && challenge.status === 'open' ? (
                      <TextInput
                        style={styles.messageInput}
                        placeholder={tx('Optional message to the host captain (e.g. kit color, preferred format)...', 'आयोजक कप्तानलाई ऐच्छिक सन्देश (जस्तै: जर्सी रङ, मनपर्ने ढाँचा)...')}
                        placeholderTextColor={colors.textPlaceholder}
                        value={requestMessage}
                        onChangeText={setRequestMessage}
                        multiline
                        maxLength={200}
                      />
                    ) : null}
                    <TouchableOpacity
                      style={[styles.acceptBtn, (busy || !!myRequest || challenge.status !== 'open' || !selectedRequestTeamId) && styles.disabled]}
                      disabled={busy || !!myRequest || challenge.status !== 'open' || !selectedRequestTeamId}
                      onPress={() => void requestPlay()}
                    >
                      <Text style={styles.acceptText}>
                        {busy
                          ? tx('Sending…', 'पठाउँदै…')
                          : myRequest
                            ? `${tx('Request', 'अनुरोध')} ${myRequest}`
                            : challenge.status !== 'open'
                              ? `${tx('Challenge', 'चुनौती')} ${challenge.status}`
                              : `${tx('Request with', 'सँग अनुरोध')} ${requestTeams.find((team) => team.id === selectedRequestTeamId)?.name ?? tx('team', 'टोली')}`}
                      </Text>
                    </TouchableOpacity>
                  </>
                ) : (
                  <Text style={styles.emptyText}>{tx('A captain or vice-captain team in this sport is required to request this challenge.', 'यो चुनौतीको लागि अनुरोध गर्न यस खेलमा कप्तान वा उप-कप्तान भएको टोली आवश्यक छ।')}</Text>
                )}
                </>
              )}
              </>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

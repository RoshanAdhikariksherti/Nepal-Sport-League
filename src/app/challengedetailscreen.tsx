import { friendlyError } from '@/lib/errors';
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
import { Button, useToast } from '@/components/ui';
import { screenColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { FormSkeleton } from '@/components/shimmer';
import { selectGroundsWithPricing, type GroundPricingFields } from '@/lib/ground-pricing';
import { useLiveUserLocation } from '@/lib/ground-location';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';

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
    teamOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
    teamOption: { backgroundColor: colors.surface, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16 },
    selectedTeamOption: { backgroundColor: colors.accent },
    teamOptionText: { color: colors.textSecondary, fontSize: 12 },
    selectedTeamOptionText: commonStyles.primaryButtonText,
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
      if (!auth.user) throw new Error('Sign in to view challenge details and send team requests.');
      const [challengeResult, teamResult, matchResult] = await Promise.all([
        supabase.from('challenges').select('id, team_id, sport_id, ground_id, ground_name, lat, lng, starts_at, players_per_side, skill, format, notes, status, teams(name), sports(name)').eq('id', id).maybeSingle(),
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
      if (activeCheck()) toast.error(friendlyError(error), 'Could not load challenge');
    } finally {
      if (activeCheck()) { setLoading(false); setRefreshing(false); }
    }
  }, [id, toast]);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    void load(() => active, false);
    return () => { active = false; };
  }, [load]));

  const isOwner = !!challenge && teams.some((team) => team.id === challenge.team_id);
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
      toast.error(friendlyError(error), 'Could not request');
      return;
    }
    setMyRequest('pending');
    setRequestMessage('');
    toast.success('Challenge request sent! Waiting for owner approval.');
  };

  const decide = async (requestId: string, accept: boolean) => {
    setBusy(true);
    const { data, error } = await supabase.rpc('decide_challenge_request', { p_request_id: requestId, p_accept: accept });
    setBusy(false);
    if (error) {
      toast.error(friendlyError(error), 'Could not update request');
      return;
    }
    if (accept && typeof data === 'string') {
      toast.success('Challenge accepted! Match scheduled.');
      navigation.navigate('MatchDetails', { id: data });
    } else {
      setRequests((current) => current.filter((row) => row.id !== requestId));
      toast.success(accept ? 'Challenge accepted!' : 'Request declined.');
    }
  };

  const handleCancelChallenge = () => {
    if (!challenge || busy) return;
    Alert.alert(
      'Cancel this challenge?',
      'Pending requests will be declined and teams notified.',
      [
        { text: 'Keep open', style: 'cancel' },
        {
          text: 'Cancel challenge',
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
              toast.success('Challenge cancelled.');
            })();
          },
        },
      ],
    );
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={[styles.header, screenColumn]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={navigation.goBack}>
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Challenge details</Text>
        <View style={{ width: 24 }} />
      </View>
      <ScrollView
        contentContainerStyle={[styles.content, screenColumn]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(() => true, true)} tintColor={colors.accent} />}
      >
        {loading ? <FormSkeleton rows={3} /> : !challenge ? (
          <View style={{ alignItems: 'center', paddingVertical: 32, gap: 12 }}>
            <Text style={styles.emptyText}>This challenge is unavailable or no ID was provided.</Text>
            <Button label="Browse Open Challenges" variant="primary" size="sm" onPress={() => navigation.navigate('OpenChallenges')} />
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
                <Text style={styles.teamLinkHint}>View profile</Text>
              </TouchableOpacity>
              <Text style={styles.vsText}>VS</Text>
              <View style={styles.teamBox}>
                <View style={[styles.avatar, styles.placeholderAvatar]}>
                  <Text style={styles.avatarText}>{challenge.status === 'open' ? '?' : '✓'}</Text>
                </View>
                <Text style={styles.teamName}>{challenge.status === 'open' ? 'Open challenge' : challenge.status}</Text>
              </View>
            </View>

            <View style={styles.infoCard}>
              <Text style={styles.infoTitle}>{challenge.sport_name} · {challenge.format ?? `${challenge.players_per_side} a side`}</Text>
              <Text style={styles.infoSub}>When: {new Date(challenge.starts_at).toLocaleString()}</Text>
              <Text style={styles.infoSub}>Level: {challenge.skill} · {challenge.players_per_side} per side</Text>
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
                label="Open Scheduled Match"
                variant="primary"
                size="sm"
                onPress={() => navigation.navigate('MatchDetails', { id: linkedMatchId })}
                style={{ marginBottom: 16 }}
              />
            ) : null}

            {isOwner ? (
              <>
                <Text style={styles.sectionTitle}>Team requests</Text>
                {requests.filter((r) => r.status === 'pending').length ? (
                  requests.filter((r) => r.status === 'pending').map((request) => {
                    const t = Array.isArray(request.team) ? request.team[0] : request.team;
                    return (
                      <View key={request.id} style={styles.requestCard}>
                        <TouchableOpacity onPress={() => navigation.navigate('TeamProfileDetail', { id: request.team_id })}>
                          <Text style={styles.reqTeam}>{t?.name ?? 'Team'} →</Text>
                        </TouchableOpacity>
                        <Text style={styles.reqCap}>Requested {new Date(request.created_at).toLocaleDateString()}</Text>
                        {request.message ? <Text style={styles.reqMessage}>&ldquo;{request.message}&rdquo;</Text> : null}
                        <View style={styles.reqActionRow}>
                          <TouchableOpacity style={styles.declineBtn} disabled={busy} onPress={() => void decide(request.id, false)}>
                            <Text style={styles.declineText}>Decline</Text>
                          </TouchableOpacity>
                          <TouchableOpacity style={styles.acceptBtn} disabled={busy} onPress={() => void decide(request.id, true)}>
                            <Text style={styles.acceptText}>Accept &amp; schedule</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    );
                  })
                ) : (
                  <Text style={styles.emptyText}>No pending requests yet.</Text>
                )}

                {challenge.status === 'open' ? (
                  <Button
                    label="Cancel Challenge"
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
                <Text style={styles.sectionTitle}>Play this challenge</Text>
                {requestTeams.length ? (
                  <>
                    {requestTeams.length > 1 ? (
                      <View style={styles.teamOptions}>
                        {requestTeams.map((team) => (
                          <TouchableOpacity
                            key={team.id}
                            accessibilityRole="button"
                            accessibilityState={{ selected: team.id === selectedRequestTeamId }}
                            style={[styles.teamOption, team.id === selectedRequestTeamId && styles.selectedTeamOption]}
                            onPress={() => setSelectedRequestTeamId(team.id)}
                          >
                            <Text style={[styles.teamOptionText, team.id === selectedRequestTeamId && styles.selectedTeamOptionText]}>
                              {team.name}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    ) : null}
                    {!myRequest && challenge.status === 'open' ? (
                      <TextInput
                        style={styles.messageInput}
                        placeholder="Optional message to the host captain (e.g. kit color, preferred format)..."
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
                          ? 'Sending…'
                          : myRequest
                            ? `Request ${myRequest}`
                            : challenge.status !== 'open'
                              ? `Challenge ${challenge.status}`
                              : `Request with ${requestTeams.find((team) => team.id === selectedRequestTeamId)?.name ?? 'team'}`}
                      </Text>
                    </TouchableOpacity>
                  </>
                ) : (
                  <Text style={styles.emptyText}>A captain or vice-captain team in this sport is required to request this challenge.</Text>
                )}
              </>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

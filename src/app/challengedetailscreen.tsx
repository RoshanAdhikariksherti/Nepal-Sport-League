import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useMemo, useState } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { screenColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { FormSkeleton } from '@/components/shimmer';

type Challenge = { id: string; team_id: string; sport_id: number; team_name: string; sport_name: string; ground_name: string; starts_at: string; players_per_side: number; skill: string; format: string | null; notes: string | null; status: string };
type TeamOption = { team_id: string; teams: { name: string; sport_id: number } | { name: string; sport_id: number }[] };
type RequestRow = { id: string; team_id: string; status: string; created_at: string; team: { name: string } | { name: string }[] };

export default function ChallengeDetailScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({ container: commonStyles.screenContainer, header: commonStyles.header, headerTitle: commonStyles.headerTitle, content: commonStyles.content, vsCard: { backgroundColor: colors.surface, borderRadius: 10, padding: 16, flexDirection: 'row', justifyContent: 'space-around', alignItems: 'center', marginBottom: 16 }, teamBox: { alignItems: 'center', width: 110 }, avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceAlt, justifyContent: 'center', alignItems: 'center', marginBottom: 6 }, placeholderAvatar: { backgroundColor: colors.surfaceNeutral }, avatarText: commonStyles.avatarText, teamName: { color: colors.text, fontSize: 11, textAlign: 'center' }, vsText: { color: colors.accent, fontSize: 18, fontWeight: 'bold' }, infoCard: { backgroundColor: colors.surface, borderRadius: 10, padding: 14, marginBottom: 16 }, infoTitle: { color: colors.text, fontWeight: 'bold', fontSize: 14, marginBottom: 4 }, infoSub: { color: colors.textSecondary, fontSize: 12, marginTop: 4 }, sectionTitle: { color: colors.text, fontSize: 15, fontWeight: 'bold', marginTop: 12, marginBottom: 10 }, teamOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 }, teamOption: { backgroundColor: colors.surface, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16 }, selectedTeamOption: { backgroundColor: colors.accent }, teamOptionText: { color: colors.textSecondary, fontSize: 12 }, selectedTeamOptionText: commonStyles.primaryButtonText, requestCard: { backgroundColor: colors.surface, borderRadius: 10, padding: 14, marginBottom: 12 }, reqTeam: { color: colors.text, fontWeight: 'bold' }, reqCap: { color: colors.textMuted, fontSize: 11, marginTop: 4 }, reqActionRow: { flexDirection: 'row', gap: 10, marginTop: 12 }, declineBtn: { flex: 1, backgroundColor: colors.surfaceNeutral, paddingVertical: 10, borderRadius: 6, alignItems: 'center' }, declineText: { color: colors.danger, fontWeight: 'bold', fontSize: 12 }, acceptBtn: { backgroundColor: colors.accent, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 6, alignItems: 'center' }, acceptText: { color: colors.background, fontWeight: 'bold', fontSize: 12 }, disabled: { opacity: 0.5 }, emptyText: { color: colors.textMuted, fontSize: 13, textAlign: 'center', paddingVertical: 20 } }), [colors]);

  const navigation = useAppNavigation();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [teams, setTeams] = useState<{ id: string; name: string; sportId: number }[]>([]);
  const [selectedRequestTeamId, setSelectedRequestTeamId] = useState('');
  const [requests, setRequests] = useState<RequestRow[]>([]);
  const [myRequest, setMyRequest] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (activeCheck: () => boolean) => {
    if (!isSupabaseConfigured || !id) { if (activeCheck()) setLoading(false); return; }
    try {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError) throw authError;
      if (!auth.user) throw new Error('Sign in to view challenge details and send team requests.');
      const [challengeResult, teamResult] = await Promise.all([
        supabase.from('challenges').select('id, team_id, sport_id, ground_name, starts_at, players_per_side, skill, format, notes, status, teams(name), sports(name)').eq('id', id).maybeSingle(),
        supabase.from('team_members').select('team_id, teams!inner(name, sport_id)').eq('user_id', auth.user.id).in('role', ['admin', 'captain', 'vice_captain']).order('joined_at'),
      ]);
      if (challengeResult.error) throw challengeResult.error;
      if (teamResult.error) throw teamResult.error;
      if (!activeCheck()) return;
      const raw = challengeResult.data;
      if (!raw) { setChallenge(null); return; }
      const relation = Array.isArray(raw.teams) ? raw.teams[0] : raw.teams;
      const sportRelation = Array.isArray(raw.sports) ? raw.sports[0] : raw.sports;
      const value: Challenge = { ...raw, team_name: relation?.name ?? 'Team', sport_name: sportRelation?.name ?? 'Unknown sport' };
      setChallenge(value);
      const mine = ((teamResult.data ?? []) as unknown as TeamOption[]).map((row) => { const t = Array.isArray(row.teams) ? row.teams[0] : row.teams; return { id: row.team_id, name: t?.name ?? 'Team', sportId: t?.sport_id ?? 0 }; });
      setTeams(mine);
      const matchingMine = mine.filter((team) => team.sportId === raw.sport_id && team.id !== value.team_id);
      setSelectedRequestTeamId((current) => matchingMine.some((team) => team.id === current) ? current : matchingMine[0]?.id ?? '');
      if (mine.some((team) => team.id === value.team_id)) {
        const { data, error } = await supabase.from('challenge_requests').select('id, team_id, status, created_at, team:teams(name)').eq('challenge_id', id).order('created_at', { ascending: true });
        if (error) throw error;
        if (activeCheck()) setRequests((data ?? []) as unknown as RequestRow[]);
      } else {
        const mineForSport = mine.filter((team) => team.sportId === raw.sport_id && team.id !== value.team_id);
        if (mineForSport.length) {
          const { data, error } = await supabase.from('challenge_requests').select('status').eq('challenge_id', id).eq('team_id', mineForSport[0].id).maybeSingle();
          if (!error && activeCheck()) setMyRequest(data?.status ?? null);
        }
      }
    } catch (error) { if (activeCheck()) Alert.alert('Could not load challenge', friendlyError(error)); }
    finally { if (activeCheck()) setLoading(false); }
  }, [id]);

  useFocusEffect(useCallback(() => { let active = true; setLoading(true); void load(() => active); return () => { active = false; }; }, [load]));
  const isOwner = !!challenge && teams.some((team) => team.id === challenge.team_id);
  const requestTeams = useMemo(() => challenge ? teams.filter((team) => team.sportId === challenge.sport_id && team.id !== challenge.team_id) : [], [challenge, teams]);

  const requestPlay = async () => {
    if (!challenge || !requestTeams.length || !selectedRequestTeamId) return;
    setBusy(true);
    const { error } = await supabase.rpc('request_challenge', { p_challenge_id: challenge.id, p_team_id: selectedRequestTeamId, p_message: null });
    setBusy(false);
    if (error) { Alert.alert('Could not request this challenge', friendlyError(error)); return; }
    setMyRequest('pending');
    Alert.alert('Request sent', 'The challenge owner can now review your request.');
  };

  const decide = async (requestId: string, accept: boolean) => {
    setBusy(true);
    const { data, error } = await supabase.rpc('decide_challenge_request', { p_request_id: requestId, p_accept: accept });
    setBusy(false);
    if (error) { Alert.alert('Could not update request', friendlyError(error)); return; }
    if (accept && typeof data === 'string') navigation.navigate('MatchChat', { matchId: data });
    else { setRequests((current) => current.filter((row) => row.id !== requestId)); Alert.alert(accept ? 'Challenge accepted' : 'Request declined', accept ? 'The match is scheduled.' : 'The request was declined.'); }
  };

  return <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
    <View style={[styles.header, screenColumn]}><TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={navigation.goBack}><Ionicons name="chevron-back" size={24} color={colors.accent} /></TouchableOpacity><Text style={styles.headerTitle}>Challenge details</Text><View style={{ width: 24 }} /></View>
    <ScrollView contentContainerStyle={[styles.content, screenColumn]} showsVerticalScrollIndicator={false}>
      {loading ? <FormSkeleton rows={3} /> : !challenge ? <Text style={styles.emptyText}>This challenge is unavailable.</Text> : <>
        <View style={styles.vsCard}><View style={styles.teamBox}><View style={styles.avatar}><Text style={styles.avatarText}>{challenge.team_name.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('')}</Text></View><Text style={styles.teamName}>{challenge.team_name}</Text></View><Text style={styles.vsText}>VS</Text><View style={styles.teamBox}><View style={[styles.avatar, styles.placeholderAvatar]}><Text style={styles.avatarText}>{challenge.status === 'open' ? '?' : '✓'}</Text></View><Text style={styles.teamName}>{challenge.status === 'open' ? 'Open challenge' : challenge.status}</Text></View></View>
        <View style={styles.infoCard}><Text style={styles.infoTitle}>{challenge.sport_name} · {challenge.format ?? `${challenge.players_per_side} a side`}</Text><Text style={styles.infoSub}>When: {new Date(challenge.starts_at).toLocaleString()}</Text><Text style={styles.infoSub}>Ground: {challenge.ground_name}</Text><Text style={styles.infoSub}>Level: {challenge.skill} · {challenge.players_per_side} per side</Text>{challenge.notes ? <Text style={styles.infoSub}>{challenge.notes}</Text> : null}</View>
        {isOwner ? <><Text style={styles.sectionTitle}>Team requests</Text>{requests.filter((r) => r.status === 'pending').length ? requests.filter((r) => r.status === 'pending').map((request) => { const t = Array.isArray(request.team) ? request.team[0] : request.team; return <View key={request.id} style={styles.requestCard}><Text style={styles.reqTeam}>{t?.name ?? 'Team'}</Text><Text style={styles.reqCap}>Requested {new Date(request.created_at).toLocaleDateString()}</Text><View style={styles.reqActionRow}><TouchableOpacity style={styles.declineBtn} disabled={busy} onPress={() => void decide(request.id, false)}><Text style={styles.declineText}>Decline</Text></TouchableOpacity><TouchableOpacity style={styles.acceptBtn} disabled={busy} onPress={() => void decide(request.id, true)}><Text style={styles.acceptText}>Accept & schedule</Text></TouchableOpacity></View></View>; }) : <Text style={styles.emptyText}>No pending requests yet.</Text>}</> : <><Text style={styles.sectionTitle}>Play this challenge</Text>{requestTeams.length ? <>{requestTeams.length > 1 ? <View style={styles.teamOptions}>{requestTeams.map((team) => <TouchableOpacity key={team.id} accessibilityRole="button" accessibilityState={{ selected: team.id === selectedRequestTeamId }} style={[styles.teamOption, team.id === selectedRequestTeamId && styles.selectedTeamOption]} onPress={() => setSelectedRequestTeamId(team.id)}><Text style={[styles.teamOptionText, team.id === selectedRequestTeamId && styles.selectedTeamOptionText]}>{team.name}</Text></TouchableOpacity>)}</View> : null}<TouchableOpacity style={[styles.acceptBtn, busy && styles.disabled]} disabled={busy || !!myRequest || challenge.status !== 'open' || !selectedRequestTeamId} onPress={() => void requestPlay()}><Text style={styles.acceptText}>{busy ? 'Sending…' : myRequest ? `Request ${myRequest}` : `Request with ${requestTeams.find((team) => team.id === selectedRequestTeamId)?.name ?? 'team'}`}</Text></TouchableOpacity></> : <Text style={styles.emptyText}>A captain or vice-captain team in this sport is required to request this challenge.</Text>}</>}
      </>}
    </ScrollView>
  </SafeAreaView>;
}



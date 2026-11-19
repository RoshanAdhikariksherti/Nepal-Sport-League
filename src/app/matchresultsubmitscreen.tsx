import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useState, useMemo } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useToast } from '@/components/ui';
import { formColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { FormSkeleton } from '@/components/shimmer';

type Match = { id: string; status: string; sport_id: number; starts_at: string; ground_name: string; team_a: string; team_b: string };
type Result = { submitted_by_team: string; a_primary: number; a_secondary: number | null; b_primary: number; b_secondary: number | null; winner: string; notes: string | null; status: string; attempts: number };
type Team = { id: string; name: string };

export default function MatchResultSubmitScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({ container: commonStyles.screenContainer, header: commonStyles.header, headerTitle: commonStyles.headerTitle, loader: commonStyles.loader, content: { padding: 16, flexGrow: 1 }, subText: { color: colors.textMuted, fontSize: 12, marginBottom: 16 }, scoreCard: { backgroundColor: colors.surface, borderRadius: 10, padding: 16, marginBottom: 16 }, teamRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 }, badge: { width: 32, height: 32, borderRadius: 16, backgroundColor: colors.surfaceAlt, justifyContent: 'center', alignItems: 'center' }, badgeText: { color: colors.accent, fontWeight: 'bold', fontSize: 12 }, teamName: { flex: 1, color: colors.text, fontWeight: 'bold', marginLeft: 10, fontSize: 14 }, scoreText: { color: colors.accent, fontWeight: 'bold', fontSize: 16 }, resultBanner: { color: colors.accent, fontWeight: 'bold', textAlign: 'center', marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.surfaceAlt, textTransform: 'capitalize' }, sectionTitle: { color: colors.text, fontSize: 16, fontWeight: 'bold', marginBottom: 8 }, inputRow: { flexDirection: 'row', gap: 8, marginBottom: 8 }, scoreInput: { flex: 1, backgroundColor: colors.surface, color: colors.text, padding: 12, borderRadius: 8 }, notes: { backgroundColor: colors.surface, color: colors.text, padding: 12, borderRadius: 8, marginVertical: 8 }, noResult: { flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 8 }, infoText: { color: colors.textSecondary, fontSize: 12 }, submitBtn: { flex: 1, backgroundColor: colors.accent, paddingVertical: 14, borderRadius: 8, alignItems: 'center', justifyContent: 'center' }, rateBtn: { marginTop: 12 }, submitBtnText: commonStyles.primaryButtonText, responseRow: { flexDirection: 'row', gap: 8 }, disputeBtn: { flex: 1, backgroundColor: colors.surfaceAlt, paddingVertical: 14, borderRadius: 8, alignItems: 'center' }, disputeText: { color: colors.dangerSoft, fontWeight: 'bold' }, empty: commonStyles.empty }), [colors]);

  const navigation = useAppNavigation();
  const toast = useToast();
  const { matchId } = useLocalSearchParams<{ matchId?: string }>();
  const [match, setMatch] = useState<Match | null>(null);
  const [teamA, setTeamA] = useState<Team | null>(null);
  const [teamB, setTeamB] = useState<Team | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [myTeamIds, setMyTeamIds] = useState<string[]>([]);
  const [scores, setScores] = useState(['', '', '', '']);
  const [notes, setNotes] = useState('');
  const [noResult, setNoResult] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async (active: () => boolean) => {
    if (!matchId || !isSupabaseConfigured) { setLoading(false); return; }
    const { data: matchData, error: matchError } = await supabase.from('matches').select('id, status, sport_id, starts_at, ground_name, team_a, team_b').eq('id', matchId).maybeSingle();
    if (matchError) throw matchError;
    if (!matchData) { if (active()) setMatch(null); return; }
    const [a, b, resultData, auth] = await Promise.all([
      supabase.from('teams').select('id, name').eq('id', matchData.team_a).maybeSingle(),
      supabase.from('teams').select('id, name').eq('id', matchData.team_b).maybeSingle(),
      supabase.from('match_results').select('submitted_by_team, a_primary, a_secondary, b_primary, b_secondary, winner, notes, status, attempts').eq('match_id', matchId).maybeSingle(),
      supabase.auth.getUser(),
    ]);
    if (a.error || b.error || resultData.error) throw a.error ?? b.error ?? resultData.error;
    let memberships: string[] = [];
    if (auth.data.user) {
      const { data, error } = await supabase.from('team_members').select('team_id').eq('user_id', auth.data.user.id).in('team_id', [matchData.team_a, matchData.team_b]).in('role', ['admin', 'captain', 'vice_captain']);
      if (error) throw error;
      memberships = (data ?? []).map((row) => row.team_id);
    }
    if (!active()) return;
    setMatch(matchData); setTeamA(a.data); setTeamB(b.data); setResult(resultData.data as Result | null); setMyTeamIds(memberships);
    if (resultData.data) { const r = resultData.data as Result; setScores([String(r.a_primary), r.a_secondary == null ? '' : String(r.a_secondary), String(r.b_primary), r.b_secondary == null ? '' : String(r.b_secondary)]); setNotes(r.notes ?? ''); }
  }, [matchId]);

  useFocusEffect(useCallback(() => { let active = true; setLoading(true); void load(() => active).catch((error: unknown) => { if (active) Alert.alert('Could not load result', friendlyError(error)); }).finally(() => { if (active) setLoading(false); }); return () => { active = false; }; }, [load]));
  const canSubmit = Boolean(match && myTeamIds.length && ['scheduled', 'awaiting_result'].includes(match.status) && new Date(match.starts_at) <= new Date() && (!result || result.status === 'disputed'));
  const canRespond = Boolean(match && result?.status === 'pending' && myTeamIds.some((id) => id !== result.submitted_by_team));

  const submit = async () => {
    if (!matchId || saving) return;
    const [a, a2, b, b2] = scores.map((value) => value.trim() === '' ? null : Number(value));
    if (a == null || b == null || !Number.isInteger(a) || !Number.isInteger(b) || [a2, b2].some((v) => v != null && !Number.isInteger(v))) { Alert.alert('Invalid score', 'Enter whole number scores for both teams. Secondary scores are optional.'); return; }
    setSaving(true);
    const { error } = await supabase.rpc('submit_result', { p_match_id: matchId, p_a_primary: a, p_a_secondary: a2, p_b_primary: b, p_b_secondary: b2, p_no_result: noResult, p_notes: notes.trim() || null });
    setSaving(false);
    if (error) {
      const errMsg = friendlyError(error);
      toast.error(errMsg, 'Could not submit result');
      Alert.alert('Could not submit result', errMsg);
      return;
    }
    toast.success('Match score submitted successfully!', 'Score Submitted');
    void load(() => true);
  };

  const respond = async (accept: boolean) => {
    if (!matchId || saving) return;
    setSaving(true);
    const { error } = await supabase.rpc('respond_result', { p_match_id: matchId, p_accept: accept });
    setSaving(false);
    if (error) {
      const errMsg = friendlyError(error);
      toast.error(errMsg, 'Could not update result');
      Alert.alert('Could not update result', errMsg);
      return;
    }
    toast.success(accept ? 'Match result confirmed!' : 'Match result disputed.', 'Result Updated');
    void load(() => true);
  };

  return <SafeAreaView style={styles.container}><View style={[styles.header, formColumn]}><TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={navigation.goBack}><Ionicons name="chevron-back" size={24} color={colors.accent} /></TouchableOpacity><Text style={styles.headerTitle}>Match result</Text><View style={{ width: 24 }} /></View>
    {loading ? <FormSkeleton rows={4} /> : !match ? <Text style={styles.empty}>Open a scheduled or played match to manage its result.</Text> : <ScrollView contentContainerStyle={[styles.content, formColumn]}>
      <Text style={styles.subText}>{new Date(match.starts_at).toLocaleString()} · {match.ground_name}</Text>
      <View style={styles.scoreCard}><View style={styles.teamRow}><View style={styles.badge}><Text style={styles.badgeText}>A</Text></View><Text style={styles.teamName}>{teamA?.name ?? 'Team A'}</Text><Text style={styles.scoreText}>{result ? `${result.a_primary}${result.a_secondary == null ? '' : ` / ${result.a_secondary}`}` : '—'}</Text></View><View style={styles.teamRow}><View style={styles.badge}><Text style={styles.badgeText}>B</Text></View><Text style={styles.teamName}>{teamB?.name ?? 'Team B'}</Text><Text style={styles.scoreText}>{result ? `${result.b_primary}${result.b_secondary == null ? '' : ` / ${result.b_secondary}`}` : '—'}</Text></View><Text style={styles.resultBanner}>{result ? `${result.status.replace('_', ' ')} · ${result.winner.replace('_', ' ')}` : 'No result submitted'}</Text></View>
      {canSubmit ? <><Text style={styles.sectionTitle}>{result ? 'Resubmit result' : 'Submit result'}</Text><View style={styles.inputRow}><TextInput style={styles.scoreInput} value={scores[0]} onChangeText={(v) => setScores((s) => [v.replace(/\D/g, '').slice(0, 4), s[1], s[2], s[3]])} keyboardType="number-pad" placeholder={`${teamA?.name ?? 'Team A'} score`} placeholderTextColor={colors.textMuted} /><TextInput style={styles.scoreInput} value={scores[1]} onChangeText={(v) => setScores((s) => [s[0], v.replace(/\D/g, '').slice(0, 2), s[2], s[3]])} keyboardType="number-pad" placeholder="Secondary" placeholderTextColor={colors.textMuted} /></View><View style={styles.inputRow}><TextInput style={styles.scoreInput} value={scores[2]} onChangeText={(v) => setScores((s) => [s[0], s[1], v.replace(/\D/g, '').slice(0, 4), s[3]])} keyboardType="number-pad" placeholder={`${teamB?.name ?? 'Team B'} score`} placeholderTextColor={colors.textMuted} /><TextInput style={styles.scoreInput} value={scores[3]} onChangeText={(v) => setScores((s) => [s[0], s[1], s[2], v.replace(/\D/g, '').slice(0, 2)])} keyboardType="number-pad" placeholder="Secondary" placeholderTextColor={colors.textMuted} /></View><TextInput style={styles.notes} value={notes} onChangeText={setNotes} placeholder="Optional note" placeholderTextColor={colors.textMuted} maxLength={200} /><TouchableOpacity accessibilityRole="checkbox" accessibilityState={{ checked: noResult }} accessibilityLabel="No result, match abandoned or not played" style={styles.noResult} onPress={() => setNoResult((value) => !value)}><Ionicons name={noResult ? 'checkbox' : 'square-outline'} size={18} color={colors.accent} /><Text style={styles.infoText}>No result (abandoned or no result)</Text></TouchableOpacity><TouchableOpacity accessibilityRole="button" accessibilityLabel="Submit score" style={styles.submitBtn} disabled={saving} onPress={() => void submit()}>{saving ? <ActivityIndicator color={colors.background} /> : <Text style={styles.submitBtnText}>Submit score</Text>}</TouchableOpacity></> : null}
      {canRespond ? <View style={styles.responseRow}><TouchableOpacity accessibilityRole="button" accessibilityLabel="Dispute match result" style={styles.disputeBtn} disabled={saving} onPress={() => void respond(false)}><Text style={styles.disputeText}>Dispute</Text></TouchableOpacity><TouchableOpacity accessibilityRole="button" accessibilityLabel="Confirm match result" style={styles.submitBtn} disabled={saving} onPress={() => void respond(true)}><Text style={styles.submitBtnText}>Confirm result</Text></TouchableOpacity></View> : null}
      {!canSubmit && !canRespond && result?.status === 'confirmed' ? <Text style={styles.infoText}>This result is confirmed.</Text> : null}
      {match.status === 'completed' && result?.status === 'confirmed' ? <TouchableOpacity accessibilityRole="button" accessibilityLabel="Rate opposing team" style={[styles.submitBtn, styles.rateBtn]} onPress={() => navigation.navigate('MatchRating', { matchId: match.id })}><Text style={styles.submitBtnText}>Rate the opposing team</Text></TouchableOpacity> : null}
    </ScrollView>}
  </SafeAreaView>;
}


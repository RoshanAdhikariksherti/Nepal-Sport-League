import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useState, useMemo } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useToast } from '@/components/ui';
import { screenColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { ListSkeleton } from '@/components/shimmer';

type JoinRequest = { request_id: string; user_id: string; display_name: string; position: string | null; skill: string | null; matches_played: number; reliability_pct: number | null; message: string | null; created_at: string };
type SpotRequest = { request_id: string; spot_post_id: string; match_id: string; starts_at: string; user_id: string; display_name: string; position: string | null; matches_played: number; reliability_pct: number | null; message: string | null; created_at: string };

export default function JoinRequestsScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({ container: commonStyles.screenContainer, header: commonStyles.header, headerTitle: commonStyles.headerTitle, content: { padding: 16, flexGrow: 1 }, sectionHeader: { color: colors.accent, fontSize: 13, fontWeight: 'bold', marginBottom: 10, marginTop: 6 }, reqCard: { backgroundColor: colors.surface, borderRadius: 10, padding: 14, marginBottom: 16 }, userHeader: { flexDirection: 'row', alignItems: 'center' }, avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surfaceAlt, justifyContent: 'center', alignItems: 'center' }, avatarText: commonStyles.avatarText, userCopy: { flex: 1, marginLeft: 10 }, userName: { color: colors.text, fontWeight: 'bold', fontSize: 14 }, userMeta: { color: colors.textMuted, fontSize: 11 }, userMsg: { color: colors.textSecondary, fontSize: 12, fontStyle: 'italic', marginVertical: 8 }, btnRow: { flexDirection: 'row', gap: 10, marginTop: 4 }, declineBtn: { flex: 1, backgroundColor: colors.surfaceAlt, paddingVertical: 8, borderRadius: 6, alignItems: 'center' }, declineText: { color: colors.danger, fontWeight: 'bold', fontSize: 12 }, acceptBtn: { flex: 1, backgroundColor: colors.accent, paddingVertical: 8, borderRadius: 6, alignItems: 'center' }, acceptText: { color: colors.background, fontWeight: 'bold', fontSize: 12 }, empty: { color: colors.textMuted, textAlign: 'center', paddingVertical: 20 } }), [colors]);

  const navigation = useAppNavigation();
  const toast = useToast();
  const { teamId: routeTeamId } = useLocalSearchParams<{ teamId?: string }>();
  const [teamId, setTeamId] = useState(routeTeamId ?? '');
  const [joinRequests, setJoinRequests] = useState<JoinRequest[]>([]);
  const [spotRequests, setSpotRequests] = useState<SpotRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');

  useFocusEffect(useCallback(() => {
    let active = true;
    void (async () => {
      setLoading(true);
      if (!isSupabaseConfigured) { setJoinRequests([]); setSpotRequests([]); setLoading(false); return; }
      const id = routeTeamId ?? '';
      if (!id) { if (active) { setJoinRequests([]); setSpotRequests([]); setLoading(false); } return; }
      const [joins, spots] = await Promise.all([supabase.rpc('list_join_requests', { p_team_id: id }), supabase.rpc('list_spot_requests', { p_team_id: id })]);
      if (!active) return;
      if (joins.error) throw joins.error;
      if (spots.error) throw spots.error;
      setTeamId(id); setJoinRequests((joins.data ?? []) as JoinRequest[]); setSpotRequests((spots.data ?? []) as SpotRequest[]);
    })().catch((error: unknown) => { if (active) Alert.alert('Could not load requests', friendlyError(error)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [routeTeamId]));

  const decide = async (id: string, kind: 'join' | 'spot', accept: boolean) => {
    setBusyId(id);
    const { error } = kind === 'join' ? await supabase.rpc('decide_join_request', { p_request_id: id, p_accept: accept }) : await supabase.rpc('decide_spot_request', { p_request_id: id, p_accept: accept });
    setBusyId('');
    if (error) {
      const errMsg = friendlyError(error);
      toast.error(errMsg, 'Could not update request');
      Alert.alert('Could not update request', errMsg);
      return;
    }
    if (kind === 'join') setJoinRequests((current) => current.filter((item) => item.request_id !== id));
    else setSpotRequests((current) => current.filter((item) => item.request_id !== id));
    const title = accept ? 'Request accepted' : 'Request declined';
    const msg = accept ? (kind === 'join' ? 'Player added to team!' : 'Player added to match!') : 'The request was declined.';
    toast.success(msg, title);
    Alert.alert(title, msg);
  };

  const renderRequest = (item: JoinRequest | SpotRequest, kind: 'join' | 'spot') => <View key={item.request_id} style={styles.reqCard}><View style={styles.userHeader}><View style={styles.avatar}><Text style={styles.avatarText}>{item.display_name.split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('')}</Text></View><View style={styles.userCopy}><Text style={styles.userName}>{item.display_name}</Text><Text style={styles.userMeta}>{[item.position, 'skill' in item ? item.skill : null, `${Math.round(Number(item.reliability_pct ?? 0))}% reliable`, `${item.matches_played} matches`].filter(Boolean).join(' · ')}</Text></View></View>{item.message ? <Text style={styles.userMsg}>“{item.message}”</Text> : null}<View style={styles.btnRow}><TouchableOpacity style={styles.declineBtn} disabled={busyId === item.request_id} onPress={() => void decide(item.request_id, kind, false)}><Text style={styles.declineText}>Decline</Text></TouchableOpacity><TouchableOpacity style={styles.acceptBtn} disabled={busyId === item.request_id} onPress={() => void decide(item.request_id, kind, true)}><Text style={styles.acceptText}>{busyId === item.request_id ? 'Saving…' : kind === 'join' ? 'Add to team' : 'Add to match'}</Text></TouchableOpacity></View></View>;

  return <SafeAreaView style={styles.container}><View style={[styles.header, screenColumn]}><TouchableOpacity onPress={navigation.goBack}><Ionicons name="chevron-back" size={24} color={colors.accent} /></TouchableOpacity><Text style={styles.headerTitle}>Requests</Text><View style={{ width: 24 }} /></View><ScrollView contentContainerStyle={[styles.content, screenColumn]}>
    {loading ? <ListSkeleton rows={4} /> : !teamId ? <Text style={styles.empty}>Open requests from one of your teams.</Text> : <>
      <Text style={styles.sectionHeader}>Team join requests ({joinRequests.length})</Text>{joinRequests.length ? joinRequests.map((item) => renderRequest(item, 'join')) : <Text style={styles.empty}>No pending team requests.</Text>}
      <Text style={styles.sectionHeader}>Open spot requests ({spotRequests.length})</Text>{spotRequests.length ? spotRequests.map((item) => renderRequest(item, 'spot')) : <Text style={styles.empty}>No pending match spot requests.</Text>}
    </>}
  </ScrollView></SafeAreaView>;
}


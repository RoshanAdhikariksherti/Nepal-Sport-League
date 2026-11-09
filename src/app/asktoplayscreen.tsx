import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useState, useMemo } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Alert, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useToast } from '@/components/ui';
import { formColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { loadSports, sportName } from '@/lib/sports';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { FormSkeleton } from '@/components/shimmer';

type Spot = { spot_post_id: string; team_name: string; sport_id: number; sport_name?: string; spots: number; positions: string[]; min_skill: string; starts_at: string; ground_name: string; note: string | null };

export default function AskToPlayScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({ container: commonStyles.screenContainer, header: commonStyles.header, headerTitle: commonStyles.headerTitle, loader: commonStyles.loader, empty: commonStyles.empty, content: { padding: 16 }, matchSummary: { backgroundColor: colors.surface, borderRadius: 10, padding: 14, marginBottom: 16 }, matchTitle: { color: colors.text, fontWeight: 'bold', fontSize: 16 }, matchSub: { color: colors.textSecondary, fontSize: 12, marginTop: 4 }, matchNeeds: { color: colors.accent, fontSize: 12, marginTop: 6, fontWeight: '600' }, label: { color: colors.textSecondary, fontSize: 13, marginTop: 12, marginBottom: 8 }, chipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }, chip: { backgroundColor: colors.surface, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16 }, activeChip: { backgroundColor: colors.accent }, chipText: { color: colors.textSecondary, fontSize: 12 }, activeChipText: commonStyles.primaryButtonText, textArea: { backgroundColor: colors.surface, color: colors.text, padding: 12, borderRadius: 8, textAlignVertical: 'top', minHeight: 80 }, noteBox: { backgroundColor: colors.surfaceAlt, padding: 12, borderRadius: 8, marginVertical: 16 }, noteText: { color: colors.textMuted, fontSize: 11, lineHeight: 16 }, submitBtn: { backgroundColor: colors.accent, paddingVertical: 14, borderRadius: 8, alignItems: 'center' }, submitBtnText: { color: colors.background, fontWeight: 'bold', fontSize: 15 }, disabled: { opacity: 0.6 } }), [colors]);

  const navigation = useAppNavigation();
  const toast = useToast();
  const { spotId } = useLocalSearchParams<{ spotId?: string }>();
  const [spot, setSpot] = useState<Spot | null>(null);
  const [position, setPosition] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    if (!isSupabaseConfigured || !spotId) { setSpot(null); setLoading(false); return () => { active = false; }; }
    void (async () => {
      const [{ data, error }, catalog] = await Promise.all([
        supabase.rpc('search_spots', { p_limit: 50, p_offset: 0 }),
        loadSports(),
      ]);
      if (error) throw error;
      const row = ((data ?? []) as Spot[]).find((item) => item.spot_post_id === spotId) ?? null;
      if (active) { setSpot(row ? { ...row, sport_name: sportName(catalog, row.sport_id) } : null); setPosition(row?.positions[0] ?? ''); }
    })().catch((error: unknown) => { if (active) Alert.alert('Could not load spot', friendlyError(error)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [spotId]));

  const submit = async () => {
    if (!spotId || !spot) return;
    setSending(true);
    const { error } = await supabase.rpc('request_spot', { p_post_id: spotId, p_position: position || null, p_message: message.trim() || null });
    setSending(false);
    if (error) {
      const errMsg = friendlyError(error);
      toast.error(errMsg, 'Could not send request');
      Alert.alert('Could not send request', errMsg);
      return;
    }
    toast.success('Your request to play has been sent!', 'Request Sent');
    Alert.alert('Request sent', 'The team can review your request in its match requests.');
    navigation.goBack();
  };

  return <SafeAreaView style={styles.container}><View style={[styles.header, formColumn]}><TouchableOpacity onPress={navigation.goBack}><Ionicons name="chevron-back" size={24} color={colors.accent} /></TouchableOpacity><Text style={styles.headerTitle}>Ask to play</Text><View style={{ width: 24 }} /></View>
    {loading ? <FormSkeleton rows={4} /> : !spot ? <Text style={styles.empty}>This open spot is unavailable.</Text> : <ScrollView contentContainerStyle={[styles.content, formColumn]} keyboardShouldPersistTaps="handled"><View style={styles.matchSummary}><Text style={styles.matchTitle}>{spot.team_name}</Text><Text style={styles.matchSub}>{spot.sport_name} · {new Date(spot.starts_at).toLocaleString()} · {spot.ground_name}</Text><Text style={styles.matchNeeds}>{spot.spots} open · {spot.positions.join(', ') || 'Any position'} · {spot.min_skill === 'any' ? 'All skill levels' : spot.min_skill}</Text></View>
      <Text style={styles.label}>Position you can play</Text><View style={styles.chipGrid}>{['Any', ...spot.positions].filter((value, index, all) => all.indexOf(value) === index).map((item) => <TouchableOpacity key={item} accessibilityRole="button" accessibilityState={{ selected: position === item }} style={[styles.chip, position === item && styles.activeChip]} onPress={() => setPosition(item === 'Any' ? '' : item)}><Text style={[styles.chipText, position === item && styles.activeChipText]}>{item}</Text></TouchableOpacity>)}</View>
      <Text style={styles.label}>Message to the captain</Text><TextInput style={styles.textArea} multiline maxLength={200} value={message} onChangeText={setMessage} placeholder="Introduce yourself (optional)" placeholderTextColor={colors.textPlaceholder} />
      <View style={styles.noteBox}><Text style={styles.noteText}>If accepted, you are added to this match only and can join its chat. You do not become a team member.</Text></View>
      <TouchableOpacity style={[styles.submitBtn, sending && styles.disabled]} disabled={sending} onPress={() => void submit()}><Text style={styles.submitBtnText}>{sending ? 'Sending…' : 'Send request'}</Text></TouchableOpacity>
    </ScrollView>}
  </SafeAreaView>;
}


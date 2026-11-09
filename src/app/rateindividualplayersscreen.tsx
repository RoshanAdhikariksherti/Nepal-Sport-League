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
import { ratingSchema } from '@/lib/schemas';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { FormSkeleton } from '@/components/shimmer';

type Player = { user_id: string; name: string; position: string | null };
type Ratings = { skill: number; teamwork: number; punctuality: number; sportsmanship: number; comment: string };
type RatingTask = { match_id: string; opponent_team_id: string; opponent_name: string };
const blankRating = (): Ratings => ({ skill: 4, teamwork: 4, punctuality: 4, sportsmanship: 4, comment: '' });

export default function RateIndividualPlayersScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({ container: commonStyles.screenContainer, header: commonStyles.header, headerCopy: { alignItems: 'center' }, headerTitle: commonStyles.headerTitle, headerSub: { color: colors.textMuted, fontSize: 11 }, loader: commonStyles.loader, content: { padding: 16, paddingBottom: 30 }, playerCard: { backgroundColor: colors.surface, borderRadius: 10, padding: 12, marginBottom: 10 }, playerHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 }, avatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.surfaceAlt, justifyContent: 'center', alignItems: 'center' }, avatarText: { color: colors.accent, fontWeight: 'bold', fontSize: 12 }, playerCopy: { marginLeft: 10 }, playerName: { color: colors.text, fontWeight: 'bold', fontSize: 14 }, playerRole: { color: colors.textMuted, fontSize: 11 }, ratingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: 4 }, categoryLabel: { color: colors.textSecondary, fontSize: 11 }, stars: { flexDirection: 'row', gap: 2 }, comment: { backgroundColor: colors.surfaceAlt, color: colors.text, padding: 9, borderRadius: 7, marginTop: 8 }, submitBtn: { backgroundColor: colors.accent, paddingVertical: 14, borderRadius: 8, alignItems: 'center', marginTop: 12 }, submitText: commonStyles.primaryButtonText, disabled: { opacity: 0.6 }, empty: commonStyles.empty }), [colors]);

  const navigation = useAppNavigation();
  const toast = useToast();
  const { matchId } = useLocalSearchParams<{ matchId?: string }>();
  const [opponent, setOpponent] = useState('');
  const [players, setPlayers] = useState<Player[]>([]);
  const [ratings, setRatings] = useState<Record<string, Ratings>>({});
  const [rated, setRated] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useFocusEffect(useCallback(() => {
    let active = true;
    setLoading(true);
    if (!isSupabaseConfigured || !matchId) { setPlayers([]); setLoading(false); return () => { active = false; }; }
    void (async () => {
      const [{ data: taskRows, error: taskError }, { data: auth, error: authError }] = await Promise.all([
        supabase.rpc('list_rating_tasks'), supabase.auth.getUser(),
      ]);
      if (taskError || authError || !auth.user) throw taskError ?? authError ?? new Error('Sign in to rate players.');
      const match = ((taskRows ?? []) as RatingTask[]).find((item) => item.match_id === matchId);
      if (!match) throw new Error('Ratings for this match are closed. They are only available for 7 days after the result is confirmed.');
      const [squad, previous] = await Promise.all([
        supabase.from('match_players').select('user_id, position, profiles!inner(display_name)').eq('match_id', matchId).eq('team_id', match.opponent_team_id),
        supabase.from('player_ratings').select('ratee_id').eq('match_id', matchId).eq('rater_id', auth.user.id),
      ]);
      if (squad.error || previous.error) throw squad.error ?? previous.error;
      const list = (squad.data ?? []) as unknown as { user_id: string; position: string | null; profiles: { display_name: string } | { display_name: string }[] }[];
      if (!active) return;
      setOpponent(match.opponent_name);
      setPlayers(list.map((row) => { const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles; return { user_id: row.user_id, position: row.position, name: profile?.display_name ?? 'Player' }; }));
      setRated((previous.data ?? []).map((row) => row.ratee_id));
      setRatings(Object.fromEntries(list.map((row) => [row.user_id, blankRating()])));
    })().catch((error: unknown) => { if (active) Alert.alert('Could not load players', friendlyError(error)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [matchId]));

  const setScore = (userId: string, key: keyof Omit<Ratings, 'comment'>, value: number) => setRatings((current) => ({ ...current, [userId]: { ...(current[userId] ?? blankRating()), [key]: value } }));
  const submit = async () => {
    if (!matchId || saving) return;
    const pending = players.filter((player) => !rated.includes(player.user_id));
    if (!pending.length) { navigation.navigate('Home'); return; }

    // 1. Validate ALL ratings upfront before sending any requests
    for (const player of pending) {
      const score = ratings[player.user_id] ?? blankRating();
      const validation = ratingSchema.safeParse(score);
      if (!validation.success) {
        Alert.alert('Validation Error', `${player.name}: ${validation.error.issues[0]?.message ?? 'Invalid rating'}`);
        return;
      }
    }

    setSaving(true);
    const successfullyRated: string[] = [];
    const failedPlayers: { name: string; error: unknown }[] = [];

    // 2. Submit sequentially with individual error isolation
    for (const player of pending) {
      const score = ratings[player.user_id] ?? blankRating();
      try {
        const { error } = await supabase.rpc('rate_player', {
          p_match_id: matchId,
          p_ratee: player.user_id,
          p_skill: score.skill,
          p_teamwork: score.teamwork,
          p_punctuality: score.punctuality,
          p_sportsmanship: score.sportsmanship,
          p_comment: score.comment.trim() || null,
        });
        if (error) throw error;
        successfullyRated.push(player.user_id);
      } catch (err) {
        failedPlayers.push({ name: player.name, error: err });
      }
    }

    if (successfullyRated.length > 0) {
      setRated((current) => [...current, ...successfullyRated]);
    }

    if (failedPlayers.length === 0) {
      toast.success('All player ratings have been submitted successfully!', 'Thank you!');
      Alert.alert('Thank you!', 'All player ratings have been submitted successfully.', [
        { text: 'OK', onPress: () => navigation.navigate('Home') },
      ]);
      navigation.navigate('Home');
    } else {
      const names = failedPlayers.map((f) => f.name).join(', ');
      const msg = `Successfully saved ${successfullyRated.length} rating(s). Could not save ratings for: ${names}.`;
      toast.warn(msg, 'Partial Submission');
      Alert.alert(
        'Partial Submission',
        `Successfully saved ${successfullyRated.length} rating(s). Could not save ratings for: ${names}. You can tap "Submit ratings" again to retry.`
      );
    }
    setSaving(false);
  };

  const category = (player: Player, key: keyof Omit<Ratings, 'comment'>, label: string) => <View key={key} style={styles.ratingRow}><Text style={styles.categoryLabel}>{label}</Text><View style={styles.stars}>{[1, 2, 3, 4, 5].map((value) => <TouchableOpacity key={value} accessibilityRole="button" accessibilityLabel={`${player.name} ${label} ${value} stars`} onPress={() => setScore(player.user_id, key, value)}><Ionicons name={value <= (ratings[player.user_id]?.[key] ?? 4) ? 'star' : 'star-outline'} size={17} color={colors.accent} /></TouchableOpacity>)}</View></View>;

  return <SafeAreaView style={styles.container}><View style={[styles.header, formColumn]}><TouchableOpacity onPress={navigation.goBack}><Ionicons name="chevron-back" size={24} color={colors.accent} /></TouchableOpacity><View style={styles.headerCopy}><Text style={styles.headerTitle}>Rate players</Text><Text style={styles.headerSub}>{opponent || 'Completed match'}</Text></View><View style={{ width: 24 }} /></View>
    {loading ? <FormSkeleton rows={5} /> : <ScrollView contentContainerStyle={[styles.content, formColumn]} keyboardShouldPersistTaps="handled">{players.length ? players.map((player) => <View key={player.user_id} style={styles.playerCard}><View style={styles.playerHeader}><View style={styles.avatar}><Text style={styles.avatarText}>{player.name.split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('')}</Text></View><View style={styles.playerCopy}><Text style={styles.playerName}>{player.name}</Text><Text style={styles.playerRole}>{player.position ?? 'Player'}{rated.includes(player.user_id) ? ' · Rated' : ''}</Text></View></View>{!rated.includes(player.user_id) ? <>{category(player, 'skill', 'Skill')}{category(player, 'teamwork', 'Teamwork')}{category(player, 'punctuality', 'Punctuality')}{category(player, 'sportsmanship', 'Sportsmanship')}<TextInput style={styles.comment} value={ratings[player.user_id]?.comment ?? ''} onChangeText={(value) => setRatings((current) => ({ ...current, [player.user_id]: { ...(current[player.user_id] ?? blankRating()), comment: value } }))} placeholder="Optional comment" placeholderTextColor={colors.textMuted} maxLength={280} /></> : null}</View>) : <Text style={styles.empty}>No opposing players are available for rating.</Text>}
      {players.length ? <TouchableOpacity style={[styles.submitBtn, saving && styles.disabled]} disabled={saving} onPress={() => void submit()}><Text style={styles.submitText}>{saving ? 'Saving ratings…' : rated.length === players.length ? 'Done' : 'Submit ratings'}</Text></TouchableOpacity> : null}
    </ScrollView>}
  </SafeAreaView>;
}


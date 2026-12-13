import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useState, useMemo } from 'react';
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
import { Button, Pill, useToast } from '@/components/ui';
import { formColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { FormSkeleton } from '@/components/shimmer';
import { useLiveUserLocation } from '@/lib/ground-location';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';

type MatchRow = {
  match_id: string;
  opponent_team_id: string;
  opponent_name: string;
  ground_name: string;
  starts_at: string;
  status: string;
};
type RatingTask = {
  match_id: string;
  completed_at: string;
  opponent_team_id: string;
  opponent_name: string;
  players_unrated: number;
  team_rated: boolean;
};
type Arrival = 'on_time' | 'late' | 'no_show';
type Level = 'weaker' | 'about_right' | 'stronger';

export default function MatchRatingScreen() {
  const colors = useThemeColors();
  const styles = useMemo(() => StyleSheet.create({
    container: commonStyles.screenContainer,
    header: commonStyles.header,
    headerTitle: commonStyles.headerTitle,
    content: { padding: 16, paddingBottom: 32 },
    empty: commonStyles.empty,
    pickerCard: {
      backgroundColor: colors.surface,
      borderRadius: 10,
      padding: 14,
      marginBottom: 10,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 6,
    },
    pickerTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
    pickerName: { color: colors.text, fontSize: 15, fontWeight: 'bold', flex: 1 },
    summary: { alignItems: 'center', marginBottom: 16, backgroundColor: colors.surface, borderRadius: 12, padding: 14, borderWidth: 1, borderColor: colors.border },
    teamName: commonStyles.headerTitle,
    subText: { color: colors.textMuted, fontSize: 12, marginTop: 4 },
    ratingCard: { backgroundColor: colors.surface, borderRadius: 10, padding: 14, marginBottom: 16 },
    ratingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: 7 },
    label: { color: colors.textSecondary, fontSize: 13, marginBottom: 8 },
    stars: { flexDirection: 'row', gap: 3 },
    chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
    chip: { backgroundColor: colors.surface, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 8 },
    activeChip: { backgroundColor: colors.accent },
    chipText: { color: colors.textSecondary, fontSize: 12 },
    activeChipText: commonStyles.primaryButtonText,
    textArea: { backgroundColor: colors.surface, color: colors.text, padding: 12, borderRadius: 8, minHeight: 75, textAlignVertical: 'top' },
    submitBtn: { backgroundColor: colors.accent, paddingVertical: 14, borderRadius: 8, alignItems: 'center', marginTop: 20 },
    submitText: commonStyles.primaryButtonText,
    disabled: { opacity: 0.5 },
    skip: { alignItems: 'center', padding: 12 },
    skipText: { color: colors.textMuted, fontSize: 13 },
  }), [colors]);

  const navigation = useAppNavigation();
  const toast = useToast();
  const { location: userLocation } = useLiveUserLocation(true);
  const { matchId } = useLocalSearchParams<{ matchId?: string }>();

  const [selectedMatchId, setSelectedMatchId] = useState(matchId ?? '');
  const [match, setMatch] = useState<MatchRow | null>(null);
  const [tasks, setTasks] = useState<RatingTask[]>([]);
  const [ratings, setRatings] = useState([4, 4, 4]);
  const [arrival, setArrival] = useState<Arrival>('on_time');
  const [level, setLevel] = useState<Level>('about_right');
  const [comment, setComment] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);

  const activeMatchId = matchId || selectedMatchId;

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    if (!isSupabaseConfigured) {
      setMatch(null);
      setLoading(false);
      setRefreshing(false);
      return;
    }
    try {
      const [{ data: playedData, error: playedErr }, { data: taskData }] = await Promise.all([
        supabase.rpc('list_my_matches', { p_tab: 'played', p_limit: 50, p_offset: 0 }),
        supabase.rpc('list_rating_tasks'),
      ]);
      if (playedErr) throw playedErr;
      const playedList = (playedData ?? []) as MatchRow[];
      const taskList = (taskData ?? []) as RatingTask[];
      setTasks(taskList);

      if (activeMatchId) {
        const found = playedList.find((row) => row.match_id === activeMatchId) ?? null;
        if (found) {
          setMatch(found);
        } else {
          const fromTask = taskList.find((t) => t.match_id === activeMatchId);
          setMatch(
            fromTask
              ? {
                  match_id: fromTask.match_id,
                  opponent_team_id: fromTask.opponent_team_id,
                  opponent_name: fromTask.opponent_name,
                  ground_name: 'Match Ground',
                  starts_at: fromTask.completed_at,
                  status: 'completed',
                }
              : null,
          );
        }
      } else {
        setMatch(null);
      }
    } catch (error: unknown) {
      toast.error(friendlyError(error), 'Could not load match');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [activeMatchId, toast]);

  useFocusEffect(useCallback(() => {
    void loadData(false);
  }, [loadData]));

  const submit = async () => {
    if (!match || saving) return;
    setSaving(true);
    const { error } = await supabase.rpc('rate_team', {
      p_match_id: match.match_id,
      p_team_id: match.opponent_team_id,
      p_sportsmanship: ratings[0],
      p_punctuality: ratings[1],
      p_skill: ratings[2],
      p_arrival: arrival,
      p_level_match: level,
      p_comment: comment.trim() || null,
    });
    setSaving(false);
    if (error) {
      const errMsg = friendlyError(error);
      toast.error(errMsg, 'Could not submit rating');
      Alert.alert('Could not submit rating', errMsg);
      return;
    }
    toast.success('Team rating submitted successfully!', 'Rating Submitted');
    navigation.navigate('RateIndividualPlayers', { matchId: match.match_id });
  };

  const category = (label: string, index: number) => (
    <View key={label} style={styles.ratingRow}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.stars}>
        {[1, 2, 3, 4, 5].map((value) => (
          <TouchableOpacity
            key={value}
            accessibilityRole="button"
            accessibilityLabel={`${label} ${value} stars`}
            onPress={() => setRatings((current) => current.map((item, i) => (i === index ? value : item)))}
          >
            <Ionicons name={value <= ratings[index] ? 'star' : 'star-outline'} size={22} color={colors.accent} />
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={[styles.header, formColumn]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={navigation.goBack}>
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Rate the match</Text>
        <View style={{ width: 24 }} />
      </View>
      {loading ? (
        <FormSkeleton rows={4} />
      ) : !match ? (
        <ScrollView
          contentContainerStyle={[styles.content, formColumn]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadData(true)} tintColor={colors.accent} />}
        >
          {tasks.length > 0 ? (
            <>
              <Text style={styles.label}>Select a completed match from the last 7 days to rate:</Text>
              {tasks.map((task) => (
                <TouchableOpacity
                  key={task.match_id}
                  style={styles.pickerCard}
                  onPress={() => setSelectedMatchId(task.match_id)}
                >
                  <View style={styles.pickerTop}>
                    <Text style={styles.pickerName} numberOfLines={1}>vs {task.opponent_name}</Text>
                    <Pill label={task.team_rated ? 'Team Rated' : 'Pending'} variant={task.team_rated ? 'success' : 'warn'} />
                  </View>
                  <Text style={styles.subText}>
                    Completed {new Date(task.completed_at).toLocaleDateString()} · {task.players_unrated} player(s) unrated
                  </Text>
                </TouchableOpacity>
              ))}
            </>
          ) : (
            <View style={{ alignItems: 'center', paddingVertical: 32, gap: 12 }}>
              <Text style={styles.empty}>Rating is available for completed matches within 7 days.</Text>
              <Button label="View My Matches" variant="outline" size="sm" onPress={() => navigation.navigate('MyMatchesList')} />
            </View>
          )}
        </ScrollView>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.content, formColumn]}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadData(true)} tintColor={colors.accent} />}
        >
          <View style={styles.summary}>
            <TouchableOpacity onPress={() => navigation.navigate('TeamProfileDetail', { id: match.opponent_team_id })}>
              <Text style={styles.teamName}>{match.opponent_name} →</Text>
            </TouchableOpacity>
            <Text style={styles.subText}>{new Date(match.starts_at).toLocaleDateString()} · {match.ground_name}</Text>
            <View style={{ width: '100%' }}>
              <GroundLocationActions groundName={match.ground_name} userLocation={userLocation} compact hideTitle />
            </View>
          </View>
          {!matchId && tasks.length > 1 ? (
            <Button
              label="Choose another match"
              variant="outline"
              size="sm"
              onPress={() => { setSelectedMatchId(''); setMatch(null); }}
              style={{ marginBottom: 12 }}
            />
          ) : null}
          <View style={styles.ratingCard}>
            {category('Sportsmanship', 0)}
            {category('Punctuality', 1)}
            {category('Skill level', 2)}
          </View>
          <Text style={styles.label}>Did they arrive on time?</Text>
          <View style={styles.chipRow}>
            {([{ value: 'on_time', label: 'On time' }, { value: 'late', label: 'Late' }, { value: 'no_show', label: 'No-show' }] as const).map((item) => (
              <TouchableOpacity key={item.value} style={[styles.chip, arrival === item.value && styles.activeChip]} onPress={() => setArrival(item.value)}>
                <Text style={[styles.chipText, arrival === item.value && styles.activeChipText]}>{item.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={styles.label}>Was their level as expected?</Text>
          <View style={styles.chipRow}>
            {([{ value: 'weaker', label: 'Weaker' }, { value: 'about_right', label: 'As expected' }, { value: 'stronger', label: 'Stronger' }] as const).map((item) => (
              <TouchableOpacity key={item.value} style={[styles.chip, level === item.value && styles.activeChip]} onPress={() => setLevel(item.value)}>
                <Text style={[styles.chipText, level === item.value && styles.activeChipText]}>{item.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={styles.label}>Comment (optional)</Text>
          <TextInput
            style={styles.textArea}
            multiline
            maxLength={280}
            placeholder="Share constructive feedback"
            placeholderTextColor={colors.textPlaceholder}
            value={comment}
            onChangeText={setComment}
          />
          <TouchableOpacity style={[styles.submitBtn, saving && styles.disabled]} disabled={saving} onPress={() => void submit()}>
            <Text style={styles.submitText}>{saving ? 'Saving…' : 'Submit and rate players'}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.skip} onPress={() => navigation.navigate('RateIndividualPlayers', { matchId: match.match_id })}>
            <Text style={styles.skipText}>Skip team rating</Text>
          </TouchableOpacity>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

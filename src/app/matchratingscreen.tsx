import { friendlyError } from '@/lib/errors';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCallback, useState, useMemo } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import {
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
import { Button, Pill, showToast, useToast, ErrorState } from '@/components/ui';
import { formColumn } from '@/lib/responsive';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { FormSkeleton } from '@/components/shimmer';
import { useLiveUserLocation } from '@/lib/ground-location';
import { GroundLocationActions } from '@/components/ground/GroundLocationActions';
import { useLanguage } from '@/lib/i18n';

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
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => language === 'ne' ? nepali : english;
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
  const [loadError, setLoadError] = useState('');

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
      setLoadError('');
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
                  ground_name: tx('Match Ground', 'खेल मैदान'),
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
      setLoadError(friendlyError(error));
      toast.error(friendlyError(error), tx('Could not load match', 'खेल लोड गर्न सकिएन'));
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
      toast.error(errMsg, tx('Could not submit rating', 'मूल्याङ्कन पेश गर्न सकिएन'));
      showToast.error(errMsg, tx('Could not submit rating', 'मूल्याङ्कन पेश गर्न सकिएन'));
      return;
    }
    toast.success(tx('Team rating submitted successfully!', 'टोली मूल्याङ्कन सफलतापूर्वक पेश भयो!'), tx('Rating Submitted', 'मूल्याङ्कन पेश भयो'));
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
            accessibilityLabel={`${label} ${value} ${tx('stars', 'तारा')}`}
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
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')} onPress={navigation.goBack}>
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{tx('Rate the match', 'खेल मूल्याङ्कन गर्नुहोस्')}</Text>
        <View style={{ width: 24 }} />
      </View>
      {loading ? (
        <FormSkeleton rows={4} />
      ) : loadError && !match ? (
        <ErrorState title={tx('Could not load matches to rate', 'मूल्याङ्कन गर्ने खेलहरू लोड गर्न सकिएन')} message={loadError} onRetry={() => void loadData(false)} />
      ) : !match ? (
        <ScrollView
          contentContainerStyle={[styles.content, formColumn]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadData(true)} tintColor={colors.accent} />}
        >
          {tasks.length > 0 ? (
            <>
              <Text style={styles.label}>{tx('Select a completed match from the last 7 days to rate:', 'मूल्याङ्कन गर्न पछिल्ला ७ दिनको सम्पन्न खेल छान्नुहोस्:')}</Text>
              {tasks.map((task) => (
                <TouchableOpacity
                  key={task.match_id}
                  style={styles.pickerCard}
                  onPress={() => setSelectedMatchId(task.match_id)}
                >
                  <View style={styles.pickerTop}>
                    <Text style={styles.pickerName} numberOfLines={1}>{tx('vs', 'vs')} {task.opponent_name}</Text>
                    <Pill label={task.team_rated ? tx('Team Rated', 'टोली मूल्याङ्कित') : tx('Pending', 'बाँकी')} variant={task.team_rated ? 'success' : 'warn'} />
                  </View>
                  <Text style={styles.subText}>
                    {tx('Completed', 'सम्पन्न')} {new Date(task.completed_at).toLocaleDateString()} · {task.players_unrated} {tx('player(s) unrated', 'खेलाडी मूल्याङ्कन नभएको')}
                  </Text>
                </TouchableOpacity>
              ))}
            </>
          ) : (
            <View style={{ alignItems: 'center', paddingVertical: 32, gap: 12 }}>
              <Text style={styles.empty}>{tx('Rating is available for completed matches within 7 days.', 'सम्पन्न खेलको मूल्याङ्कन ७ दिनभित्र उपलब्ध हुन्छ।')}</Text>
              <Button label={tx('View My Matches', 'मेरा खेलहरू हेर्नुहोस्')} variant="outline" size="sm" onPress={() => navigation.navigate('MyMatches')} />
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
              label={tx('Choose another match', 'अर्को खेल छान्नुहोस्')}
              variant="outline"
              size="sm"
              onPress={() => { setSelectedMatchId(''); setMatch(null); }}
              style={{ marginBottom: 12 }}
            />
          ) : null}
          <View style={styles.ratingCard}>
            {category(tx('Sportsmanship', 'खेल भावना'), 0)}
            {category(tx('Punctuality', 'समयपालन'), 1)}
            {category(tx('Skill level', 'सीप स्तर'), 2)}
          </View>
          <Text style={styles.label}>{tx('Did they arrive on time?', 'तीनीहरू समयमा आएका थिए?')}</Text>
          <View style={styles.chipRow}>
            {([{ value: 'on_time', label: tx('On time', 'समयमै') }, { value: 'late', label: tx('Late', 'ढिला') }, { value: 'no_show', label: tx('No-show', 'अनुपस्थित') }] as const).map((item) => (
              <TouchableOpacity key={item.value} style={[styles.chip, arrival === item.value && styles.activeChip]} onPress={() => setArrival(item.value)}>
                <Text style={[styles.chipText, arrival === item.value && styles.activeChipText]}>{item.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={styles.label}>{tx('Was their level as expected?', 'तीनीहरूको स्तर अपेक्षित थियो?')}</Text>
          <View style={styles.chipRow}>
            {([{ value: 'weaker', label: tx('Weaker', 'कमजोर') }, { value: 'about_right', label: tx('As expected', 'अपेक्षित') }, { value: 'stronger', label: tx('Stronger', 'बलियो') }] as const).map((item) => (
              <TouchableOpacity key={item.value} style={[styles.chip, level === item.value && styles.activeChip]} onPress={() => setLevel(item.value)}>
                <Text style={[styles.chipText, level === item.value && styles.activeChipText]}>{item.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={styles.label}>{tx('Comment (optional)', 'टिप्पणी (वैकल्पिक)')}</Text>
          <TextInput
            style={styles.textArea}
            multiline
            maxLength={280}
            placeholder={tx('Share constructive feedback', 'रचनात्मक प्रतिक्रिया बाँड्नुहोस्')}
            placeholderTextColor={colors.textPlaceholder}
            value={comment}
            onChangeText={setComment}
          />
          <TouchableOpacity style={[styles.submitBtn, saving && styles.disabled]} disabled={saving} onPress={() => void submit()}>
            <Text style={styles.submitText}>{saving ? tx('Saving…', 'सुरक्षित गर्दै…') : tx('Submit and rate players', 'पेश गर्नुहोस् र खेलाडी मूल्याङ्कन गर्नुहोस्')}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.skip} onPress={() => navigation.navigate('RateIndividualPlayers', { matchId: match.match_id })}>
            <Text style={styles.skipText}>{tx('Skip team rating', 'टोली मूल्याङ्कन छोड्नुहोस्')}</Text>
          </TouchableOpacity>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

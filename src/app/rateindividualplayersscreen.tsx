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
import { ratingSchema } from '@/lib/schemas';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { FormSkeleton } from '@/components/shimmer';
import { useLanguage } from '@/lib/i18n';

type Player = { user_id: string; name: string; position: string | null };
type Ratings = { skill: number; teamwork: number; punctuality: number; sportsmanship: number; comment: string };
type RatingTask = { match_id: string; completed_at: string; opponent_team_id: string; opponent_name: string; players_unrated: number; team_rated: boolean };
const blankRating = (): Ratings => ({ skill: 4, teamwork: 4, punctuality: 4, sportsmanship: 4, comment: '' });

export default function RateIndividualPlayersScreen() {
  const colors = useThemeColors();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
  const styles = useMemo(() => StyleSheet.create({
    container: commonStyles.screenContainer,
    header: commonStyles.header,
    headerCopy: { alignItems: 'center' },
    headerTitle: commonStyles.headerTitle,
    headerSub: { color: colors.textMuted, fontSize: 11 },
    content: { padding: 16, paddingBottom: 30 },
    pickCard: {
      backgroundColor: colors.surface,
      borderRadius: 10,
      padding: 14,
      marginBottom: 10,
      borderWidth: 1,
      borderColor: colors.border,
      gap: 4,
    },
    pickTitle: { color: colors.text, fontWeight: 'bold', fontSize: 15, flex: 1 },
    playerCard: { backgroundColor: colors.surface, borderRadius: 10, padding: 12, marginBottom: 10 },
    playerHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
    avatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.surfaceAlt, justifyContent: 'center', alignItems: 'center' },
    avatarText: { color: colors.accent, fontWeight: 'bold', fontSize: 12 },
    playerCopy: { marginLeft: 10, flex: 1 },
    playerName: { color: colors.text, fontWeight: 'bold', fontSize: 14 },
    playerRole: { color: colors.textMuted, fontSize: 11 },
    ratingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: 4 },
    categoryLabel: { color: colors.textSecondary, fontSize: 11 },
    stars: { flexDirection: 'row', gap: 2 },
    comment: { backgroundColor: colors.surfaceAlt, color: colors.text, padding: 9, borderRadius: 7, marginTop: 8 },
    submitBtn: { backgroundColor: colors.accent, paddingVertical: 14, borderRadius: 8, alignItems: 'center', marginTop: 12 },
    submitText: commonStyles.primaryButtonText,
    disabled: { opacity: 0.6 },
    empty: commonStyles.empty,
  }), [colors]);

  const navigation = useAppNavigation();
  const toast = useToast();
  const { matchId } = useLocalSearchParams<{ matchId?: string }>();
  const [selectedMatchId, setSelectedMatchId] = useState(matchId ?? '');
  const [tasks, setTasks] = useState<RatingTask[]>([]);
  const [opponent, setOpponent] = useState('');
  const [players, setPlayers] = useState<Player[]>([]);
  const [ratings, setRatings] = useState<Record<string, Ratings>>({});
  const [rated, setRated] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);

  const activeMatchId = matchId || selectedMatchId;

  const loadPlayers = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    if (!isSupabaseConfigured) {
      setPlayers([]);
      setLoading(false);
      setRefreshing(false);
      return;
    }
    try {
      const [{ data: taskRows, error: taskError }, { data: auth, error: authError }] = await Promise.all([
        supabase.rpc('list_rating_tasks'),
        supabase.auth.getUser(),
      ]);
      if (taskError || authError || !auth.user) {
        throw taskError ?? authError ?? new Error(tx('Sign in to rate players.', 'खेलाडी मूल्याङ्कन गर्न साइन इन गर्नुहोस्।'));
      }
      const taskList = (taskRows ?? []) as RatingTask[];
      setTasks(taskList);

      if (!activeMatchId) {
        setPlayers([]);
        setOpponent('');
        return;
      }

      const match = taskList.find((item) => item.match_id === activeMatchId);
      if (!match) {
        throw new Error(tx('Ratings for this match are closed. They are only available for 7 days after the result is confirmed.', 'यस खेलको मूल्याङ्कन बन्द छ। नतिजा पुष्टि भएको ७ दिनसम्म मात्र उपलब्ध हुन्छ।'));
      }

      const [squad, previous] = await Promise.all([
        supabase
          .from('match_players')
          .select('user_id, position, profiles!inner(display_name)')
          .eq('match_id', activeMatchId)
          .eq('team_id', match.opponent_team_id),
        supabase
          .from('player_ratings')
          .select('ratee_id')
          .eq('match_id', activeMatchId)
          .eq('rater_id', auth.user.id),
      ]);
      if (squad.error || previous.error) throw squad.error ?? previous.error;

      const list = (squad.data ?? []) as unknown as {
        user_id: string;
        position: string | null;
        profiles: { display_name: string } | { display_name: string }[];
      }[];
      setOpponent(match.opponent_name);
      setPlayers(
        list.map((row) => {
          const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
          return {
            user_id: row.user_id,
            position: row.position,
            name: profile?.display_name ?? 'Player',
          };
        }),
      );
      setRated((previous.data ?? []).map((row) => row.ratee_id));
      setRatings(Object.fromEntries(list.map((row) => [row.user_id, blankRating()])));
    } catch (error: unknown) {
      toast.error(friendlyError(error), tx('Could not load players', 'खेलाडीहरू लोड गर्न सकिएन'));
      setPlayers([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [activeMatchId, toast]);

  useFocusEffect(useCallback(() => {
    void loadPlayers(false);
  }, [loadPlayers]));

  const setScore = (userId: string, key: keyof Omit<Ratings, 'comment'>, value: number) =>
    setRatings((current) => ({ ...current, [userId]: { ...(current[userId] ?? blankRating()), [key]: value } }));

  const submit = async () => {
    if (!activeMatchId || saving) return;
    const pending = players.filter((player) => !rated.includes(player.user_id));
    if (!pending.length) {
      navigation.navigate('Home');
      return;
    }

    for (const player of pending) {
      const score = ratings[player.user_id] ?? blankRating();
      const validation = ratingSchema.safeParse(score);
      if (!validation.success) {
        Alert.alert(tx('Validation Error', 'प्रमाणीकरण त्रुटि'), `${player.name}: ${validation.error.issues[0]?.message ?? tx('Invalid rating', 'अमान्य मूल्याङ्कन')}`);
        return;
      }
    }

    setSaving(true);
    const successfullyRated: string[] = [];
    const failedPlayers: { name: string; error: unknown }[] = [];

    for (const player of pending) {
      const score = ratings[player.user_id] ?? blankRating();
      try {
        const { error } = await supabase.rpc('rate_player', {
          p_match_id: activeMatchId,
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
      toast.success(tx('All player ratings have been submitted successfully!', 'सबै खेलाडी मूल्याङ्कन सफलतापूर्वक पेश गरियो!'), tx('Thank you!', 'धन्यवाद!'));
      navigation.navigate('Home');
    } else {
      const names = failedPlayers.map((f) => f.name).join(', ');
      const msg = language === 'ne'
        ? `${successfullyRated.length} मूल्याङ्कन सुरक्षित भयो। यसका लागि मूल्याङ्कन सुरक्षित गर्न सकिएन: ${names}।`
        : `Saved ${successfullyRated.length} rating(s). Could not save ratings for: ${names}.`;
      toast.warn(msg, tx('Partial Submission', 'आंशिक पेश'));
      Alert.alert(
        tx('Partial Submission', 'आंशिक पेश'),
        language === 'ne'
          ? `${msg} पुनःप्रयास गर्न "मूल्याङ्कन पेश गर्नुहोस्" मा ट्याप गर्नुहोस्।`
          : `${msg} Tap "Submit ratings" again to retry.`,
      );
    }
    setSaving(false);
  };

  const category = (player: Player, key: keyof Omit<Ratings, 'comment'>, label: string) => (
    <View key={key} style={styles.ratingRow}>
      <Text style={styles.categoryLabel}>{label}</Text>
      <View style={styles.stars}>
        {[1, 2, 3, 4, 5].map((value) => (
          <TouchableOpacity
            key={value}
            accessibilityRole="button"
            accessibilityLabel={`${player.name} ${label} ${value} stars`}
            onPress={() => setScore(player.user_id, key, value)}
          >
            <Ionicons
              name={value <= (ratings[player.user_id]?.[key] ?? 4) ? 'star' : 'star-outline'}
              size={17}
              color={colors.accent}
            />
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={[styles.header, formColumn]}>
        <TouchableOpacity onPress={navigation.goBack} accessibilityRole="button" accessibilityLabel="Go back">
          <Ionicons name="chevron-back" size={24} color={colors.accent} />
        </TouchableOpacity>
        <View style={styles.headerCopy}>
          <Text style={styles.headerTitle}>{tx('Rate Player', 'खेलाडी मूल्याङ्कन')}</Text>
          <Text style={styles.headerSub}>{opponent || tx('Completed match', 'सम्पन्न खेल')}</Text>
        </View>
        <View style={{ width: 24 }} />
      </View>

      {loading ? (
        <FormSkeleton rows={5} />
      ) : !activeMatchId ? (
        <ScrollView
          contentContainerStyle={[styles.content, formColumn]}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadPlayers(true)} tintColor={colors.accent} />}
        >
          {tasks.length > 0 ? (
            <>
              <Text style={{ color: colors.textSecondary, fontSize: 13, marginBottom: 10 }}>
                {tx('Select a recent match to rate opposing players:', 'प्रतिद्वन्द्वी खेलाडीहरू मूल्याङ्कन गर्न भर्खरको खेल छान्नुहोस्:')}
              </Text>
              {tasks.map((task) => (
                <TouchableOpacity
                  key={task.match_id}
                  style={styles.pickCard}
                  onPress={() => setSelectedMatchId(task.match_id)}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <Text style={styles.pickTitle} numberOfLines={1}>vs {task.opponent_name}</Text>
                    <Pill label={language === 'ne' ? `${task.players_unrated} बाँकी` : `${task.players_unrated} left`} variant={task.players_unrated > 0 ? 'warn' : 'success'} />
                  </View>
                  <Text style={styles.playerRole}>{tx('Completed', 'सम्पन्न')} {new Date(task.completed_at).toLocaleDateString()}</Text>
                </TouchableOpacity>
              ))}
            </>
          ) : (
            <View style={{ alignItems: 'center', paddingVertical: 32, gap: 12 }}>
              <Text style={styles.empty}>{tx('No recent matches have pending player ratings.', 'भर्खरका खेलहरूमा खेलाडी मूल्याङ्कन बाँकी छैन।')}</Text>
              <Button label={tx('View My Matches', 'मेरा खेलहरू हेर्नुहोस्')} variant="outline" size="sm" onPress={() => navigation.navigate('MyMatches')} />
            </View>
          )}
        </ScrollView>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.content, formColumn]}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadPlayers(true)} tintColor={colors.accent} />}
        >
          {!matchId && tasks.length > 1 ? (
            <Button
              label={tx('Choose another match', 'अर्को खेल छान्नुहोस्')}
              variant="outline"
              size="sm"
              onPress={() => { setSelectedMatchId(''); setPlayers([]); }}
              style={{ marginBottom: 12 }}
            />
          ) : null}

          {players.length ? (
            players.map((player) => (
              <View key={player.user_id} style={styles.playerCard}>
                <TouchableOpacity
                  style={styles.playerHeader}
                  onPress={() => navigation.navigate('SinglePlayerProfile', { id: player.user_id })}
                >
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>
                      {player.name.split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('')}
                    </Text>
                  </View>
                  <View style={styles.playerCopy}>
                    <Text style={styles.playerName}>{player.name} →</Text>
                    <Text style={styles.playerRole}>
                      {player.position ?? 'Player'}
                      {rated.includes(player.user_id) ? ` · ${tx('Rated', 'मूल्याङ्कित')}` : ''}
                    </Text>
                  </View>
                </TouchableOpacity>
                {!rated.includes(player.user_id) ? (
                  <>
                    {category(player, 'skill', tx('Skill', 'सीप'))}
                    {category(player, 'teamwork', tx('Teamwork', 'टोलीभाव'))}
                    {category(player, 'punctuality', tx('Punctuality', 'समयपालन'))}
                    {category(player, 'sportsmanship', tx('Sportsmanship', 'खेलमर्मता'))}
                    <TextInput
                      style={styles.comment}
                      value={ratings[player.user_id]?.comment ?? ''}
                      onChangeText={(value) =>
                        setRatings((current) => ({
                          ...current,
                          [player.user_id]: { ...(current[player.user_id] ?? blankRating()), comment: value },
                        }))
                      }
                      placeholder={tx('Optional comment', 'वैकल्पिक टिप्पणी')}
                      placeholderTextColor={colors.textMuted}
                      maxLength={280}
                    />
                  </>
                ) : null}
              </View>
            ))
          ) : (
            <Text style={styles.empty}>{tx('No opposing players are available for rating.', 'मूल्याङ्कनका लागि प्रतिद्वन्द्वी खेलाडी उपलब्ध छैन।')}</Text>
          )}
          {players.length ? (
            <TouchableOpacity style={[styles.submitBtn, saving && styles.disabled]} disabled={saving} onPress={() => void submit()}>
              <Text style={styles.submitText}>
                {saving ? tx('Saving ratings…', 'मूल्याङ्कन सुरक्षित हुँदैछ…') : rated.length === players.length ? tx('Done', 'सक्यो') : tx('Submit ratings', 'मूल्याङ्कन पेश गर्नुहोस्')}
              </Text>
            </TouchableOpacity>
          ) : null}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

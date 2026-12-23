import { memo, useCallback, useMemo, useState } from 'react';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { friendlyError } from '@/lib/errors';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import {
  Screen,
  Button,
  IconButton,
  Pill,
  Input,
  StarRating,
  Skeleton,
  EmptyState,
  useToast,
} from '@/components/ui';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { ratingSchema } from '@/lib/schemas';
import { useTheme } from '@/theme/theme-context';
import { control } from '@/theme/colors';
import { useLanguage } from '@/lib/i18n';

type Player = { user_id: string; name: string; position: string | null };
type Ratings = { skill: number; teamwork: number; punctuality: number; sportsmanship: number; comment: string };
type RatingTask = { match_id: string; completed_at: string; opponent_team_id: string; opponent_name: string; players_unrated: number; team_rated: boolean };
type RatingKey = keyof Omit<Ratings, 'comment'>;
const blankRating = (): Ratings => ({ skill: 4, teamwork: 4, punctuality: 4, sportsmanship: 4, comment: '' });

/** Run `worker` over `items` with at most `limit` in flight, preserving per-item errors. */
async function runPool<T>(items: T[], limit: number, worker: (item: T) => Promise<void>): Promise<void> {
  let cursor = 0;
  const size = Math.max(1, Math.min(limit, items.length));
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (cursor < items.length) {
        const index = cursor;
        cursor += 1;
        await worker(items[index]);
      }
    }),
  );
}

const RATING_CATEGORIES: { key: RatingKey; en: string; ne: string }[] = [
  { key: 'skill', en: 'Skill', ne: 'सीप' },
  { key: 'teamwork', en: 'Teamwork', ne: 'टोलीभाव' },
  { key: 'punctuality', en: 'Punctuality', ne: 'समयपालन' },
  { key: 'sportsmanship', en: 'Sportsmanship', ne: 'खेलमर्मता' },
];

const TaskCard = memo(function TaskCard({
  task,
  onSelect,
  tx,
  isNepali,
}: {
  task: RatingTask;
  onSelect: (task: RatingTask) => void;
  tx: (en: string, ne: string) => string;
  isNepali: boolean;
}) {
  const { colors, spacing, radii, fontSize, fontWeight } = useTheme();
  const styles = useMemo(() => StyleSheet.create({
    card: {
      backgroundColor: colors.surface,
      borderRadius: radii.md,
      padding: spacing.md,
      marginBottom: spacing.md,
      borderWidth: 1,
      borderColor: colors.border,
      gap: spacing.xs,
    },
    row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
    title: { color: colors.text, fontWeight: fontWeight.bold, fontSize: fontSize.h3, flex: 1 },
    meta: { color: colors.textMuted, fontSize: fontSize.small },
  }), [colors, spacing, radii, fontSize, fontWeight]);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`vs ${task.opponent_name}, ${task.players_unrated} ${tx('left', 'बाँकी')}`}
      onPress={() => onSelect(task)}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.95 }]}
    >
      <View style={styles.row}>
        <Text style={styles.title} numberOfLines={1}>vs {task.opponent_name}</Text>
        <Pill label={isNepali ? `${task.players_unrated} बाँकी` : `${task.players_unrated} left`} variant={task.players_unrated > 0 ? 'warn' : 'success'} />
      </View>
      <Text style={styles.meta}>{tx('Completed', 'सम्पन्न')} {new Date(task.completed_at).toLocaleDateString()}</Text>
    </Pressable>
  );
});

const PlayerRatingCard = memo(function PlayerRatingCard({
  player,
  rating,
  isRated,
  onScore,
  onComment,
  onOpenProfile,
  tx,
}: {
  player: Player;
  rating: Ratings;
  isRated: boolean;
  onScore: (userId: string, key: RatingKey, value: number) => void;
  onComment: (userId: string, value: string) => void;
  onOpenProfile: (userId: string) => void;
  tx: (en: string, ne: string) => string;
}) {
  const { colors, spacing, radii, fontSize, fontWeight } = useTheme();
  const styles = useMemo(() => StyleSheet.create({
    card: { backgroundColor: colors.surface, borderRadius: radii.md, padding: spacing.md, marginBottom: spacing.md, borderWidth: 1, borderColor: colors.border },
    header: { flexDirection: 'row', alignItems: 'center', marginBottom: isRated ? 0 : spacing.md },
    avatar: { width: 34, height: 34, borderRadius: radii.pill, backgroundColor: colors.surfaceAlt, justifyContent: 'center', alignItems: 'center' },
    avatarText: { color: colors.primary, fontWeight: fontWeight.bold, fontSize: fontSize.small },
    copy: { marginLeft: spacing.md, flex: 1, minWidth: 0 },
    name: { color: colors.text, fontWeight: fontWeight.bold, fontSize: fontSize.body },
    role: { color: colors.textMuted, fontSize: fontSize.small },
    ratingRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: spacing.xs, minHeight: control.touchTargetMin },
    categoryLabel: { color: colors.textSecondary, fontSize: fontSize.small },
    comment: { marginTop: spacing.sm },
  }), [colors, spacing, radii, fontSize, fontWeight, isRated]);

  const initials = player.name.split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('');

  return (
    <View style={styles.card}>
      <Pressable
        style={styles.header}
        accessibilityRole="button"
        accessibilityLabel={`${player.name}, ${tx('view profile', 'प्रोफाइल हेर्नुहोस्')}`}
        onPress={() => onOpenProfile(player.user_id)}
      >
        <View style={styles.avatar}><Text style={styles.avatarText}>{initials}</Text></View>
        <View style={styles.copy}>
          <Text style={styles.name} numberOfLines={2}>{player.name} →</Text>
          <Text style={styles.role} numberOfLines={2}>
            {player.position ?? tx('Player', 'खेलाडी')}
            {isRated ? ` · ${tx('Rated', 'मूल्याङ्कित')}` : ''}
          </Text>
        </View>
      </Pressable>

      {!isRated ? (
        <>
          {RATING_CATEGORIES.map((cat) => (
            <View key={cat.key} style={styles.ratingRow}>
              <Text style={styles.categoryLabel}>{tx(cat.en, cat.ne)}</Text>
              <StarRating
                value={rating[cat.key]}
                onChange={(value) => onScore(player.user_id, cat.key, value)}
              />
            </View>
          ))}
          <View style={styles.comment}>
            <Input
              value={rating.comment}
              onChangeText={(value) => onComment(player.user_id, value)}
              placeholder={tx('Optional comment', 'वैकल्पिक टिप्पणी')}
              multiline
              maxLength={280}
            />
          </View>
        </>
      ) : null}
    </View>
  );
});

export default function RateIndividualPlayersScreen() {
  const { colors, spacing, fontSize, fontWeight } = useTheme();
  const { language } = useLanguage();
  const isNepali = language === 'ne';
  const tx = useCallback((english: string, nepali: string) => (isNepali ? nepali : english), [isNepali]);

  const styles = useMemo(() => StyleSheet.create({
    header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.base },
    headerCopy: { flex: 1, alignItems: 'center', minWidth: 0 },
    headerTitle: { color: colors.text, fontSize: fontSize.h2, fontWeight: fontWeight.bold },
    headerSub: { color: colors.textMuted, fontSize: fontSize.small },
    headerSpacer: { width: control.touchTargetMin },
    content: { padding: spacing.base, paddingBottom: spacing.xl },
    intro: { color: colors.textSecondary, fontSize: fontSize.body, marginBottom: spacing.md },
    emptyWrap: { alignItems: 'center', paddingVertical: spacing.xxl, gap: spacing.md },
  }), [colors, spacing, fontSize, fontWeight]);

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
  const [saving, setSaving] = useState(false);

  const activeMatchId = matchId || selectedMatchId;

  const loadPlayers = useCallback(async () => {
    setLoading(true);
    if (!isSupabaseConfigured) {
      setPlayers([]);
      setLoading(false);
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
    }
  }, [activeMatchId, toast, tx]);

  useFocusEffect(useCallback(() => {
    void loadPlayers();
  }, [loadPlayers]));

  const setScore = useCallback((userId: string, key: RatingKey, value: number) => {
    setRatings((current) => ({ ...current, [userId]: { ...(current[userId] ?? blankRating()), [key]: value } }));
  }, []);

  const setComment = useCallback((userId: string, value: string) => {
    setRatings((current) => ({
      ...current,
      [userId]: { ...(current[userId] ?? blankRating()), comment: value },
    }));
  }, []);

  const openProfile = useCallback(
    (userId: string) => navigation.navigate('SinglePlayerProfile', { id: userId }),
    [navigation],
  );

  const selectTask = useCallback((task: RatingTask) => setSelectedMatchId(task.match_id), []);

  const ratedSet = useMemo(() => new Set(rated), [rated]);

  const submit = useCallback(async () => {
    if (!activeMatchId || saving) return;
    const pending = players.filter((player) => !ratedSet.has(player.user_id));
    if (!pending.length) {
      navigation.navigate('Home');
      return;
    }

    for (const player of pending) {
      const score = ratings[player.user_id] ?? blankRating();
      const validation = ratingSchema.safeParse(score);
      if (!validation.success) {
        toast.error(`${player.name}: ${validation.error.issues[0]?.message ?? tx('Invalid rating', 'अमान्य मूल्याङ्कन')}`, tx('Validation Error', 'प्रमाणीकरण त्रुटि'));
        return;
      }
    }

    setSaving(true);
    const successfullyRated: string[] = [];
    const failedPlayers: { name: string; error: unknown }[] = [];

    // Bounded parallelism (pool of 4) instead of a sequential await loop —
    // fixes the N+1 (BL-DN-10) while keeping per-player error reporting.
    await runPool(pending, 4, async (player) => {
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
    });

    if (successfullyRated.length > 0) {
      setRated((current) => [...current, ...successfullyRated]);
    }

    if (failedPlayers.length === 0) {
      toast.success(tx('All player ratings have been submitted successfully!', 'सबै खेलाडी मूल्याङ्कन सफलतापूर्वक पेश गरियो!'), tx('Thank you!', 'धन्यवाद!'));
      navigation.navigate('Home');
    } else {
      const names = failedPlayers.map((f) => f.name).join(', ');
      const msg = isNepali
        ? `${successfullyRated.length} मूल्याङ्कन सुरक्षित भयो। यसका लागि मूल्याङ्कन सुरक्षित गर्न सकिएन: ${names}।`
        : `Saved ${successfullyRated.length} rating(s). Could not save ratings for: ${names}.`;
      toast.warn(
        isNepali
          ? `${msg} पुनःप्रयास गर्न "मूल्याङ्कन पेश गर्नुहोस्" मा ट्याप गर्नुहोस्।`
          : `${msg} Tap "Submit ratings" again to retry.`,
        tx('Partial Submission', 'आंशिक पेश'),
      );
    }
    setSaving(false);
  }, [activeMatchId, saving, players, ratedSet, ratings, toast, tx, navigation, isNepali]);

  const header = (
    <View style={styles.header}>
      <IconButton icon="chevron-back" accessibilityLabel={tx('Go back', 'पछाडि जानुहोस्')} onPress={navigation.goBack} />
      <View style={styles.headerCopy}>
        <Text style={styles.headerTitle} numberOfLines={2}>{tx('Rate Player', 'खेलाडी मूल्याङ्कन')}</Text>
        <Text style={styles.headerSub} numberOfLines={2}>{opponent || tx('Completed match', 'सम्पन्न खेल')}</Text>
      </View>
      <View style={styles.headerSpacer} />
    </View>
  );

  if (loading) {
    return (
      <Screen scroll={false} header={header}>
        <View style={[styles.content, { gap: spacing.md }]} accessibilityRole="progressbar" accessibilityLabel={tx('Loading players…', 'खेलाडीहरू लोड हुँदैछन्…')}>
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} variant="card" height={110} />
          ))}
        </View>
      </Screen>
    );
  }

  if (!activeMatchId) {
    return (
      <Screen scroll={false} header={header}>
        <ScrollView contentContainerStyle={styles.content}>
          {tasks.length > 0 ? (
            <>
              <Text style={styles.intro}>
                {tx('Select a recent match to rate opposing players:', 'प्रतिद्वन्द्वी खेलाडीहरू मूल्याङ्कन गर्न भर्खरको खेल छान्नुहोस्:')}
              </Text>
              {tasks.map((task) => (
                <TaskCard key={task.match_id} task={task} onSelect={selectTask} tx={tx} isNepali={isNepali} />
              ))}
            </>
          ) : (
            <EmptyState
              emoji="✅"
              title={tx('No recent matches have pending player ratings.', 'भर्खरका खेलहरूमा खेलाडी मूल्याङ्कन बाँकी छैन।')}
              actions={<Button label={tx('View My Matches', 'मेरा खेलहरू हेर्नुहोस्')} variant="outline" size="sm" onPress={() => navigation.navigate('MyMatches')} />}
            />
          )}
        </ScrollView>
      </Screen>
    );
  }

  return (
    <Screen scroll={false} header={header}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {!matchId && tasks.length > 1 ? (
          <Button
            label={tx('Choose another match', 'अर्को खेल छान्नुहोस्')}
            variant="outline"
            size="sm"
            onPress={() => { setSelectedMatchId(''); setPlayers([]); }}
            style={{ marginBottom: spacing.md }}
          />
        ) : null}

        {players.length ? (
          players.map((player) => (
            <PlayerRatingCard
              key={player.user_id}
              player={player}
              rating={ratings[player.user_id] ?? blankRating()}
              isRated={ratedSet.has(player.user_id)}
              onScore={setScore}
              onComment={setComment}
              onOpenProfile={openProfile}
              tx={tx}
            />
          ))
        ) : (
          <Text style={styles.intro}>{tx('No opposing players are available for rating.', 'मूल्याङ्कनका लागि प्रतिद्वन्द्वी खेलाडी उपलब्ध छैन।')}</Text>
        )}

        {players.length ? (
          <Button
            label={saving ? tx('Saving ratings…', 'मूल्याङ्कन सुरक्षित हुँदैछ…') : rated.length === players.length ? tx('Done', 'सक्यो') : tx('Submit ratings', 'मूल्याङ्कन पेश गर्नुहोस्')}
            variant="primary"
            block
            loading={saving}
            disabled={saving}
            onPress={() => void submit()}
            style={{ marginTop: spacing.md }}
          />
        ) : null}
      </ScrollView>
    </Screen>
  );
}

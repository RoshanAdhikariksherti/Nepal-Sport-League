import React, { useCallback, useMemo, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { supabase } from '@/lib/supabase';
import { getImageUrl } from '@/lib/storage';
import { friendlyError } from '@/lib/errors';
import { useThemeColors } from '@/theme/theme-context';
import { Screen, Avatar, Chip, ChipGroup, Skeleton, StarRating, EmptyState, ErrorState } from '@/components/ui';
import { useAppNavigation } from '@/hooks/use-app-navigation';

type Review = {
  rater: string;
  stars: number;
  comment: string | null;
  created_at: string;
};

type ProfileShape = {
  display_name: string;
  avatar_path?: string | null;
  area: string | null;
  stats?: {
    rating_avg?: number | null;
    r_count?: number | null;
    skill_avg?: number | null;
    teamwork_avg?: number | null;
    punctuality_avg?: number | null;
    sportsmanship_avg?: number | null;
  } | null;
  reviews?: Review[];
};

const FILTERS = [
  { label: 'All', value: 'all' },
  { label: 'Top rated', value: 'top' },
  { label: 'Constructive', value: 'low' },
];

export default function ReviewsScreen() {
  const colors = useThemeColors();
  const navigation = useAppNavigation();
  const params = useLocalSearchParams<{ id?: string; userId?: string }>();
  const targetId = params.id ? String(params.id) : params.userId ? String(params.userId) : undefined;

  const styles = useMemo(() => StyleSheet.create({
    header: { paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    headerTitle: { color: colors.text, fontSize: 18, fontWeight: 'bold' },
    container: { paddingHorizontal: 16, paddingBottom: 32 },
    head: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 14, marginTop: 8, marginBottom: 14 },
    headName: { color: colors.text, fontSize: 16, fontWeight: '800' },
    headMeta: { color: colors.textMuted, fontSize: 12, marginTop: 3 },
    ratingRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 5 },
    ratingValue: { color: colors.text, fontSize: 13, fontWeight: '800' },
    breakdownRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
    breakdownCell: { flex: 1, minWidth: 72, backgroundColor: colors.surface, borderRadius: 10, borderWidth: 1, borderColor: colors.border, paddingVertical: 8, alignItems: 'center' },
    breakdownVal: { color: colors.accent, fontSize: 14, fontWeight: '800' },
    breakdownLabel: { color: colors.textMuted, fontSize: 10, marginTop: 2 },
    filters: { marginBottom: 14 },
    card: { backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 14, marginBottom: 10 },
    cardTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    rater: { color: colors.text, fontSize: 13.5, fontWeight: '700', flex: 1 },
    date: { color: colors.textMuted, fontSize: 11 },
    stars: { marginTop: 8 },
    comment: { color: colors.textSecondary, fontSize: 13, lineHeight: 19, marginTop: 8 },
    countNote: { color: colors.textMuted, fontSize: 11.5, textAlign: 'center', marginTop: 6 },
  }), [colors]);

  const [profile, setProfile] = useState<ProfileShape | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filter, setFilter] = useState('all');

  const loadReviews = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setLoadError(null);
    try {
      let uid = targetId;
      if (!uid) {
        const { data: auth, error: authErr } = await supabase.auth.getUser();
        if (authErr) throw authErr;
        uid = auth.user?.id;
      }
      if (!uid) {
        throw new Error('Sign in to view reviews.');
      }
      const { data, error: rpcErr } = await supabase.rpc('get_player_profile', { p_user_id: uid });
      if (rpcErr) throw rpcErr;
      if (data && typeof data === 'object') {
        const nextProfile = data as ProfileShape;
        setProfile(nextProfile);
        if (nextProfile.avatar_path) {
          const url = await getImageUrl('avatars', nextProfile.avatar_path).catch(() => null);
          setAvatarUrl(url);
        } else {
          setAvatarUrl(null);
        }
      }
    } catch (err) {
      setLoadError(friendlyError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [targetId]);

  useFocusEffect(useCallback(() => {
    void loadReviews(false);
  }, [loadReviews]));

  const reviews = profile?.reviews ?? [];
  const ratingAvg = Number(profile?.stats?.rating_avg ?? 0);
  const rCount = Number(profile?.stats?.r_count ?? 0);

  const visible = reviews.filter((review) =>
    filter === 'all' ? true : filter === 'top' ? review.stars >= 4 : review.stars <= 3,
  );

  const header = (
    <View style={styles.header}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={navigation.goBack}>
        <Ionicons name="chevron-back" size={24} color={colors.accent} />
      </TouchableOpacity>
      <Text style={styles.headerTitle}>Reviews</Text>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Refresh reviews" onPress={() => void loadReviews(true)}>
        <Ionicons name="refresh" size={20} color={colors.accent} />
      </TouchableOpacity>
    </View>
  );

  if (loading) {
    return (
      <Screen header={header}>
        <View style={styles.container}>
          <Skeleton lines={5} />
        </View>
      </Screen>
    );
  }

  if (loadError) {
    return (
      <Screen header={header}>
        <View style={styles.container}>
          <ErrorState
            title="Could not load reviews"
            message={loadError}
            onRetry={() => void loadReviews(false)}
          />
        </View>
      </Screen>
    );
  }

  return (
    <Screen header={header}>
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void loadReviews(true)} tintColor={colors.accent} />}
      >
        <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 4 }}>
          {targetId ? 'What teammates and opponents say.' : 'What teammates and opponents say about you.'}
        </Text>

        <View style={styles.head}>
          <Avatar name={profile?.display_name ?? 'Player'} imageUrl={avatarUrl} size="md" />
          <View style={{ flex: 1 }}>
            <Text style={styles.headName} numberOfLines={1}>{profile?.display_name ?? 'Player'}</Text>
            <View style={styles.ratingRow}>
              <StarRating value={Math.round((ratingAvg || 0) * 2) / 2} size={15} readOnly />
              <Text style={styles.ratingValue}>{ratingAvg ? ratingAvg.toFixed(1) : '—'}</Text>
              <Text style={styles.headMeta}>· {rCount} rating{rCount === 1 ? '' : 's'}</Text>
            </View>
          </View>
        </View>

        {rCount > 0 && profile?.stats ? (
          <View style={styles.breakdownRow}>
            {[
              { label: 'Skill', val: profile.stats.skill_avg },
              { label: 'Teamwork', val: profile.stats.teamwork_avg },
              { label: 'Punctuality', val: profile.stats.punctuality_avg },
              { label: 'Respect', val: profile.stats.sportsmanship_avg },
            ].map((item) => (
              <View key={item.label} style={styles.breakdownCell}>
                <Text style={styles.breakdownVal}>{item.val != null ? Number(item.val).toFixed(1) : '—'}</Text>
                <Text style={styles.breakdownLabel}>{item.label}</Text>
              </View>
            ))}
          </View>
        ) : null}

        <ChipGroup style={styles.filters}>
          {FILTERS.map((item) => (
            <Chip
              key={item.value}
              label={`${item.label} (${
                item.value === 'all'
                  ? reviews.length
                  : item.value === 'top'
                    ? reviews.filter((r) => r.stars >= 4).length
                    : reviews.filter((r) => r.stars <= 3).length
              })`}
              selected={filter === item.value}
              onPress={() => setFilter(item.value)}
            />
          ))}
        </ChipGroup>

        {!reviews.length ? (
          <EmptyState
            emoji="⭐"
            title="No reviews yet"
            subtitle="Finish matches and rate other players — they often rate you back."
          />
        ) : !visible.length ? (
          <EmptyState emoji="🔍" title="Nothing in this filter" subtitle="Try another filter." />
        ) : (
          visible.map((review, index) => (
            <View key={`${review.rater}-${index}`} style={styles.card}>
              <View style={styles.cardTop}>
                <Text style={styles.rater} numberOfLines={1}>{review.rater}</Text>
                <Text style={styles.date}>
                  {new Date(review.created_at).toLocaleDateString('en-NP', { day: 'numeric', month: 'short', year: 'numeric' })}
                </Text>
              </View>
              <View style={styles.stars}>
                <StarRating value={review.stars} size={14} readOnly />
              </View>
              {review.comment ? (
                <Text style={styles.comment}>{`\u201C${review.comment}\u201D`}</Text>
              ) : null}
            </View>
          ))
        )}

        <Text style={styles.countNote}>Showing your latest reviewed matches.</Text>
      </ScrollView>
    </Screen>
  );
}

import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { supabase } from '@/lib/supabase';
import { useThemeColors } from '@/theme/theme-context';
import { Screen, Avatar, Chip, ChipGroup, Skeleton, StarRating, EmptyState } from '@/components/ui';

type Review = {
  rater: string;
  stars: number;
  comment: string | null;
  created_at: string;
};

type ProfileShape = {
  display_name: string;
  area: string | null;
  stats?: { rating_avg?: number | null; r_count?: number | null } | null;
  reviews?: Review[];
};

const FILTERS = [
  { label: 'All', value: 'all' },
  { label: 'Top rated', value: 'top' },
  { label: 'Constructive', value: 'low' },
];

export default function ReviewsScreen() {
  const colors = useThemeColors();

  const styles = useMemo(() => StyleSheet.create({
    container: { paddingHorizontal: 16, paddingBottom: 32 },
    head: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 14, marginTop: 12, marginBottom: 14 },
    headName: { color: colors.text, fontSize: 16, fontWeight: '800' },
    headMeta: { color: colors.textMuted, fontSize: 12, marginTop: 3 },
    ratingRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 5 },
    ratingValue: { color: colors.text, fontSize: 13, fontWeight: '800' },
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
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');

  useEffect(() => {
    void (async () => {
      try {
        const { data: auth } = await supabase.auth.getUser();
        if (auth.user) {
          const { data } = await supabase.rpc('get_player_profile', { p_user_id: auth.user.id });
          if (data && typeof data === 'object') setProfile(data as ProfileShape);
        }
      } catch {
        // Fall through to the empty state
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const reviews = profile?.reviews ?? [];
  const ratingAvg = Number(profile?.stats?.rating_avg ?? 0);
  const rCount = Number(profile?.stats?.r_count ?? 0);

  const visible = reviews.filter((review) =>
    filter === 'all' ? true : filter === 'top' ? review.stars >= 4 : review.stars <= 3,
  );

  if (loading) {
    return (
      <Screen>
        <View style={styles.container}>
          <Skeleton lines={5} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={styles.container}>
        <View style={{ paddingTop: 12 }}>
          <Text style={{ color: colors.text, fontSize: 18, fontWeight: 'bold' }}>Reviews</Text>
          <Text style={{ color: colors.textMuted, fontSize: 12, marginTop: 4 }}>
            What teammates and opponents say about you.
          </Text>
        </View>

        <View style={styles.head}>
          <Avatar name={profile?.display_name ?? 'Player'} size="md" />
          <View style={{ flex: 1 }}>
            <Text style={styles.headName} numberOfLines={1}>{profile?.display_name ?? 'Player'}</Text>
            <View style={styles.ratingRow}>
              <StarRating value={Math.round((ratingAvg || 0) * 2) / 2} size={15} readOnly />
              <Text style={styles.ratingValue}>{ratingAvg ? ratingAvg.toFixed(1) : '—'}</Text>
              <Text style={styles.headMeta}>· {rCount} rating{rCount === 1 ? '' : 's'}</Text>
            </View>
          </View>
        </View>

        <ChipGroup style={styles.filters}>
          {FILTERS.map((item) => (
            <Chip
              key={item.value}
              label={item.label}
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
      </View>
    </Screen>
  );
}

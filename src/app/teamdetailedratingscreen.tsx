import React, { useState, useMemo, useCallback } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ScrollView,
} from 'react-native';
import { useLocalSearchParams, useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { formColumn } from '@/lib/responsive';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { Card, Avatar, EmptyState, Button, ErrorState } from '@/components/ui';
import { ListSkeleton } from '@/components/shimmer';

type TeamData = {
  id: string;
  name: string;
  home_area?: string | null;
  skill?: string | null;
};

type TeamStats = {
  played: number;
  won: number;
  lost: number;
  draw: number;
  r_count: number;
  r_sum: number;
};

type RatingReview = {
  id: string;
  stars: number;
  comment?: string | null;
  created_at: string;
  profiles?: { display_name: string } | null;
};

export default function TeamDetailedRatingScreen() {
  const colors = useThemeColors();
  const navigation = useAppNavigation();
  const params = useLocalSearchParams<{ teamId?: string }>();

  const [team, setTeam] = useState<TeamData | null>(null);
  const [stats, setStats] = useState<TeamStats | null>(null);
  const [reviews, setReviews] = useState<RatingReview[]>([]);
  const [loading, setLoading] = useState(Boolean(params.teamId));
  const [loadError, setLoadError] = useState<string | null>(null);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        container: commonStyles.screenContainer,
        header: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingHorizontal: 16,
          paddingVertical: 12,
          borderBottomWidth: 1,
          borderBottomColor: colors.border,
        },
        title: { fontSize: 18, fontWeight: 'bold', color: colors.text },
        content: { padding: 16, paddingBottom: 40 },
        scoreCard: {
          backgroundColor: colors.surface,
          borderRadius: 14,
          padding: 20,
          alignItems: 'center',
          marginBottom: 16,
          borderWidth: 1,
          borderColor: colors.border,
        },
        avgScore: { fontSize: 44, fontWeight: '900', color: colors.text, marginTop: 8 },
        starsRow: { flexDirection: 'row', gap: 4, marginVertical: 8 },
        totalRatings: { fontSize: 13, color: colors.textSecondary },
        statsGrid: {
          flexDirection: 'row',
          gap: 10,
          marginBottom: 16,
        },
        statBox: {
          flex: 1,
          backgroundColor: colors.surface,
          borderRadius: 10,
          padding: 12,
          alignItems: 'center',
          borderWidth: 1,
          borderColor: colors.border,
        },
        statVal: { fontSize: 18, fontWeight: 'bold', color: colors.text },
        statLbl: { fontSize: 11, color: colors.textMuted, marginTop: 2 },
        sectionTitle: {
          fontSize: 15,
          fontWeight: 'bold',
          color: colors.text,
          marginTop: 12,
          marginBottom: 10,
        },
        reviewCard: {
          backgroundColor: colors.surface,
          borderRadius: 10,
          padding: 14,
          marginBottom: 10,
          borderWidth: 1,
          borderColor: colors.border,
        },
        reviewHead: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 6,
        },
        reviewAuthor: { fontSize: 13, fontWeight: '600', color: colors.text },
        reviewComment: { fontSize: 13, color: colors.textSecondary, lineHeight: 18 },
      }),
    [colors]
  );

  const loadData = useCallback(async () => {
    if (!params.teamId) {
      return;
    }

    try {
      const [tRes, sRes, rRes] = await Promise.all([
        supabase.from('teams').select('id, name, home_area, skill').eq('id', params.teamId).maybeSingle(),
        supabase.from('team_stats').select('*').eq('team_id', params.teamId).maybeSingle(),
        supabase
          .from('team_ratings')
          .select('id, stars, comment, created_at, profiles(display_name)')
          .eq('team_id', params.teamId)
          .order('created_at', { ascending: false })
          .limit(15),
      ]);

      const firstError = tRes.error ?? sRes.error ?? rRes.error;
      if (firstError) throw firstError;
      if (tRes.data) setTeam(tRes.data as TeamData);
      if (sRes.data) setStats(sRes.data as TeamStats);
      if (rRes.data) setReviews((rRes.data as unknown as RatingReview[]) || []);
    } catch (err) {
      setLoadError(friendlyError(err));
    } finally {
      setLoading(false);
    }
  }, [params.teamId]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData])
  );

  const avgStars = stats && stats.r_count > 0 ? (stats.r_sum / stats.r_count).toFixed(1) : null;

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={[styles.header, formColumn]}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={navigation.goBack}>
          <Ionicons name="chevron-back" size={24} color={colors.text} />
        </TouchableOpacity>
        <Text style={styles.title}>{team ? `${team.name} Ratings` : 'Team Ratings'}</Text>
        <View style={{ width: 24 }} />
      </View>

      {loading ? (
        <ListSkeleton rows={4} />
      ) : loadError ? (
        <View style={[styles.content, formColumn, { justifyContent: 'center', flex: 1 }]}>
          <ErrorState
            title="Couldn't load team ratings"
            message={loadError}
            onRetry={() => {
              setLoadError(null);
              setLoading(true);
              void loadData();
            }}
          />
        </View>
      ) : !params.teamId ? (
        <View style={[styles.content, formColumn, { alignItems: 'center', justifyContent: 'center', flex: 1 }]}>
          <Ionicons name="shield-checkmark-outline" size={48} color={colors.accent} style={{ marginBottom: 12 }} />
          <Text style={{ fontSize: 18, fontWeight: 'bold', color: colors.text, textAlign: 'center', marginBottom: 8 }}>
            Team Sportsmanship & Rating
          </Text>
          <Text style={{ color: colors.textSecondary, fontSize: 13, textAlign: 'center', lineHeight: 20, marginBottom: 20 }}>
            Every match on Nepal Sport League allows opposing captains and players to rate their opponent for fairness, teamwork, and punctuality.
          </Text>
          <Button
            label="Rate a Played Match"
            variant="primary"
            size="md"
            onPress={() => navigation.navigate('MyMatches')}
          />
        </View>
      ) : (
        <ScrollView contentContainerStyle={[styles.content, formColumn]} showsVerticalScrollIndicator={false}>
          {/* Main Average Rating Card */}
          <View style={styles.scoreCard}>
            <Avatar name={team?.name || 'Team'} size="lg" />
            <Text style={styles.avgScore}>{avgStars ? avgStars : '—'}</Text>
            <View style={styles.starsRow}>
              {[1, 2, 3, 4, 5].map((s) => (
                <Ionicons
                  key={s}
                  name={avgStars && s <= Math.round(Number(avgStars)) ? 'star' : 'star-outline'}
                  size={20}
                  color={colors.accent}
                />
              ))}
            </View>
            <Text style={styles.totalRatings}>
              {stats?.r_count ? `Based on ${stats.r_count} match reviews` : 'No ratings recorded yet'}
            </Text>
          </View>

          {/* Performance Stats */}
          {stats && (
            <View style={styles.statsGrid}>
              <View style={styles.statBox}>
                <Text style={styles.statVal}>{stats.played}</Text>
                <Text style={styles.statLbl}>Played</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={[styles.statVal, { color: colors.success }]}>{stats.won}</Text>
                <Text style={styles.statLbl}>Wins</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={[styles.statVal, { color: colors.textSecondary }]}>{stats.draw}</Text>
                <Text style={styles.statLbl}>Draws</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={[styles.statVal, { color: colors.danger }]}>{stats.lost}</Text>
                <Text style={styles.statLbl}>Losses</Text>
              </View>
            </View>
          )}

          {/* Reviews List */}
          <Text style={styles.sectionTitle}>Recent Match Reviews</Text>
          {reviews.length > 0 ? (
            reviews.map((r) => (
              <Card key={r.id} style={styles.reviewCard}>
                <View style={styles.reviewHead}>
                  <Text style={styles.reviewAuthor}>
                    {r.profiles?.display_name || 'Opponent Captain'}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 2 }}>
                    {[1, 2, 3, 4, 5].map((st) => (
                      <Ionicons
                        key={st}
                        name={st <= r.stars ? 'star' : 'star-outline'}
                        size={14}
                        color={colors.accent}
                      />
                    ))}
                  </View>
                </View>
                {r.comment ? (
                  <Text style={styles.reviewComment}>{r.comment}</Text>
                ) : (
                  <Text style={[styles.reviewComment, { fontStyle: 'italic', color: colors.textMuted }]}>
                    No written comment provided.
                  </Text>
                )}
              </Card>
            ))
          ) : (
            <EmptyState
              emoji="⭐"
              title="No match reviews yet"
              subtitle="Completed matches with verified opponents will appear here."
            />
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

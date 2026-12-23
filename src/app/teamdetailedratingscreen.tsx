import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  RefreshControl,
} from 'react-native';
import { useLocalSearchParams, useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { useNetworkStatus } from '@/hooks/use-network-status';
import { formColumn } from '@/lib/responsive';
import { useTheme } from '@/theme/theme-context';
import { control } from '@/theme/colors';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { getImageUrl } from '@/lib/storage';
import { cachedRpc } from '@/lib/queries';
import { queryWithCache, invalidateCache } from '@/lib/query-cache';
import {
  Card,
  Avatar,
  Chip,
  EmptyState,
  Button,
  ErrorState,
  IconButton,
  StatusPill,
  Pill,
  Screen,
  ScreenHeader,
  type StatusTone,
} from '@/components/ui';
import { ListSkeleton } from '@/components/shimmer';
import { useLanguage } from '@/lib/i18n';
import { skillLabel } from '@/lib/skill-label';

type TeamData = {
  id: string;
  name: string;
  home_area?: string | null;
  skill?: string | null;
  logo_path?: string | null;
  logo_url?: string | null;
};

type TeamStats = {
  played: number;
  won: number;
  lost: number;
  draw: number;
  r_count: number;
  r_sum: number;
  rating_avg?: number | null;
  sportsmanship_avg?: number | null;
  punctuality_avg?: number | null;
  skill_avg?: number | null;
  reliability_pct?: number | null;
};

type RatingReview = {
  id: string;
  stars: number;
  comment?: string | null;
  created_at: string;
  profiles?: { display_name: string } | null;
};

type TeamChoice = { id: string; name: string; subtitle?: string };

/** Short freshness window — balances 2G data saving with review freshness. */
const RATINGS_TTL_MS = 20_000;

/**
 * Cache keys for the per-team table reads (teams / team_stats / team_ratings are
 * direct selects, not RPCs, so `queryWithCache` wraps them). The `search_teams`
 * and `list_my_teams` reads go through `cachedRpc`.
 */
const teamProfileCacheKey = (teamId: string) => `team:profile:${teamId}`;
const teamStatsCacheKey = (teamId: string) => `team:rating-stats:${teamId}`;
const teamReviewsCacheKey = (teamId: string) => `team:reviews:${teamId}`;
const teamLogoCacheKey = (teamId: string) => `team:logo:${teamId}`;

/**
 * Drop the cached detailed-rating reads for a team so the next focus refetches.
 * Call this after a new review is submitted (`rate_team`) so the fresh review
 * shows immediately instead of waiting out the TTL.
 */
export function invalidateTeamRatingsCache(teamId: string): void {
  invalidateCache(teamProfileCacheKey(teamId));
  invalidateCache(teamStatsCacheKey(teamId));
  invalidateCache(teamReviewsCacheKey(teamId));
  invalidateCache(teamLogoCacheKey(teamId));
}

function ratingTone(avg: number | null): StatusTone {
  if (avg == null) return 'muted';
  if (avg >= 4.5) return 'success';
  if (avg >= 3.5) return 'info';
  if (avg >= 2.5) return 'warn';
  return 'danger';
}

function reliabilityTone(reliability: number | null | undefined): StatusTone {
  if (reliability == null) return 'muted';
  const pct = Number(reliability);
  if (pct >= 80) return 'success';
  if (pct >= 50) return 'warn';
  return 'danger';
}

export default function TeamDetailedRatingScreen() {
  const { language } = useLanguage();
  const tx = useCallback(
    (english: string, nepali: string) => (language === 'ne' ? nepali : english),
    [language],
  );
  // The ratings reads are language-independent; only labels re-render on a toggle.
  // Read `tx` through a ref inside the focus effect so switching language does not
  // force a full refetch (keeps the effect deps free of `tx`).
  const txRef = useRef(tx);
  useEffect(() => {
    txRef.current = tx;
  }, [tx]);
  const { colors, spacing, radii, fontSize, fontWeight } = useTheme();
  const navigation = useAppNavigation();
  const { isOnline } = useNetworkStatus();
  const params = useLocalSearchParams<{ teamId?: string; id?: string }>();
  const initialTeamId = params.teamId ?? params.id ?? '';

  const [selectedTeamId, setSelectedTeamId] = useState(initialTeamId);
  const [teamChoices, setTeamChoices] = useState<TeamChoice[]>([]);
  const [team, setTeam] = useState<TeamData | null>(null);
  const [stats, setStats] = useState<TeamStats | null>(null);
  const [reviews, setReviews] = useState<RatingReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const hasDataRef = useRef(false);
  // Manual refresh / retry / team-switch bypasses the short-TTL cache; a plain
  // re-focus reuses it so repeat opens are served from memory.
  const forceFreshRef = useRef(false);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        content: { padding: spacing.base, paddingBottom: spacing.xxxl },
        offline: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.sm,
          backgroundColor: colors.warningSoft,
          borderRadius: radii.md,
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.sm,
          marginBottom: spacing.md,
        },
        offlineText: { color: colors.warningAccent, fontSize: fontSize.small, fontWeight: fontWeight.semibold, flex: 1 },
        pickerRow: { gap: spacing.sm, paddingRight: spacing.base, paddingBottom: spacing.md },
        scoreCard: {
          backgroundColor: colors.surface,
          borderRadius: radii.lg,
          padding: spacing.lg,
          alignItems: 'center',
          marginBottom: spacing.base,
          borderWidth: 1,
          borderColor: colors.border,
        },
        teamSub: { color: colors.textMuted, fontSize: fontSize.caption, marginTop: spacing.xs },
        avgScore: { fontSize: fontSize.display, fontWeight: fontWeight.extrabold, color: colors.text, marginTop: spacing.sm },
        starsRow: { flexDirection: 'row', gap: spacing.xs, marginVertical: spacing.xs },
        totalRatings: { fontSize: fontSize.note, color: colors.textSecondary },
        chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md, justifyContent: 'center' },
        statsGrid: { flexDirection: 'row', gap: spacing.md, marginBottom: spacing.base },
        statBox: {
          flex: 1,
          backgroundColor: colors.surface,
          borderRadius: radii.md,
          padding: spacing.md,
          alignItems: 'center',
          borderWidth: 1,
          borderColor: colors.border,
        },
        statVal: { fontSize: fontSize.h3, fontWeight: fontWeight.bold, color: colors.text },
        statLbl: { fontSize: fontSize.caption, color: colors.textMuted, marginTop: spacing.xs },
        breakdownCard: {
          backgroundColor: colors.surface,
          borderRadius: radii.md,
          padding: spacing.md,
          marginBottom: spacing.base,
          borderWidth: 1,
          borderColor: colors.border,
          gap: spacing.md,
        },
        breakdownRow: { gap: spacing.xs },
        breakdownHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
        breakdownTitle: { color: colors.text, fontWeight: fontWeight.bold, fontSize: fontSize.small },
        breakdownLbl: { fontSize: fontSize.small, color: colors.textSecondary, fontWeight: fontWeight.semibold },
        breakdownVal: { fontSize: fontSize.small, color: colors.text, fontWeight: fontWeight.bold },
        barTrack: {
          height: spacing.xs + 2,
          borderRadius: radii.pill,
          backgroundColor: colors.surfaceAlt,
          overflow: 'hidden',
        },
        barFill: { height: '100%', borderRadius: radii.pill, backgroundColor: colors.accent },
        sectionTitle: {
          fontSize: fontSize.h3,
          fontWeight: fontWeight.bold,
          color: colors.text,
          marginTop: spacing.sm,
          marginBottom: spacing.md,
        },
        reviewCard: {
          backgroundColor: colors.surface,
          borderRadius: radii.md,
          padding: spacing.md,
          marginBottom: spacing.sm,
          borderWidth: 1,
          borderColor: colors.border,
        },
        reviewHead: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: spacing.xs,
        },
        reviewAuthor: { fontSize: fontSize.note, fontWeight: fontWeight.semibold, color: colors.text },
        reviewStars: { flexDirection: 'row', gap: spacing.xs },
        reviewDate: { fontSize: fontSize.caption, color: colors.textMuted, marginTop: spacing.sm },
        reviewComment: { fontSize: fontSize.note, color: colors.textSecondary, lineHeight: 18 },
        actionRow: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.md, flexWrap: 'wrap' },
        emptyTitle: { fontSize: fontSize.h3, fontWeight: fontWeight.bold, color: colors.text, textAlign: 'center', marginBottom: spacing.sm },
        emptyBody: { color: colors.textSecondary, fontSize: fontSize.note, textAlign: 'center', lineHeight: 20, marginBottom: spacing.lg },
      }),
    [colors, spacing, radii, fontSize, fontWeight],
  );

  const requestReload = useCallback(() => {
    forceFreshRef.current = true;
    setReloadKey((value) => value + 1);
  }, []);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    requestReload();
  }, [requestReload]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setLoading((prev) => (hasDataRef.current ? prev : true));
      void reloadKey;
      const forceFresh = forceFreshRef.current;
      forceFreshRef.current = false;
      setLoadError(null);

      if (!isSupabaseConfigured) {
        setLoading(false);
        setRefreshing(false);
        return () => {
          active = false;
        };
      }

      void (async () => {
        try {
          let targetId = selectedTeamId || initialTeamId;
          const choices: TeamChoice[] = [];

          const { data: authData } = await supabase.auth.getUser();
          if (!active) return;
          if (authData.user) {
            const myTeamsRes = await cachedRpc<{ team_id: string; name: string; home_area?: string | null }[]>(
              'list_my_teams',
              undefined,
              RATINGS_TTL_MS,
              undefined,
              forceFresh,
            );
            if (!myTeamsRes.error && myTeamsRes.data) {
              for (const row of myTeamsRes.data) {
                choices.push({ id: row.team_id, name: row.name, subtitle: row.home_area ?? txRef.current('My team', 'मेरो टोली') });
              }
            }
          }
          if (!targetId && choices[0]) {
            targetId = choices[0].id;
          }
          if (!targetId || choices.length === 0) {
            const publicRes = await cachedRpc<{ id: string; name: string; home_area?: string | null }[]>(
              'search_teams',
              { p_sort: 'top', p_limit: 8, p_offset: 0 },
              RATINGS_TTL_MS,
              undefined,
              forceFresh,
            );
            if (!publicRes.error && publicRes.data) {
              for (const row of publicRes.data) {
                if (!choices.some((c) => c.id === row.id)) {
                    choices.push({ id: row.id, name: row.name, subtitle: row.home_area ?? txRef.current('Top team', 'शीर्ष टोली') });
                }
              }
            }
            if (!targetId && choices[0]) {
              targetId = choices[0].id;
            }
          }

          if (!active) return;
          setTeamChoices(choices);
          if (targetId && targetId !== selectedTeamId) {
            setSelectedTeamId(targetId);
          }

          if (!targetId) {
            setTeam(null);
            setStats(null);
            setReviews([]);
            hasDataRef.current = false;
            return;
          }

          const profileKey = teamProfileCacheKey(targetId);
          const statsKey = teamStatsCacheKey(targetId);
          const reviewsKey = teamReviewsCacheKey(targetId);
          const logoKey = teamLogoCacheKey(targetId);
          if (forceFresh) {
            invalidateCache(profileKey);
            invalidateCache(statsKey);
            invalidateCache(reviewsKey);
            invalidateCache(logoKey);
          }

          const [tData, sData, rData] = await Promise.all([
            queryWithCache<TeamData | null>(
              profileKey,
              async () => {
                const res = await supabase
                  .from('teams')
                  .select('id, name, home_area, skill, logo_path')
                  .eq('id', targetId)
                  .maybeSingle();
                if (res.error) throw res.error;
                return (res.data as TeamData | null) ?? null;
              },
              { ttlMs: RATINGS_TTL_MS },
            ),
            queryWithCache<TeamStats | null>(
              statsKey,
              async () => {
                const res = await supabase
                  .from('team_stats')
                  .select('played, won, lost, draw, r_count, r_sum, rating_avg, sportsmanship_avg, punctuality_avg, skill_avg, reliability_pct')
                  .eq('team_id', targetId)
                  .maybeSingle();
                if (res.error) throw res.error;
                return (res.data as TeamStats | null) ?? null;
              },
              { ttlMs: RATINGS_TTL_MS },
            ),
            queryWithCache<RatingReview[]>(
              reviewsKey,
              async () => {
                const res = await supabase
                  .from('team_ratings')
                  .select('id, stars, comment, created_at, profiles(display_name)')
                  .eq('team_id', targetId)
                  .order('created_at', { ascending: false })
                  .limit(20);
                if (res.error) throw res.error;
                return (res.data as unknown as RatingReview[]) ?? [];
              },
              { ttlMs: RATINGS_TTL_MS },
            ),
          ]);
          if (!active) return;

          let logoUrl: string | null = null;
          if (tData?.logo_path) {
            const path = tData.logo_path;
            logoUrl = await queryWithCache<string | null>(
              logoKey,
              () => getImageUrl('team-logos', path).catch(() => null),
              { ttlMs: RATINGS_TTL_MS },
            );
          }
          if (!active) return;

          setTeam(tData ? { ...tData, logo_url: logoUrl } : null);
          setStats(sData ?? null);
          setReviews(rData ?? []);
          hasDataRef.current = tData !== null;
          setLoadError(null);
        } catch (err) {
          if (active) setLoadError(friendlyError(err));
        } finally {
          if (active) {
            setLoading(false);
            setRefreshing(false);
          }
        }
      })();

      return () => {
        active = false;
      };
    }, [initialTeamId, selectedTeamId, reloadKey]),
  );

  const avgStars =
    stats && stats.rating_avg != null
      ? Number(stats.rating_avg).toFixed(1)
      : stats && stats.r_count > 0
        ? (stats.r_sum / stats.r_count).toFixed(1)
        : null;

  const avgStarsNum = avgStars ? Number(avgStars) : null;

  const breakdownRows = useMemo(() => {
    if (!stats) return [];
    const items: { label: string; value: number; max: number; formatted: string }[] = [];
    if (stats.sportsmanship_avg != null) {
      const v = Number(stats.sportsmanship_avg);
      items.push({ label: tx('Sportsmanship', 'खेल भावना'), value: v, max: 5, formatted: `${v.toFixed(1)} / 5` });
    }
    if (stats.punctuality_avg != null) {
      const v = Number(stats.punctuality_avg);
      items.push({ label: tx('Punctuality', 'समयबद्धता'), value: v, max: 5, formatted: `${v.toFixed(1)} / 5` });
    }
    if (stats.skill_avg != null) {
      const v = Number(stats.skill_avg);
      items.push({ label: tx('Match Skill', 'खेली प्रतिभा'), value: v, max: 5, formatted: `${v.toFixed(1)} / 5` });
    }
    if (stats.reliability_pct != null) {
      const v = Number(stats.reliability_pct);
      items.push({ label: tx('Reliability', 'विश्वसनीयता'), value: v, max: 100, formatted: `${Math.round(v)}%` });
    }
    return items;
  }, [stats, tx]);

  return (
    <Screen
      scroll={false}
      contentStyle={{ flex: 1 }}
      header={
        <ScreenHeader
          title={team ? `${team.name} ${tx('Ratings', 'मूल्याङ्कन')}` : tx('Team Ratings', 'टोली मूल्याङ्कन')}
          left={
            <IconButton
              icon="chevron-back"
              accessibilityLabel={tx('Go back', 'पछाडि')}
              onPress={navigation.goBack}
            />
          }
          right={
            <IconButton
              icon="refresh"
              accessibilityLabel={tx('Refresh ratings', 'मूल्याङ्कन रिफ्रेस गर्नुहोस्')}
              onPress={requestReload}
              disabled={refreshing}
            />
          }
        />
      }
    >
      {loading ? (
        <ListSkeleton rows={4} />
      ) : loadError ? (
        <View style={[styles.content, formColumn, { justifyContent: 'center', flex: 1 }]}>
          <ErrorState
            title={tx("Couldn't load team ratings", 'टोली मूल्याङ्कन लोड गर्न सकिएन')}
            message={loadError}
            retryLabel={tx('Try again', 'फेरि प्रयास गर्नुहोस्')}
            onRetry={requestReload}
          />
        </View>
      ) : !team ? (
        <View style={[styles.content, formColumn, { alignItems: 'center', justifyContent: 'center', flex: 1 }]}>
          <Ionicons name="shield-checkmark-outline" size={spacing.huge} color={colors.accent} style={{ marginBottom: spacing.md }} />
          <Text style={styles.emptyTitle}>{tx('Team Sportsmanship & Rating', 'टोली खेल भावना र मूल्याङ्कन')}</Text>
          <Text style={styles.emptyBody}>
            {tx('Every match on Nepal Sport League allows opposing captains and players to rate their opponent for fairness, teamwork, and punctuality.', 'नेपाल स्पोर्ट लिगमा हरेक खेलमा प्रतिद्वन्द्वी कप्तान र खेलाडीहरूले न्याय, टोली भावना र समयबद्धताका लागि आफ्ना प्रतिद्वन्द्वीलाई मूल्याङ्कन गर्न सक्छन्।')}
          </Text>
          <Button
            label={tx('Rate a Played Match', 'खेलेको खेल मूल्याङ्कन गर्नुहोस्')}
            variant="primary"
            size="md"
            onPress={() => navigation.navigate('MyMatches')}
          />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.content, formColumn]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />
          }
        >
          {!isOnline && (team !== null || reviews.length > 0) ? (
            <View style={styles.offline} accessibilityRole="alert">
              <Ionicons name="cloud-offline-outline" size={control.iconMd} color={colors.warningAccent} />
              <Text style={styles.offlineText}>
                {tx('Offline — showing cached ratings.', 'अफलाइन — भण्डारित मूल्याङ्कन देखाइँदैछ।')}
              </Text>
            </View>
          ) : null}

          {teamChoices.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pickerRow}>
              {teamChoices.map((choice) => {
                const active = choice.id === team.id;
                return (
                  <Chip
                    key={choice.id}
                    label={choice.name}
                    selected={active}
                    onPress={() => {
                      if (choice.id !== selectedTeamId) {
                        setSelectedTeamId(choice.id);
                        requestReload();
                      }
                    }}
                  />
                );
              })}
            </ScrollView>
          ) : null}

          <View style={styles.scoreCard}>
            <Avatar name={team.name} imageUrl={team.logo_url} size="lg" />
            {(team.home_area || team.skill) ? (
              <Text style={styles.teamSub}>
                {[team.home_area, skillLabel(team.skill, language)].filter(Boolean).join(' · ')}
              </Text>
            ) : null}
            <Text style={styles.avgScore}>{avgStars ? avgStars : '—'}</Text>
            <View
              style={styles.starsRow}
              accessibilityRole="text"
              accessibilityLabel={
                avgStarsNum != null
                  ? tx(`${avgStars} out of 5 stars`, `५ मध्ये ${avgStars} तारा`)
                  : tx('No rating yet', 'अझै मूल्याङ्कन छैन')
              }
            >
              {[1, 2, 3, 4, 5].map((s) => (
                <Ionicons
                  key={s}
                  name={avgStarsNum != null && s <= Math.round(avgStarsNum) ? 'star' : 'star-outline'}
                  size={control.iconMd}
                  color={colors.accent}
                />
              ))}
            </View>
            <Text style={styles.totalRatings}>
              {stats?.r_count ? tx(`Based on ${stats.r_count} match review${stats.r_count === 1 ? '' : 's'}`, `${stats.r_count} खेल समीक्षाको आधारमा`) : tx('No ratings recorded yet', 'अहिलेसम्म कुनै मूल्याङ्कन छैन')}
            </Text>
            <View style={styles.chipsRow} accessibilityRole="summary">
              <StatusPill
                label={`${tx('Rated', 'मूल्याङ्कित')} ${avgStars ? `${avgStars} ★` : '—'}`}
                tone={ratingTone(avgStarsNum)}
                icon="star"
              />
              {stats?.reliability_pct != null ? (
                <StatusPill
                  label={`${tx('Reliability', 'विश्वसनीयता')} ${Math.round(Number(stats.reliability_pct))}%`}
                  tone={reliabilityTone(stats.reliability_pct)}
                  icon="shield-checkmark-outline"
                />
              ) : null}
            </View>
            <View style={styles.actionRow}>
              <Button
                label={tx('View Profile', 'प्रोफाइल हेर्नुहोस्')}
                variant="outline"
                size="sm"
                onPress={() => navigation.navigate('TeamProfileDetail', { id: team.id })}
              />
              <Button
                label={tx('Rate a Match', 'खेल मूल्याङ्कन गर्नुहोस्')}
                variant="primary"
                size="sm"
                onPress={() => navigation.navigate('MyMatches')}
              />
            </View>
          </View>

          {stats ? (
            <View style={styles.statsGrid} accessibilityRole="summary">
              <View style={styles.statBox}>
                <Text style={styles.statVal}>{stats.played}</Text>
                <Text style={styles.statLbl}>{tx('Played', 'खेलेको')}</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={[styles.statVal, { color: colors.success }]}>{stats.won}</Text>
                <Text style={styles.statLbl}>{tx('Wins', 'जित')}</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={[styles.statVal, { color: colors.textSecondary }]}>{stats.draw}</Text>
                <Text style={styles.statLbl}>{tx('Draws', 'बराबरी')}</Text>
              </View>
              <View style={styles.statBox}>
                <Text style={[styles.statVal, { color: colors.danger }]}>{stats.lost}</Text>
                <Text style={styles.statLbl}>{tx('Losses', 'हार')}</Text>
              </View>
            </View>
          ) : null}

          {breakdownRows.length > 0 ? (
            <View style={styles.breakdownCard}>
              <View style={styles.breakdownHead}>
                <Text style={styles.breakdownTitle}>{tx('Rating Breakdown', 'मूल्याङ्कन विवरण')}</Text>
                <Pill label={tx('Verified Matches', 'प्रमाणित खेल')} variant="info" />
              </View>
              {breakdownRows.map((item) => {
                const pct = Math.max(0, Math.min(100, Math.round((item.value / item.max) * 100)));
                return (
                  <View key={item.label} style={styles.breakdownRow}>
                    <View style={styles.breakdownHead}>
                      <Text style={styles.breakdownLbl}>{item.label}</Text>
                      <Text style={styles.breakdownVal}>{item.formatted}</Text>
                    </View>
                    <View
                      style={styles.barTrack}
                      accessibilityRole="progressbar"
                      accessibilityLabel={`${item.label}: ${item.formatted}`}
                    >
                      <View style={[styles.barFill, { width: `${pct}%` }]} />
                    </View>
                  </View>
                );
              })}
            </View>
          ) : null}

          <Text style={styles.sectionTitle}>{tx('Recent Match Reviews', 'भरखरैका खेल समीक्षा')}</Text>
          {reviews.length > 0 ? (
            reviews.map((r) => (
              <Card key={r.id} style={styles.reviewCard}>
                <View style={styles.reviewHead}>
                  <Text style={styles.reviewAuthor}>
                    {r.profiles?.display_name || tx('Opponent Captain', 'प्रतिद्वन्द्वी कप्तान')}
                  </Text>
                  <View
                    style={styles.reviewStars}
                    accessibilityRole="text"
                    accessibilityLabel={tx(`${r.stars} out of 5 stars`, `५ मध्ये ${r.stars} तारा`)}
                  >
                    {[1, 2, 3, 4, 5].map((st) => (
                      <Ionicons
                        key={st}
                        name={st <= r.stars ? 'star' : 'star-outline'}
                        size={control.iconSm}
                        color={colors.accent}
                      />
                    ))}
                  </View>
                </View>
                {r.comment ? (
                  <Text style={styles.reviewComment}>{r.comment}</Text>
                ) : (
                  <Text style={[styles.reviewComment, { fontStyle: 'italic', color: colors.textMuted }]}>
                    {tx('No written comment provided.', 'कुनै लेखित टिप्पणी छैन।')}
                  </Text>
                )}
                <Text style={styles.reviewDate}>{new Date(r.created_at).toLocaleDateString()}</Text>
              </Card>
            ))
          ) : (
            <EmptyState
              emoji="⭐"
              title={tx('No match reviews yet', 'अहिलेसम्म खेल समीक्षा छैन')}
              subtitle={tx('Completed matches with verified opponents will appear here.', 'प्रमाणित प्रतिद्वन्द्वीसँग पूरा भएका खेलहरू यहाँ देखिनेछन्।')}
            />
          )}
        </ScrollView>
      )}
    </Screen>
  );
}

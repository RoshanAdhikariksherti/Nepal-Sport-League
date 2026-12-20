import React, { useState, useMemo, useCallback } from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ScrollView,
  RefreshControl,
} from 'react-native';
import { useLocalSearchParams, useFocusEffect } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { formColumn } from '@/lib/responsive';
import { commonStyles } from '@/theme/styles';
import { useThemeColors } from '@/theme/theme-context';
import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import { friendlyError } from '@/lib/errors';
import { getImageUrl } from '@/lib/storage';
import { Card, Avatar, EmptyState, Button, ErrorState, Pill, Screen, ScreenHeader } from '@/components/ui';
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

export default function TeamDetailedRatingScreen() {
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
  const colors = useThemeColors();
  const navigation = useAppNavigation();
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
        title: { fontSize: 18, fontWeight: 'bold', color: colors.text, flex: 1, textAlign: 'center' },
        content: { padding: 16, paddingBottom: 40 },
        pickerRow: { gap: 8, paddingBottom: 14 },
        pickerChip: {
          backgroundColor: colors.surface,
          borderRadius: 16,
          paddingHorizontal: 12,
          paddingVertical: 7,
          borderWidth: 1,
          borderColor: colors.border,
        },
        pickerChipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
        pickerText: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },
        pickerTextActive: { color: colors.onPrimary, fontWeight: '700' },
        scoreCard: {
          backgroundColor: colors.surface,
          borderRadius: 14,
          padding: 20,
          alignItems: 'center',
          marginBottom: 14,
          borderWidth: 1,
          borderColor: colors.border,
        },
        teamSub: { color: colors.textMuted, fontSize: 12, marginTop: 4 },
        avgScore: { fontSize: 44, fontWeight: '900', color: colors.text, marginTop: 8 },
        starsRow: { flexDirection: 'row', gap: 4, marginVertical: 8 },
        totalRatings: { fontSize: 13, color: colors.textSecondary },
        statsGrid: {
          flexDirection: 'row',
          gap: 10,
          marginBottom: 14,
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
        breakdownCard: {
          backgroundColor: colors.surface,
          borderRadius: 12,
          padding: 14,
          marginBottom: 14,
          borderWidth: 1,
          borderColor: colors.border,
          gap: 10,
        },
        breakdownRow: { gap: 4 },
        breakdownHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
        breakdownLbl: { fontSize: 12.5, color: colors.textSecondary, fontWeight: '600' },
        breakdownVal: { fontSize: 12.5, color: colors.text, fontWeight: '700' },
        barTrack: {
          height: 6,
          borderRadius: 999,
          backgroundColor: colors.surfaceAlt,
          overflow: 'hidden',
        },
        barFill: { height: '100%', borderRadius: 999, backgroundColor: colors.accent },
        sectionTitle: {
          fontSize: 15,
          fontWeight: 'bold',
          color: colors.text,
          marginTop: 8,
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
        reviewDate: { fontSize: 11, color: colors.textMuted, marginTop: 6 },
        reviewComment: { fontSize: 13, color: colors.textSecondary, lineHeight: 18 },
        actionRow: { flexDirection: 'row', gap: 10, marginTop: 12, flexWrap: 'wrap' },
      }),
    [colors],
  );

  const loadData = useCallback(async (isActive: () => boolean = () => true) => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      let targetId = selectedTeamId || initialTeamId;
      const choices: TeamChoice[] = [];

      const { data: authData } = await supabase.auth.getUser();
      if (authData.user) {
        const myTeamsRes = await supabase.rpc('list_my_teams');
        if (!myTeamsRes.error && myTeamsRes.data) {
          for (const row of myTeamsRes.data as { team_id: string; name: string; home_area?: string | null }[]) {
            choices.push({ id: row.team_id, name: row.name, subtitle: row.home_area ?? tx('My team', 'मेरो टोली') });
          }
        }
      }
      if (!targetId && choices[0]) {
        targetId = choices[0].id;
      }
      if (!targetId || choices.length === 0) {
        const publicRes = await supabase.rpc('search_teams', { p_sort: 'top', p_limit: 8, p_offset: 0 });
        if (!publicRes.error && publicRes.data) {
          for (const row of publicRes.data as { id: string; name: string; home_area?: string | null }[]) {
            if (!choices.some((c) => c.id === row.id)) {
              choices.push({ id: row.id, name: row.name, subtitle: row.home_area ?? tx('Top team', 'शीर्ष टोली') });
            }
          }
        }
        if (!targetId && choices[0]) {
          targetId = choices[0].id;
        }
      }

      if (!isActive()) return;
      setTeamChoices(choices);
      if (targetId && targetId !== selectedTeamId) {
        setSelectedTeamId(targetId);
      }

      if (!targetId) {
        setTeam(null);
        setStats(null);
        setReviews([]);
        return;
      }

      const [tRes, sRes, rRes] = await Promise.all([
        supabase.from('teams').select('id, name, home_area, skill, logo_path').eq('id', targetId).maybeSingle(),
        supabase
          .from('team_stats')
          .select('played, won, lost, draw, r_count, r_sum, rating_avg, sportsmanship_avg, punctuality_avg, skill_avg, reliability_pct')
          .eq('team_id', targetId)
          .maybeSingle(),
        supabase
          .from('team_ratings')
          .select('id, stars, comment, created_at, profiles(display_name)')
          .eq('team_id', targetId)
          .order('created_at', { ascending: false })
          .limit(20),
      ]);

      const firstError = tRes.error ?? sRes.error ?? rRes.error;
      if (firstError) throw firstError;

      const tData = tRes.data as TeamData | null;
      const logoUrl = tData?.logo_path
        ? await getImageUrl('team-logos', tData.logo_path).catch(() => null)
        : null;
      if (!isActive()) return;
      setTeam(tData ? { ...tData, logo_url: logoUrl } : null);
      setStats((sRes.data as TeamStats | null) ?? null);
      setReviews((rRes.data as unknown as RatingReview[]) || []);
      setLoadError(null);
    } catch (err) {
      setLoadError(friendlyError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [initialTeamId, selectedTeamId]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void loadData(() => active);
      return () => {
        active = false;
      };
    }, [loadData]),
  );

  const avgStars =
    stats && stats.rating_avg != null
      ? Number(stats.rating_avg).toFixed(1)
      : stats && stats.r_count > 0
        ? (stats.r_sum / stats.r_count).toFixed(1)
        : null;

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
  }, [stats, language]);

  return (
    <Screen
      scroll={false}
      contentStyle={{ flex: 1 }}
      header={
        <ScreenHeader
          title={team ? `${team.name} ${tx('Ratings', 'मूल्याङ्कन')}` : tx('Team Ratings', 'टोली मूल्याङ्कन')}
          left={
            <Button
              iconOnly
              variant="ghost"
              icon="chevron-back"
              accessibilityLabel={tx('Go back', 'पछाडि')}
              onPress={navigation.goBack}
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
            onRetry={() => {
              setLoadError(null);
              setLoading(true);
              void loadData();
            }}
          />
        </View>
      ) : !team ? (
        <View style={[styles.content, formColumn, { alignItems: 'center', justifyContent: 'center', flex: 1 }]}>
          <Ionicons name="shield-checkmark-outline" size={48} color={colors.accent} style={{ marginBottom: 12 }} />
          <Text style={{ fontSize: 18, fontWeight: 'bold', color: colors.text, textAlign: 'center', marginBottom: 8 }}>
            {tx('Team Sportsmanship & Rating', 'टोली खेल भावना र मूल्याङ्कन')}
          </Text>
          <Text style={{ color: colors.textSecondary, fontSize: 13, textAlign: 'center', lineHeight: 20, marginBottom: 20 }}>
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
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                void loadData();
              }}
              tintColor={colors.accent}
            />
          }
        >
          {teamChoices.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pickerRow}>
              {teamChoices.map((choice) => {
                const active = choice.id === team.id;
                return (
                  <TouchableOpacity
                    key={choice.id}
                    style={[styles.pickerChip, active && styles.pickerChipActive]}
                    onPress={() => {
                      if (choice.id !== selectedTeamId) {
                        setLoading(true);
                        setSelectedTeamId(choice.id);
                      }
                    }}
                  >
                    <Text style={[styles.pickerText, active && styles.pickerTextActive]}>{choice.name}</Text>
                  </TouchableOpacity>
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
              {stats?.r_count ? tx(`Based on ${stats.r_count} match review${stats.r_count === 1 ? '' : 's'}`, `${stats.r_count} खेल समीक्षाको आधारमा`) : tx('No ratings recorded yet', 'अहिलेसम्म कुनै मूल्याङ्कन छैन')}
            </Text>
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
            <View style={styles.statsGrid}>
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
                <Text style={{ color: colors.text, fontWeight: '700', fontSize: 13.5 }}>{tx('Rating Breakdown', 'मूल्याङ्कन विवरण')}</Text>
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
                    <View style={styles.barTrack}>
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

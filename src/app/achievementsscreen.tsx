import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, TouchableOpacity, ScrollView, RefreshControl } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { supabase } from '@/lib/supabase';
import { getImageUrl } from '@/lib/storage';
import { useThemeColors } from '@/theme/theme-context';
import { Screen, Avatar, Segmented, Pill } from '@/components/ui';
import Ionicons from '@expo/vector-icons/Ionicons';
import { friendlyError } from '@/lib/errors';
import { getMyBadgesRpc, evaluateMyBadgesRpc, type ReferralBadge } from '@/lib/rpc';

type ProfileShape = {
  display_name: string;
  avatar_path: string | null;
  area: string | null;
  stats?: {
    matches_played?: number | null;
    wins?: number | null;
    rating_avg?: number | null;
    r_count?: number | null;
    reliability_pct?: number | null;
  } | null;
  teams?: { team_id: string; name: string; role: string }[];
};

type Badge = {
  key: string;
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  desc: string;
  unlocked: boolean;
};

const FILTERS = [
  { label: 'All', value: 'all' },
  { label: 'Unlocked', value: 'unlocked' },
  { label: 'Locked', value: 'locked' },
];

export default function AchievementsScreen() {
  const colors = useThemeColors();
  const router = useRouter();

  const styles = useMemo(() => StyleSheet.create({
    header: { paddingHorizontal: 16, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    headerTitle: { color: colors.text, fontSize: 18, fontWeight: 'bold' },
    container: { paddingHorizontal: 16, paddingBottom: 32 },
    head: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 14, marginBottom: 14 },
    headName: { color: colors.text, fontSize: 16, fontWeight: '800' },
    headMeta: { color: colors.textMuted, fontSize: 12, marginTop: 3 },
    progress: { marginBottom: 14 },
    grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10 },
    badgeCard: { width: '48%', backgroundColor: colors.surface, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 14, alignItems: 'center', minHeight: 132 },
    badgeCardLocked: { opacity: 0.55, borderStyle: 'dashed' },
    badgeIcon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primaryLight, alignItems: 'center', justifyContent: 'center', marginBottom: 9 },
    badgeIconLocked: { backgroundColor: colors.surfaceMuted },
    badgeTitle: { color: colors.text, fontSize: 13, fontWeight: '800', textAlign: 'center' },
    badgeDesc: { color: colors.textMuted, fontSize: 11, textAlign: 'center', marginTop: 4, lineHeight: 15.5 },
    badgeState: { marginTop: 8 },
    loadingState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 60 },
    loadingText: { color: colors.textMuted, fontSize: 14, marginTop: 12 },
    errorState: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40, gap: 12 },
    errorText: { color: colors.danger, fontSize: 14, textAlign: 'center' },
    retryBtn: { backgroundColor: colors.accent, paddingHorizontal: 20, paddingVertical: 10, borderRadius: 8, marginTop: 8 },
    retryBtnText: { color: colors.onPrimary, fontWeight: 'bold', fontSize: 14 },
  }), [colors]);

  const [profile, setProfile] = useState<ProfileShape | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState('all');
  const [referralBadges, setReferralBadges] = useState<ReferralBadge[]>([]);

  const loadProfile = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) {
        throw new Error('Please sign in to view achievements');
      }

      const { data, error: rpcError } = await supabase.rpc('get_player_profile', { p_user_id: auth.user.id });

      if (rpcError) throw rpcError;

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

      // Referral badge milestones (server-computed, idempotent evaluation).
      try {
        await evaluateMyBadgesRpc();
        const { data: badgeData } = await getMyBadgesRpc();
        if (badgeData?.badges) {
          setReferralBadges(badgeData.badges);
        }
      } catch {
        // Badge surfaces are optional enhancements — never block achievements.
      }
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadProfile();
    }, [loadProfile]),
  );

  const stats = profile?.stats ?? {};
  const teams = profile?.teams ?? [];
  const isCaptain = teams.some((team) => team.role === 'admin' || team.role === 'captain' || team.role === 'vice_captain');
  const rating = Number(stats.rating_avg ?? 0);
  const rCount = Number(stats.r_count ?? 0);

  const badges: Badge[] = [
    { key: 'debut', icon: 'football-outline', title: 'Debut', desc: 'Play your first match', unlocked: Number(stats.matches_played ?? 0) >= 1 },
    { key: 'winner', icon: 'trophy-outline', title: 'Winner', desc: 'Win a match with your team', unlocked: Number(stats.wins ?? 0) >= 1 },
    { key: 'streak', icon: 'flame-outline', title: 'Winning ways', desc: 'Win 5 matches', unlocked: Number(stats.wins ?? 0) >= 5 },
    { key: 'favorite', icon: 'star-outline', title: 'Fan favourite', desc: 'Hold a 4.0+ rating', unlocked: rating >= 4 && rCount > 0 },
    { key: 'reliable', icon: 'time-outline', title: 'Dependable', desc: 'Reach 90% reliability', unlocked: Number(stats.reliability_pct ?? 0) >= 90 },
    { key: 'captain', icon: 'shield-outline', title: 'Leader', desc: 'Team admin or vice-captain', unlocked: isCaptain },
    { key: 'squad', icon: 'people-outline', title: 'Squad player', desc: 'Join a team', unlocked: teams.length >= 1 },
    { key: 'mvp', icon: 'sparkles-outline', title: 'MVP', desc: '4.5+ rating from 5+ ratings', unlocked: rating >= 4.5 && rCount >= 5 },
    ...referralBadges.map((rb) => ({
      key: `ref_${rb.key}`,
      icon: rb.icon as Badge['icon'],
      title: rb.title,
      desc: rb.description,
      unlocked: rb.unlocked,
    })),
  ];

  const unlockedCount = badges.filter((badge) => badge.unlocked).length;
  const visible = badges.filter((badge) =>
    filter === 'all' ? true : filter === 'unlocked' ? badge.unlocked : !badge.unlocked,
  );

  const header = (
    <View style={styles.header}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => router.back()}>
        <Ionicons name="chevron-back" size={24} color={colors.accent} />
      </TouchableOpacity>
      <Text style={styles.headerTitle}>Achievements</Text>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Refresh achievements" onPress={() => void loadProfile(true)}>
        <Ionicons name="refresh" size={20} color={colors.accent} />
      </TouchableOpacity>
    </View>
  );

  if (loading) {
    return (
      <Screen header={header}>
        <View style={styles.loadingState}>
          <ActivityIndicator size="large" color={colors.accent} />
          <Text style={styles.loadingText}>Loading achievements...</Text>
        </View>
      </Screen>
    );
  }

  if (error) {
    return (
      <Screen header={header}>
        <View style={styles.errorState}>
          <Ionicons name="alert-circle-outline" size={56} color={colors.danger} />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity 
            style={styles.retryBtn} 
            onPress={() => void loadProfile()}
            accessibilityRole="button"
            accessibilityLabel="Retry loading achievements"
          >
            <Text style={styles.retryBtnText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      </Screen>
    );
  }

  return (
    <Screen header={header}>
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void loadProfile(true)} tintColor={colors.accent} />
        }
      >

        <View style={styles.head}>
          <Avatar name={profile?.display_name ?? 'Player'} imageUrl={avatarUrl} size="md" />
          <View style={{ flex: 1 }}>
            <Text style={styles.headName} numberOfLines={1}>{profile?.display_name ?? 'Player'}</Text>
            <Text style={styles.headMeta} numberOfLines={1}>
              {profile?.area ?? 'Nepal'} · {Number(stats.matches_played ?? 0)} matches played
            </Text>
          </View>
          <Pill label={`${unlockedCount}/${badges.length}`} variant="success" />
        </View>

        <View style={styles.progress}>
          <Segmented options={FILTERS} value={filter} onChange={setFilter} />
        </View>

        <View style={styles.grid}>
          {visible.map((badge) => (
            <View
              key={badge.key}
              style={[styles.badgeCard, !badge.unlocked && styles.badgeCardLocked]}
            >
              <View style={[styles.badgeIcon, !badge.unlocked && styles.badgeIconLocked]}>
                <Ionicons
                  name={badge.unlocked ? badge.icon : 'lock-closed-outline'}
                  size={21}
                  color={badge.unlocked ? colors.primary : colors.textMuted}
                />
              </View>
              <Text style={styles.badgeTitle}>{badge.title}</Text>
              <Text style={styles.badgeDesc}>{badge.desc}</Text>
              <View style={styles.badgeState}>
                <Pill
                  label={badge.unlocked ? 'Unlocked' : 'Locked'}
                  variant={badge.unlocked ? 'success' : 'muted'}
                />
              </View>
            </View>
          ))}
        </View>
      </ScrollView>
    </Screen>
  );
}

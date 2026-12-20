import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, RefreshControl } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { getImageUrl } from '@/lib/storage';
import { useThemeColors } from '@/theme/theme-context';
import { Button, EmptyState, ErrorState, Screen, ScreenHeader, Avatar, Segmented, Pill } from '@/components/ui';
import { ListSkeleton } from '@/components/shimmer';
import Ionicons from '@expo/vector-icons/Ionicons';
import { friendlyError } from '@/lib/errors';
import { useAppNavigation } from '@/hooks/use-app-navigation';
import { getMyBadgesRpc, evaluateMyBadgesRpc, type ReferralBadge } from '@/lib/rpc';
import { useLanguage } from '@/lib/i18n';

type ProfileShape = {
  display_name: string;
  avatar_path: string | null;
  area: string | null;
  stats?: {
    matches_played?: number | null;
  } | null;
};

type Badge = {
  key: string;
  icon: string;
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
  const navigation = useAppNavigation();
  const { language } = useLanguage();
  const tx = (english: string, nepali: string) => (language === 'ne' ? nepali : english);
  const filterOptions = FILTERS.map((f) => ({
    ...f,
    label: f.value === 'all' ? tx('All', 'सबै') : f.value === 'unlocked' ? tx('Unlocked', 'खुलेको') : tx('Locked', 'बन्द'),
  }));

  const styles = useMemo(() => StyleSheet.create({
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
  }), [colors]);

  const [profile, setProfile] = useState<ProfileShape | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState('all');
  const [badges, setBadges] = useState<Badge[]>([]);

  const load = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError(null);

    if (!isSupabaseConfigured) {
      setError(tx('Achievements are temporarily unavailable.', 'उपलब्धिहरू अस्थायी रूपमा अनुपलब्ध छन्।'));
      setLoading(false);
      setRefreshing(false);
      return;
    }

    try {
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) {
        throw new Error(tx('Please sign in to view achievements', 'उपलब्धिहरू हेर्न कृपया साइन इन गर्नुहोस्'));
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

      // Badges are fully server-driven: evaluate milestones, then read the catalog.
      await evaluateMyBadgesRpc();
      const { data: badgeData, error: badgeError } = await getMyBadgesRpc();
      if (badgeError) throw badgeError;
      const serverBadges: ReferralBadge[] = badgeData?.badges ?? [];
      setBadges(
        serverBadges.map((rb) => ({
          key: rb.key,
          icon: rb.icon,
          title: rb.title,
          desc: rb.description,
          unlocked: rb.unlocked,
        })),
      );
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const unlockedCount = badges.filter((badge) => badge.unlocked).length;
  const visible = badges.filter((badge) =>
    filter === 'all' ? true : filter === 'unlocked' ? badge.unlocked : !badge.unlocked,
  );

  const header = (
    <ScreenHeader
      title={tx('Achievements', 'उपलब्धिहरू')}
      left={
        <Button
          iconOnly
          variant="ghost"
          icon="chevron-back"
          accessibilityLabel="Go back"
          onPress={navigation.goBack}
        />
      }
      right={
        <Button
          iconOnly
          variant="ghost"
          icon="refresh"
          accessibilityLabel="Refresh achievements"
          onPress={() => void load(true)}
        />
      }
    />
  );

  if (loading) {
    return (
      <Screen header={header}>
        <ListSkeleton rows={4} />
      </Screen>
    );
  }

  if (error) {
    return (
      <Screen header={header}>
        <ErrorState title={tx("Couldn't load achievements", 'उपलब्धिहरू लोड गर्न सकिएन')} message={error} retryLabel={tx('Try Again', 'फेरि प्रयास गर्नुहोस्')} onRetry={() => void load()} />
      </Screen>
    );
  }

  return (
    <Screen header={header}>
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={colors.accent} />
        }
      >
        <View style={styles.head}>
          <Avatar name={profile?.display_name ?? tx('Player', 'खेलाडी')} imageUrl={avatarUrl} size="md" />
          <View style={{ flex: 1 }}>
            <Text style={styles.headName} numberOfLines={1}>{profile?.display_name ?? tx('Player', 'खेलाडी')}</Text>
            <Text style={styles.headMeta} numberOfLines={1}>
              {profile?.area ?? tx('Nepal', 'नेपाल')} · {Number(profile?.stats?.matches_played ?? 0)} {tx('matches played', 'म्याच खेलिएको')}
            </Text>
          </View>
          <Pill label={`${unlockedCount}/${badges.length}`} variant="success" />
        </View>

        <View style={styles.progress}>
          <Segmented options={filterOptions} value={filter} onChange={setFilter} />
        </View>

        {badges.length === 0 ? (
          <EmptyState
            emoji="🏅"
            title={tx('No badges yet', 'अहिलेसम्म कुनै ब्याज छैन')}
            subtitle={tx('Play matches, win games and invite teammates to unlock achievements.', 'म्याच खेल्नुहोस्, खेल जित्नुहोस् र टिममेटहरूलाई निमन्त्रणा गरेर उपलब्धिहरू खोल्नुहोस्।')}
          />
        ) : (
          <View style={styles.grid}>
            {visible.map((badge) => (
              <View
                key={badge.key}
                style={[styles.badgeCard, !badge.unlocked && styles.badgeCardLocked]}
              >
                <View style={[styles.badgeIcon, !badge.unlocked && styles.badgeIconLocked]}>
                  <Ionicons
                    name={badge.unlocked ? (badge.icon as any) : 'lock-closed-outline'}
                    size={21}
                    color={badge.unlocked ? colors.primary : colors.textMuted}
                  />
                </View>
                <Text style={styles.badgeTitle}>{badge.title}</Text>
                <Text style={styles.badgeDesc}>{badge.desc}</Text>
                <View style={styles.badgeState}>
                  <Pill
                    label={badge.unlocked ? tx('Unlocked', 'खुलेको') : tx('Locked', 'बन्द')}
                    variant={badge.unlocked ? 'success' : 'muted'}
                  />
                </View>
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}

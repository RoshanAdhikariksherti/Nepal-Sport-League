import React, { memo, useCallback, useMemo, useState } from 'react';
import { View, Text, StyleSheet, FlatList, RefreshControl } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { getImageUrl } from '@/lib/storage';
import { cachedRpc } from '@/lib/queries';
import { listPerfProps } from '@/lib/list-perf';
import { useThemeColors } from '@/theme/theme-context';
import { control, fontSize, fontWeight, radii, spacing, type ThemeColors } from '@/theme/colors';
import { useResponsive, screenColumn } from '@/lib/responsive';
import { useNetworkStatus } from '@/hooks/use-network-status';
import {
  Avatar,
  EmptyState,
  ErrorState,
  IconButton,
  Pill,
  Screen,
  ScreenHeader,
  Segmented,
  StatusPill,
} from '@/components/ui';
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

/** Badge grid keeps the established 2-up layout on phones; scales up on wide screens. */
const BADGE_GRID_MIN_COLUMNS = 2;

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: { paddingHorizontal: spacing.base, paddingBottom: spacing.xxl },
    head: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      backgroundColor: colors.surface,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing.md,
      marginBottom: spacing.md,
    },
    headName: { color: colors.text, fontSize: fontSize.h3, fontWeight: fontWeight.extrabold },
    headMeta: { color: colors.textMuted, fontSize: fontSize.small, marginTop: spacing.xs },
    progress: { marginBottom: spacing.md },
    columnWrapper: { gap: spacing.md },
    badgeSpacer: { flex: 1, marginBottom: spacing.md },
    badgeCard: {
      flex: 1,
      minWidth: 0,
      marginBottom: spacing.md,
      backgroundColor: colors.surface,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: colors.border,
      padding: spacing.md,
      alignItems: 'center',
      minHeight: 132,
    },
    badgeCardLocked: { opacity: 0.55, borderStyle: 'dashed' },
    badgeIcon: {
      width: control.touchTargetMin,
      height: control.touchTargetMin,
      borderRadius: control.touchTargetMin / 2,
      backgroundColor: colors.primaryLight,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: spacing.sm,
    },
    badgeIconLocked: { backgroundColor: colors.surfaceMuted },
    badgeTitle: { color: colors.text, fontSize: fontSize.note, fontWeight: fontWeight.extrabold, textAlign: 'center' },
    badgeDesc: { color: colors.textMuted, fontSize: fontSize.caption, textAlign: 'center', marginTop: spacing.xs },
    badgeState: { marginTop: spacing.sm },
    offlineBar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.base,
      paddingVertical: spacing.sm,
      backgroundColor: colors.warningSoft,
    },
    offlineText: { flex: 1, color: colors.warning, fontSize: fontSize.small, fontWeight: fontWeight.semibold },
  });
}

type RowStyles = ReturnType<typeof makeStyles>;

type BadgeCardProps = {
  badge: Badge;
  styles: RowStyles;
  colors: ThemeColors;
  tx: (english: string, nepali: string) => string;
};

/**
 * Memoized badge card. Stable props (theme colors, styles, tx) let React.memo skip
 * re-rendering every badge when the filter changes or an unrelated re-render fires.
 * Locked/unlocked state is surfaced both visually (StatusPill) and to screen readers
 * (accessibilityLabel on the card).
 */
const BadgeCard = memo(function BadgeCard({ badge, styles, colors, tx }: BadgeCardProps) {
  const stateLabel = badge.unlocked ? tx('Unlocked', 'खुलेको') : tx('Locked', 'बन्द');
  const iconName = (badge.unlocked ? badge.icon : 'lock-closed-outline') as keyof typeof Ionicons.glyphMap;
  return (
    <View
      style={[styles.badgeCard, !badge.unlocked && styles.badgeCardLocked]}
      accessibilityLabel={`${badge.title}. ${badge.desc}. ${stateLabel}`}
    >
      <View style={[styles.badgeIcon, !badge.unlocked && styles.badgeIconLocked]}>
        <Ionicons name={iconName} size={21} color={badge.unlocked ? colors.primary : colors.textMuted} />
      </View>
      <Text style={styles.badgeTitle}>{badge.title}</Text>
      <Text style={styles.badgeDesc}>{badge.desc}</Text>
      <View style={styles.badgeState}>
        <StatusPill label={stateLabel} tone={badge.unlocked ? 'success' : 'muted'} />
      </View>
    </View>
  );
});

export default function AchievementsScreen() {
  const colors = useThemeColors();
  const navigation = useAppNavigation();
  const { columns } = useResponsive();
  const { isOnline } = useNetworkStatus();
  const { language } = useLanguage();
  const tx = useCallback(
    (english: string, nepali: string) => (language === 'ne' ? nepali : english),
    [language],
  );
  const numColumns = Math.max(BADGE_GRID_MIN_COLUMNS, columns);
  const filterOptions = useMemo(
    () =>
      FILTERS.map((f) => ({
        ...f,
        label:
          f.value === 'all'
            ? tx('All', 'सबै')
            : f.value === 'unlocked'
              ? tx('Unlocked', 'खुलेको')
              : tx('Locked', 'बन्द'),
      })),
    [tx],
  );

  const styles = useMemo(() => makeStyles(colors), [colors]);

  const [profile, setProfile] = useState<ProfileShape | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState('all');
  const [badges, setBadges] = useState<Badge[]>([]);

  const load = useCallback(
    async (isRefresh = false) => {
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
        const userId = auth.user?.id;
        if (!userId) {
          throw new Error(tx('Please sign in to view achievements', 'उपलब्धिहरू हेर्न कृपया साइन इन गर्नुहोस्'));
        }

        // Profile is an independent repeatable read (cache within TTL, force-fresh on
        // manual refresh). Badges are fully server-driven: re-evaluate milestones, then
        // read the catalog fresh — the read follows a state-changing evaluate, so it must
        // not be served from cache. The two run in parallel to avoid a request waterfall.
        const [profileData, badgeData] = await Promise.all([
          cachedRpc<ProfileShape>('get_player_profile', { p_user_id: userId }, undefined, undefined, isRefresh).then(
            ({ data, error: profileError }) => {
              if (profileError) throw profileError;
              return data;
            },
          ),
          (async () => {
            // Best-effort milestone re-evaluation. `get_my_badges` is the display
            // source of truth, so a failing `evaluate_my_badges` must NOT blank the
            // screen or trigger a dev redbox overlay.
            const { error: evalError } = await evaluateMyBadgesRpc();
            if (evalError && __DEV__) {
              const pg = evalError as Error & { code?: string; details?: string; hint?: string };
              console.warn('[achievements] evaluate_my_badges failed', {
                message: pg.message,
                code: pg.code,
                details: pg.details,
                hint: pg.hint,
              });
            }
            const { data, error: badgeError } = await getMyBadgesRpc();
            if (badgeError) throw badgeError;
            return data;
          })(),
        ]);

        if (profileData && typeof profileData === 'object') {
          const nextProfile = profileData as ProfileShape;
          setProfile(nextProfile);
          if (nextProfile.avatar_path) {
            const url = await getImageUrl('avatars', nextProfile.avatar_path).catch(() => null);
            setAvatarUrl(url);
          } else {
            setAvatarUrl(null);
          }
        }

        const serverBadges: ReferralBadge[] = Array.isArray(badgeData?.badges) ? badgeData.badges : [];
        setBadges(
          serverBadges.map((rb) => ({
            key: rb.key,
            icon: rb.icon,
            title: rb.title,
            desc: rb.description,
            unlocked: Boolean(rb.unlocked),
          })),
        );
      } catch (err) {
        setError(friendlyError(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [tx],
  );

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const unlockedCount = badges.filter((badge) => badge.unlocked).length;
  const visible = useMemo(
    () =>
      badges.filter((badge) =>
        filter === 'all' ? true : filter === 'unlocked' ? badge.unlocked : !badge.unlocked,
      ),
    [badges, filter],
  );

  type GridItem = Badge | { key: string; spacer: true };
  const gridData = useMemo<GridItem[]>(() => {
    if (numColumns <= 1 || visible.length === 0) return visible;
    const remainder = visible.length % numColumns;
    if (remainder === 0) return visible;
    const spacers: GridItem[] = Array.from({ length: numColumns - remainder }, (_, idx) => ({
      key: `__badge_spacer_${idx}`,
      spacer: true,
    }));
    return [...visible, ...spacers];
  }, [visible, numColumns]);

  const renderItem = useCallback(
    ({ item }: { item: GridItem }) =>
      'spacer' in item ? (
        <View style={styles.badgeSpacer} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />
      ) : (
        <BadgeCard badge={item} styles={styles} colors={colors} tx={tx} />
      ),
    [styles, colors, tx],
  );

  const keyExtractor = useCallback((item: GridItem) => item.key, []);
  const onRefresh = useCallback(() => void load(true), [load]);

  const listHeader = useMemo(
    () => (
      <>
        <View style={styles.head}>
          <Avatar name={profile?.display_name ?? tx('Player', 'खेलाडी')} imageUrl={avatarUrl} size="md" />
          <View style={{ flex: 1 }}>
            <Text style={styles.headName} numberOfLines={1}>
              {profile?.display_name ?? tx('Player', 'खेलाडी')}
            </Text>
            <Text style={styles.headMeta} numberOfLines={2}>
              {profile?.area ?? tx('Nepal', 'नेपाल')} · {Number(profile?.stats?.matches_played ?? 0)}{' '}
              {tx('matches played', 'म्याच खेलिएको')}
            </Text>
          </View>
          <Pill label={`${unlockedCount}/${badges.length}`} variant="success" />
        </View>

        <View style={styles.progress}>
          <Segmented options={filterOptions} value={filter} onChange={setFilter} />
        </View>
      </>
    ),
    [styles, tx, profile, avatarUrl, unlockedCount, badges.length, filterOptions, filter],
  );

  const listEmpty = useMemo(() => {
    if (badges.length > 0 && filter === 'unlocked') {
      return (
        <EmptyState
          emoji="🔒"
          title={tx('No unlocked badges yet', 'अहिलेसम्म कुनै ब्याज खुलेको छैन')}
          subtitle={tx(
            'Play matches, win games and invite teammates to unlock your first badge.',
            'पहिलो ब्याज खोल्न म्याच खेल्नुहोस्, खेल जित्नुहोस् र टिममेटहरूलाई निमन्त्रणा गर्नुहोस्।',
          )}
        />
      );
    }
    if (badges.length > 0 && filter === 'locked') {
      return (
        <EmptyState
          emoji="🏆"
          title={tx('All badges unlocked!', 'सबै ब्याज खुलिसके!')}
          subtitle={tx('Great job — you have earned every available badge.', 'उत्कृष्ट काम — तपाईंले सबै उपलब्ध ब्याज जित्नुभएको छ।')}
        />
      );
    }
    return (
      <EmptyState
        emoji="🏅"
        title={tx('No badges yet', 'अहिलेसम्म कुनै ब्याज छैन')}
        subtitle={tx(
          'Play matches, win games and invite teammates to unlock achievements.',
          'म्याच खेल्नुहोस्, खेल जित्नुहोस् र टिममेटहरूलाई निमन्त्रणा गरेर उपलब्धिहरू खोल्नुहोस्।',
        )}
      />
    );
  }, [badges.length, filter, tx]);

  const header = (
    <ScreenHeader
      title={tx('Achievements', 'उपलब्धिहरू')}
      left={<IconButton icon="chevron-back" accessibilityLabel={tx('Go back', 'पछाडि')} onPress={navigation.goBack} />}
      right={
        <IconButton
          icon="refresh"
          accessibilityLabel={tx('Refresh achievements', 'उपलब्धिहरू ताजा गर्नुहोस्')}
          onPress={onRefresh}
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
        <ErrorState
          title={tx("Couldn't load achievements", 'उपलब्धिहरू लोड गर्न सकिएन')}
          message={error}
          retryLabel={tx('Try Again', 'फेरि प्रयास गर्नुहोस्')}
          onRetry={() => void load()}
        />
      </Screen>
    );
  }

  return (
    <Screen header={header} scroll={false}>
      {!isOnline && badges.length > 0 ? (
        <View style={styles.offlineBar} accessibilityRole="alert">
          <Ionicons name="cloud-offline-outline" size={control.iconSm} color={colors.warning} />
          <Text style={styles.offlineText}>
            {tx('Offline — showing cached achievements.', 'अफलाइन — भण्डारित उपलब्धिहरू देखाइँदैछ।')}
          </Text>
        </View>
      ) : null}
      <FlatList
        key={`badges-${numColumns}`}
        data={gridData}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        numColumns={numColumns}
        extraData={filter}
        contentContainerStyle={[styles.container, screenColumn]}
        columnWrapperStyle={numColumns > 1 ? styles.columnWrapper : undefined}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.accent} />}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={visible.length === 0 ? listEmpty : null}
        {...listPerfProps}
      />
    </Screen>
  );
}

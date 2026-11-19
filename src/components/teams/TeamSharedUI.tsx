import React from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTheme } from '@/theme/theme-context';
import { radii, spacing } from '@/theme/colors';
import { CachedImage } from '@/components/ui';
import { getCategoryLabel, type TeamGenderCategory } from '@/lib/team-category';
import { teamRoleLabel } from '@/lib/team-roles';

export type TeamBadgeSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

const BADGE_SIZES: Record<TeamBadgeSize, { size: number; fontSize: number; iconSize: number }> = {
  xs: { size: 28, fontSize: 11, iconSize: 14 },
  sm: { size: 36, fontSize: 13, iconSize: 18 },
  md: { size: 48, fontSize: 17, iconSize: 24 },
  lg: { size: 64, fontSize: 22, iconSize: 32 },
  xl: { size: 84, fontSize: 28, iconSize: 42 },
};

export type TeamBadgeProps = {
  name: string;
  logoUrl?: string | null;
  size?: TeamBadgeSize;
  style?: StyleProp<ViewStyle>;
  sportIcon?: string;
  isCaptain?: boolean;
};

export function TeamBadge({
  name,
  logoUrl,
  size = 'md',
  style,
  sportIcon,
  isCaptain,
}: TeamBadgeProps) {
  const { colors } = useTheme();
  const config = BADGE_SIZES[size];
  const initials = (name || 'Team')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  return (
    <View style={[{ position: 'relative' }, style]}>
      <View
        style={[
          styles.badgeBase,
          {
            width: config.size,
            height: config.size,
            borderRadius: config.size / 2,
            backgroundColor: colors.surfaceAlt,
            borderColor: colors.border,
            borderWidth: 1.5,
          },
        ]}
      >
        {logoUrl ? (
          <CachedImage
            source={logoUrl}
            style={{
              width: config.size - 3,
              height: config.size - 3,
              borderRadius: (config.size - 3) / 2,
            }}
          />
        ) : (
          <Text style={[styles.badgeText, { color: colors.accent, fontSize: config.fontSize }]}>
            {initials}
          </Text>
        )}
      </View>
      {isCaptain && size !== 'xs' ? (
        <View
          style={[
            styles.badgeDecorator,
            {
              backgroundColor: colors.primary,
              borderColor: colors.background,
              right: -2,
              bottom: -2,
            },
          ]}
        >
          <Ionicons name="shield-checkmark" size={10} color={colors.textInverse ?? '#fff'} />
        </View>
      ) : sportIcon && size !== 'xs' ? (
        <View
          style={[
            styles.badgeDecorator,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              right: -2,
              bottom: -2,
            },
          ]}
        >
          <Ionicons name={sportIcon as any} size={10} color={colors.accent} />
        </View>
      ) : null}
    </View>
  );
}

export function DivisionPill({
  category,
  style,
}: {
  category: TeamGenderCategory | null | undefined;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  if (!category) return null;

  const isWomen = category === 'women';
  const isMen = category === 'men';
  const bg = isWomen ? '#ec489920' : isMen ? '#3b82f620' : '#10b98120';
  const text = isWomen ? '#ec4899' : isMen ? '#3b82f6' : '#10b981';
  const icon = isWomen ? 'female' : isMen ? 'male' : 'people';

  return (
    <View style={[styles.pill, { backgroundColor: bg, borderColor: text + '40' }, style]}>
      <Ionicons name={icon as any} size={11} color={text} style={{ marginRight: 4 }} />
      <Text style={[styles.pillText, { color: text }]}>{getCategoryLabel(category)}</Text>
    </View>
  );
}

export function RolePill({
  role,
  style,
}: {
  role: string | null | undefined;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const normalized = (role ?? 'player').toLowerCase();
  const isAdmin = normalized === 'admin' || normalized === 'captain';
  const isVC = normalized === 'vice_captain';

  const bg = isAdmin ? colors.accentSoft : isVC ? colors.infoSoft : colors.surfaceAlt;
  const fg = isAdmin ? colors.accent : isVC ? colors.info : colors.textSecondary;
  const icon = isAdmin ? 'shield' : isVC ? 'star-outline' : 'person-outline';

  return (
    <View style={[styles.pill, { backgroundColor: bg, borderColor: colors.border }, style]}>
      <Ionicons name={icon} size={11} color={fg} style={{ marginRight: 4 }} />
      <Text style={[styles.pillText, { color: fg }]}>{teamRoleLabel(normalized)}</Text>
    </View>
  );
}

export function TeamMetaPill({
  icon,
  label,
  color,
  style,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  color?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const tint = color ?? colors.textMuted;

  return (
    <View style={[styles.metaPill, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }, style]}>
      <Ionicons name={icon} size={12} color={tint} style={{ marginRight: 4 }} />
      <Text style={[styles.metaPillText, { color: colors.textSecondary }]}>{label}</Text>
    </View>
  );
}

export function TeamsScreenHeader({
  title,
  subtitle,
  onBack,
  actions,
}: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  actions?: React.ReactNode;
}) {
  const { colors } = useTheme();

  return (
    <View style={[styles.headerContainer, { borderBottomColor: colors.divider }]}>
      <View style={styles.headerLeft}>
        {onBack ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={onBack}
            style={[styles.headerIconBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="chevron-back" size={20} color={colors.text} />
          </TouchableOpacity>
        ) : null}
        <View style={styles.headerTitleWrap}>
          <Text style={[styles.headerTitle, { color: colors.text }]} numberOfLines={1}>
            {title}
          </Text>
          {subtitle ? (
            <Text style={[styles.headerSub, { color: colors.textMuted }]} numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>
      {actions ? <View style={styles.headerRight}>{actions}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  badgeBase: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  badgeText: {
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  badgeDecorator: {
    position: 'absolute',
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.pill,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },
  pillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  metaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radii.sm,
    borderWidth: 1,
  },
  metaPillText: {
    fontSize: 11,
    fontWeight: '600',
  },
  headerContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.base,
    paddingVertical: 12,
    borderBottomWidth: 1,
  },
  headerLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  headerIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  headerTitleWrap: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  headerSub: {
    fontSize: 11,
    marginTop: 1,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
});

import { Pressable, StyleSheet, Text, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';

import { Skeleton as ShimmerGroup, SkeletonBlock } from '@/components/shimmer';
import { useTheme } from '@/theme/theme-context';

type EmptyStateProps = {
  emoji?: string;
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
};

/**
 * Empty state matching the demo's `.empty-state`. Use when a list or query
 * returns no results.
 */
export function EmptyState({ emoji = '🔎', title, subtitle, actions, style }: EmptyStateProps) {
  const { colors } = useTheme();

  return (
    <View style={[styles.empty, style]}>
      <View style={[styles.emojiBadge, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
        <Text style={{ fontSize: 30 }}>{emoji}</Text>
      </View>
      <Text style={{ color: colors.text, fontSize: 16, fontWeight: '700', marginBottom: 7, textAlign: 'center' }}>{title}</Text>
      {subtitle ? (
        <Text style={{ color: colors.textSecondary, fontSize: 13, lineHeight: 19, textAlign: 'center', maxWidth: 360 }}>{subtitle}</Text>
      ) : null}
      {actions ? <View style={{ flexDirection: 'row', gap: 8, marginTop: 16, justifyContent: 'center', flexWrap: 'wrap' }}>{actions}</View> : null}
    </View>
  );
}

type ErrorStateProps = {
  title?: string;
  message: string;
  retryLabel?: string;
  onRetry?: () => void;
  style?: StyleProp<ViewStyle>;
};

/**
 * Error state matching the demo's `.error-state`. Use when a query fails.
 */
export function ErrorState({ title = 'Something went wrong', message, retryLabel = 'Try again', onRetry, style }: ErrorStateProps) {
  const { colors, radii } = useTheme();

  return (
    <View
      style={[
        styles.error,
        {
          borderColor: colors.dangerBorder ?? colors.danger,
          backgroundColor: colors.dangerSoft,
          borderRadius: radii.lg,
        },
        style,
      ]}
    >
      <Text style={{ fontSize: 30, marginBottom: 8 }}>📡</Text>
      <Text style={{ color: colors.text, fontSize: 16, fontWeight: '700', marginBottom: 6, textAlign: 'center' }}>{title}</Text>
      <Text style={{ color: colors.textSecondary, fontSize: 13, lineHeight: 19, marginBottom: 16, textAlign: 'center', maxWidth: 360 }}>{message}</Text>
      {onRetry ? (
        <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center' }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={retryLabel}
            onPress={onRetry}
            style={({ pressed }) => [
              styles.retryBtn,
              { backgroundColor: colors.primary, borderRadius: radii.md },
              pressed && { opacity: 0.85 },
            ]}
          >
            <Text style={{ color: colors.onPrimary, fontSize: 13, fontWeight: '700' }}>{retryLabel}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

type SkeletonProps = {
  lines?: number;
  variant?: 'line' | 'card' | 'circle';
  width?: number | string;
  height?: number | string;
  style?: StyleProp<ViewStyle>;
};

/**
 * Skeleton loader with synchronized gradient shimmer animation.
 */
export function Skeleton({ lines = 1, variant = 'line', width, height, style }: SkeletonProps) {
  const { radii } = useTheme();

  if (variant === 'circle') {
    const size = typeof height === 'number' ? height : 40;
    return (
      <SkeletonBlock
        width={typeof width === 'number' ? width : size}
        height={size}
        radius={size / 2}
        style={style}
      />
    );
  }

  if (variant === 'card') {
    return (
      <SkeletonBlock
        width={(width as DimensionValue | undefined) ?? '100%'}
        height={typeof height === 'number' ? height : 74}
        radius={radii.md}
        style={style}
      />
    );
  }

  // lines variant
  return (
    <ShimmerGroup style={[styles.linesWrap, style]}>
      {Array.from({ length: lines }).map((_, i) => (
        <SkeletonBlock
          key={i}
          height={typeof height === 'number' ? height : 12}
          radius={radii.sm}
          width={(width as DimensionValue | undefined) ?? (lines > 1 && i === lines - 1 ? '68%' : '100%')}
          style={styles.skeletonLine}
        />
      ))}
    </ShimmerGroup>
  );
}

const styles = StyleSheet.create({
  empty: { padding: 32, alignItems: 'center', justifyContent: 'center' },
  emojiBadge: {
    width: 68,
    height: 68,
    borderRadius: 34,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  error: { padding: 24, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  retryBtn: { paddingVertical: 10, paddingHorizontal: 18 },
  skeleton: {},
  skeletonLine: { marginBottom: 8 },
  skeletonCard: {},
  skeletonCircle: {},
  linesWrap: {},
});

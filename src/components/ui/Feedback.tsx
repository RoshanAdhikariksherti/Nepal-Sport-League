import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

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
      <Text style={{ fontSize: 40, marginBottom: 12 }}>{emoji}</Text>
      <Text style={{ color: colors.text, fontSize: 16, fontWeight: '700', marginBottom: 7 }}>{title}</Text>
      {subtitle ? (
        <Text style={{ color: colors.textSecondary, fontSize: 12.5, textAlign: 'center', maxWidth: 460 }}>{subtitle}</Text>
      ) : null}
      {actions ? <View style={{ flexDirection: 'row', gap: 8, marginTop: 16, justifyContent: 'center' }}>{actions}</View> : null}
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
          borderColor: colors.danger,
          backgroundColor: colors.dangerSoft,
          borderRadius: radii.lg,
        },
        style,
      ]}
    >
      <Text style={{ fontSize: 32, marginBottom: 8 }}>📡</Text>
      <Text style={{ color: colors.text, fontSize: 16, fontWeight: '700', marginBottom: 8 }}>{title}</Text>
      <Text style={{ color: colors.textSecondary, fontSize: 12.5, marginBottom: 16 }}>{message}</Text>
      {onRetry ? (
        <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center' }}>
          <Pressable
            onPress={onRetry}
            style={({ pressed }) => [
              styles.retryBtn,
              { backgroundColor: colors.primary, borderRadius: radii.md },
              pressed && { opacity: 0.85 },
            ]}
          >
            <Text style={{ color: colors.onPrimary, fontSize: 12.5, fontWeight: '700' }}>{retryLabel}</Text>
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
 * Skeleton loader matching the demo's `.skeleton` with shimmer animation.
 */
export function Skeleton({ lines = 1, variant = 'line', width, height, style }: SkeletonProps) {
  const { colors, radii } = useTheme();

  if (variant === 'circle') {
    const size = typeof height === 'number' ? height : 40;
    return (
      <View
        style={[
          styles.skeleton,
          styles.skeletonCircle,
          {
            backgroundColor: colors.surface3 ?? colors.surfaceMuted,
            width: typeof width === 'number' ? width : size,
            height: size,
            borderRadius: size / 2,
          },
          style,
        ]}
      />
    );
  }

  if (variant === 'card') {
    return (
      <View
        style={[
          styles.skeleton,
          styles.skeletonCard,
          {
            backgroundColor: colors.surface3 ?? colors.surfaceMuted,
            borderRadius: radii.md,
            height: typeof height === 'number' ? height : 74,
          },
          style,
        ]}
      />
    );
  }

  // lines variant
  return (
    <View style={[styles.linesWrap, style]}>
      {Array.from({ length: lines }).map((_, i) => (
        <View
          key={i}
          style={[
            styles.skeleton,
            styles.skeletonLine,
            {
              backgroundColor: colors.surface3 ?? colors.surfaceMuted,
              height: typeof height === 'number' ? height : 12,
              borderRadius: radii.sm,
              width: typeof width === 'number' ? width : '100%',
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { textAlign: 'center', padding: 32, alignItems: 'center' },
  error: { textAlign: 'center', padding: 24, borderWidth: 1 },
  retryBtn: { paddingVertical: 10, paddingHorizontal: 16 },
  skeleton: {},
  skeletonLine: { marginBottom: 8 },
  skeletonCard: {},
  skeletonCircle: {},
  linesWrap: {},
});

import React, { useEffect, useState } from 'react';
import { Animated, Platform, StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import { radii, shadows } from '@/theme/colors';
import { useThemeColors } from '@/theme/theme-context';

type BlockProps = {
  width?: DimensionValue;
  height: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
};

export function SkeletonBlock({ width = '100%', height, radius = radii.sm, style }: BlockProps) {
  const colors = useThemeColors();
  return <View style={[{ width, height, borderRadius: radius, backgroundColor: colors.surfaceAlt }, shadows.md, style]} />;
}

export function Skeleton({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const [opacity] = useState(() => new Animated.Value(0.45));
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.95, duration: 650, useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(opacity, { toValue: 0.45, duration: 650, useNativeDriver: Platform.OS !== 'web' }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);
  return <Animated.View style={[{ opacity }, style]}>{children}</Animated.View>;
}

export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  const colors = useThemeColors();
  return (
    <Skeleton style={styles.list}>
      {Array.from({ length: rows }, (_, index) => (
        <View key={index} style={[styles.row, { backgroundColor: colors.surface }]}>
          <SkeletonBlock width={44} height={44} radius={22} />
          <View style={styles.rowCopy}>
            <SkeletonBlock width="65%" height={13} />
            <SkeletonBlock width="40%" height={10} style={{ marginTop: 8 }} />
          </View>
          <SkeletonBlock width={16} height={16} radius={8} />
        </View>
      ))}
    </Skeleton>
  );
}

export function ProfileSkeleton() {
  const colors = useThemeColors();
  return (
    <Skeleton style={styles.profile}>
      <View style={styles.profileHeader}>
        <SkeletonBlock width={88} height={88} radius={44} />
        <SkeletonBlock width="55%" height={18} style={{ marginTop: 14 }} />
        <SkeletonBlock width="35%" height={12} style={{ marginTop: 10 }} />
      </View>
      {Array.from({ length: 2 }, (_, index) => (
        <View key={index} style={[styles.card, { backgroundColor: colors.surface }]}>
          <SkeletonBlock width="50%" height={14} />
          <SkeletonBlock width="85%" height={11} style={{ marginTop: 10 }} />
          <SkeletonBlock width="70%" height={11} style={{ marginTop: 6 }} />
        </View>
      ))}
    </Skeleton>
  );
}

export function FormSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <Skeleton style={styles.form}>
      {Array.from({ length: rows }, (_, index) => (
        <View key={index}>
          <SkeletonBlock width="30%" height={11} />
          <SkeletonBlock width="100%" height={42} style={{ marginTop: 8, marginBottom: 16 }} />
        </View>
      ))}
    </Skeleton>
  );
}

const styles = StyleSheet.create({
  list: { padding: 16, gap: 10 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: radii.md,
  },
  rowCopy: { flex: 1 },
  profile: { padding: 16, alignItems: 'stretch' },
  profileHeader: { alignItems: 'center', marginBottom: 18 },
  card: { borderRadius: radii.md, padding: 16, marginBottom: 12 },
  form: { padding: 16 },
});

import React, { useEffect, useMemo, useState } from 'react';
import {
  Animated,
  Easing,
  Platform,
  StyleSheet,
  View,
  type DimensionValue,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';

import { radii } from '@/theme/colors';
import { useTheme } from '@/theme/theme-context';

type ShimmerPalette = {
  base: string;
  highlight: string;
  surface: string;
  border: string;
};

function useShimmerPalette(): ShimmerPalette {
  const { colors, isDark } = useTheme();
  return useMemo(() => {
    if (isDark) {
      return {
        base: colors.surfaceNeutral ?? colors.surfaceAlt,
        highlight: colors.surfaceActive ?? 'rgba(255, 255, 255, 0.14)',
        surface: colors.surface,
        border: colors.borderHairline ?? colors.border,
      };
    }
    return {
      base: colors.surfaceNeutral ?? colors.surface2,
      highlight: colors.surface,
      surface: colors.surface,
      border: colors.borderHairline ?? colors.border,
    };
  }, [
    colors.surface,
    colors.surface2,
    colors.surfaceAlt,
    colors.surfaceNeutral,
    colors.surfaceActive,
    colors.border,
    colors.borderHairline,
    isDark,
  ]);
}

// Single shared animation loop per mounted tree keeps all shimmer blocks in sync
// and avoids spinning up dozens of separate timers per screen.
const ShimmerContext = React.createContext<Animated.Value | null>(null);

function useShimmerProgress(): Animated.Value {
  const shared = React.useContext(ShimmerContext);
  const [localValue] = useState(() => new Animated.Value(0));
  const value = shared ?? localValue;

  useEffect(() => {
    if (shared) return;
    const anim = Animated.loop(
      Animated.timing(value, {
        toValue: 1,
        duration: 1350,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: Platform.OS !== 'web',
      }),
    );
    anim.start();
    return () => anim.stop();
  }, [shared, value]);

  return value;
}

type BlockProps = {
  width?: DimensionValue;
  height: number;
  radius?: number;
  style?: StyleProp<ViewStyle>;
};

export function SkeletonBlock({ width = '100%', height, radius = radii.sm, style }: BlockProps) {
  const palette = useShimmerPalette();
  const progress = useShimmerProgress();
  const [measuredWidth, setMeasuredWidth] = useState(260);

  const onLayout = (event: LayoutChangeEvent) => {
    const w = event.nativeEvent.layout.width;
    if (w > 0 && Math.abs(w - measuredWidth) > 4) {
      setMeasuredWidth(w);
    }
  };

  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [-measuredWidth, measuredWidth],
  });

  return (
    <View
      onLayout={onLayout}
      style={[
        styles.block,
        {
          width,
          height,
          borderRadius: radius,
          backgroundColor: palette.base,
        },
        style,
      ]}
    >
      <Animated.View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            transform: [{ translateX }],
          },
        ]}
      >
        <LinearGradient
          colors={['transparent', palette.highlight, 'transparent']}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
    </View>
  );
}

/**
 * Container that provides a single synchronized shimmer sweep clock to all
 * nested `SkeletonBlock` instances.
 */
export function Skeleton({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const [progress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: 1350,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: Platform.OS !== 'web',
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [progress]);

  return (
    <ShimmerContext.Provider value={progress}>
      <View style={style} accessibilityLabel="Loading" accessibilityState={{ busy: true }}>
        {children}
      </View>
    </ShimmerContext.Provider>
  );
}

export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  const palette = useShimmerPalette();
  return (
    <Skeleton style={styles.list}>
      {Array.from({ length: rows }, (_, index) => (
        <View
          key={index}
          style={[
            styles.row,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <SkeletonBlock width={44} height={44} radius={22} />
          <View style={styles.rowCopy}>
            <SkeletonBlock width={index % 2 === 0 ? '68%' : '56%'} height={13} radius={6} />
            <SkeletonBlock width={index % 2 === 0 ? '42%' : '50%'} height={10} radius={5} style={{ marginTop: 8 }} />
          </View>
          <SkeletonBlock width={20} height={20} radius={10} />
        </View>
      ))}
    </Skeleton>
  );
}

export function HomeSkeleton() {
  const palette = useShimmerPalette();
  return (
    <Skeleton style={styles.page}>
      {/* Hero spotlight / next match card */}
      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border, padding: 16 }]}>
        <View style={styles.rowBetween}>
          <SkeletonBlock width={90} height={22} radius={11} />
          <SkeletonBlock width={64} height={14} radius={7} />
        </View>
        <View style={styles.matchVsRow}>
          <View style={styles.teamCol}>
            <SkeletonBlock width={48} height={48} radius={24} />
            <SkeletonBlock width={72} height={12} radius={6} style={{ marginTop: 8 }} />
          </View>
          <SkeletonBlock width={46} height={26} radius={10} />
          <View style={styles.teamCol}>
            <SkeletonBlock width={48} height={48} radius={24} />
            <SkeletonBlock width={72} height={12} radius={6} style={{ marginTop: 8 }} />
          </View>
        </View>
        <SkeletonBlock width="62%" height={11} radius={5} style={{ alignSelf: 'center', marginTop: 12 }} />
      </View>

      {/* Quick action pills */}
      <View style={styles.chipRow}>
        <SkeletonBlock width={86} height={32} radius={16} />
        <SkeletonBlock width={96} height={32} radius={16} />
        <SkeletonBlock width={78} height={32} radius={16} />
        <SkeletonBlock width={88} height={32} radius={16} />
      </View>

      {/* Section header */}
      <View style={[styles.rowBetween, { marginTop: 6, marginBottom: 10 }]}>
        <SkeletonBlock width={128} height={16} radius={6} />
        <SkeletonBlock width={52} height={12} radius={6} />
      </View>

      {/* Match / feed cards */}
      {Array.from({ length: 3 }, (_, index) => (
        <View
          key={index}
          style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}
        >
          <View style={styles.rowInline}>
            <SkeletonBlock width={42} height={42} radius={12} />
            <View style={styles.rowCopy}>
              <SkeletonBlock width={index % 2 === 0 ? '64%' : '54%'} height={14} radius={6} />
              <SkeletonBlock width="40%" height={10} radius={5} style={{ marginTop: 7 }} />
            </View>
            <SkeletonBlock width={56} height={24} radius={12} />
          </View>
          <SkeletonBlock width="100%" height={1} radius={1} style={{ marginVertical: 12, opacity: 0.5 }} />
          <View style={styles.rowBetween}>
            <SkeletonBlock width="38%" height={11} radius={5} />
            <SkeletonBlock width="24%" height={11} radius={5} />
          </View>
        </View>
      ))}
    </Skeleton>
  );
}

export function CommunityFeedSkeleton({ rows = 3 }: { rows?: number }) {
  const palette = useShimmerPalette();
  return (
    <Skeleton style={styles.list}>
      {Array.from({ length: rows }, (_, index) => (
        <View
          key={index}
          style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}
        >
          {/* Post header: avatar + name + time + badge */}
          <View style={styles.rowInline}>
            <SkeletonBlock width={40} height={40} radius={20} />
            <View style={styles.rowCopy}>
              <SkeletonBlock width="52%" height={13} radius={6} />
              <SkeletonBlock width="32%" height={10} radius={5} style={{ marginTop: 6 }} />
            </View>
            <SkeletonBlock width={54} height={22} radius={11} />
          </View>

          {/* Caption lines */}
          <SkeletonBlock width="94%" height={12} radius={6} style={{ marginTop: 14 }} />
          <SkeletonBlock width={index % 2 === 0 ? '72%' : '58%'} height={12} radius={6} style={{ marginTop: 8 }} />

          {/* Optional media banner on alternating cards */}
          {index !== 1 ? (
            <SkeletonBlock width="100%" height={168} radius={radii.md} style={{ marginTop: 12 }} />
          ) : null}

          {/* Action footer: like / comment / share */}
          <View style={styles.postFooter}>
            <SkeletonBlock width={52} height={20} radius={10} />
            <SkeletonBlock width={56} height={20} radius={10} />
            <SkeletonBlock width={48} height={20} radius={10} />
          </View>
        </View>
      ))}
    </Skeleton>
  );
}

export function ExploreSkeleton() {
  const palette = useShimmerPalette();
  return (
    <Skeleton style={styles.page}>
      {/* Horizontal filter chips */}
      <View style={styles.chipRow}>
        <SkeletonBlock width={72} height={30} radius={15} />
        <SkeletonBlock width={84} height={30} radius={15} />
        <SkeletonBlock width={92} height={30} radius={15} />
        <SkeletonBlock width={68} height={30} radius={15} />
      </View>

      {/* 2-column quick discover cards */}
      <View style={styles.gridRow}>
        <View style={[styles.gridCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <SkeletonBlock width={36} height={36} radius={10} />
          <SkeletonBlock width="70%" height={13} radius={6} style={{ marginTop: 12 }} />
          <SkeletonBlock width="48%" height={10} radius={5} style={{ marginTop: 6 }} />
        </View>
        <View style={[styles.gridCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
          <SkeletonBlock width={36} height={36} radius={10} />
          <SkeletonBlock width="64%" height={13} radius={6} style={{ marginTop: 12 }} />
          <SkeletonBlock width="52%" height={10} radius={5} style={{ marginTop: 6 }} />
        </View>
      </View>

      {/* Directory / venue cards */}
      {Array.from({ length: 3 }, (_, index) => (
        <View
          key={index}
          style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}
        >
          <View style={styles.rowInline}>
            <SkeletonBlock width={56} height={56} radius={12} />
            <View style={styles.rowCopy}>
              <SkeletonBlock width="62%" height={14} radius={6} />
              <SkeletonBlock width="44%" height={11} radius={5} style={{ marginTop: 7 }} />
              <View style={[styles.rowInline, { marginTop: 8, gap: 6 }]}>
                <SkeletonBlock width={50} height={18} radius={9} />
                <SkeletonBlock width={44} height={18} radius={9} />
              </View>
            </View>
          </View>
        </View>
      ))}
    </Skeleton>
  );
}

export function ChatsListSkeleton({ rows = 6 }: { rows?: number }) {
  const palette = useShimmerPalette();
  return (
    <Skeleton style={styles.list}>
      {Array.from({ length: rows }, (_, index) => (
        <View
          key={index}
          style={[
            styles.row,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <SkeletonBlock width={48} height={48} radius={24} />
          <View style={styles.rowCopy}>
            <View style={styles.rowBetween}>
              <SkeletonBlock width={index % 2 === 0 ? '48%' : '58%'} height={14} radius={6} />
              <SkeletonBlock width={34} height={10} radius={5} />
            </View>
            <View style={[styles.rowBetween, { marginTop: 8 }]}>
              <SkeletonBlock width={index % 3 === 0 ? '72%' : '60%'} height={11} radius={5} />
              {index < 2 ? <SkeletonBlock width={18} height={18} radius={9} /> : null}
            </View>
          </View>
        </View>
      ))}
    </Skeleton>
  );
}

export function ProfileSkeleton() {
  const palette = useShimmerPalette();
  return (
    <Skeleton style={styles.profile}>
      {/* Cover banner + overlapping avatar */}
      <View style={[styles.profileHeroCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <SkeletonBlock width="100%" height={124} radius={radii.md} />
        <View style={styles.profileAvatarWrap}>
          <View style={[styles.profileAvatarRing, { backgroundColor: palette.surface }]}>
            <SkeletonBlock width={84} height={84} radius={42} />
          </View>
        </View>
        <View style={styles.profileIdentity}>
          <SkeletonBlock width="48%" height={18} radius={7} />
          <SkeletonBlock width="34%" height={12} radius={6} style={{ marginTop: 8 }} />
          <SkeletonBlock width="76%" height={11} radius={5} style={{ marginTop: 10 }} />
        </View>

        {/* Action pills */}
        <View style={styles.profileActions}>
          <SkeletonBlock width="46%" height={36} radius={18} />
          <SkeletonBlock width="46%" height={36} radius={18} />
        </View>
      </View>

      {/* 3-stat strip */}
      <View style={[styles.statsStrip, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        {Array.from({ length: 3 }, (_, index) => (
          <View key={index} style={styles.statCell}>
            <SkeletonBlock width={38} height={20} radius={6} />
            <SkeletonBlock width={54} height={10} radius={5} style={{ marginTop: 6 }} />
          </View>
        ))}
      </View>

      {/* Info cards */}
      {Array.from({ length: 2 }, (_, index) => (
        <View
          key={index}
          style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}
        >
          <SkeletonBlock width="42%" height={14} radius={6} />
          <SkeletonBlock width="88%" height={11} radius={5} style={{ marginTop: 12 }} />
          <SkeletonBlock width="66%" height={11} radius={5} style={{ marginTop: 8 }} />
        </View>
      ))}
    </Skeleton>
  );
}

export function DetailSkeleton() {
  const palette = useShimmerPalette();
  return (
    <Skeleton style={styles.page}>
      <SkeletonBlock width="100%" height={164} radius={radii.lg} />
      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border, marginTop: 12 }]}>
        <SkeletonBlock width="66%" height={18} radius={7} />
        <SkeletonBlock width="42%" height={12} radius={6} style={{ marginTop: 8 }} />
        <View style={[styles.chipRow, { marginTop: 12, marginBottom: 0 }]}>
          <SkeletonBlock width={72} height={24} radius={12} />
          <SkeletonBlock width={86} height={24} radius={12} />
        </View>
      </View>
      <View style={[styles.statsStrip, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        {Array.from({ length: 3 }, (_, index) => (
          <View key={index} style={styles.statCell}>
            <SkeletonBlock width={36} height={18} radius={6} />
            <SkeletonBlock width={48} height={10} radius={5} style={{ marginTop: 6 }} />
          </View>
        ))}
      </View>
      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <SkeletonBlock width="40%" height={14} radius={6} />
        <SkeletonBlock width="94%" height={11} radius={5} style={{ marginTop: 12 }} />
        <SkeletonBlock width="84%" height={11} radius={5} style={{ marginTop: 8 }} />
        <SkeletonBlock width="62%" height={11} radius={5} style={{ marginTop: 8 }} />
      </View>
    </Skeleton>
  );
}

export function CardGridSkeleton({ cards = 4 }: { cards?: number }) {
  const palette = useShimmerPalette();
  const rows = Math.ceil(cards / 2);
  return (
    <Skeleton style={styles.page}>
      {Array.from({ length: rows }, (_, rowIndex) => (
        <View key={rowIndex} style={styles.gridRow}>
          {[0, 1].map((col) => {
            const idx = rowIndex * 2 + col;
            if (idx >= cards) return <View key={col} style={styles.gridSpacer} />;
            return (
              <View key={col} style={[styles.gridCard, { backgroundColor: palette.surface, borderColor: palette.border }]}>
                <SkeletonBlock width="100%" height={84} radius={radii.sm} />
                <SkeletonBlock width="74%" height={13} radius={6} style={{ marginTop: 10 }} />
                <SkeletonBlock width="48%" height={10} radius={5} style={{ marginTop: 6 }} />
              </View>
            );
          })}
        </View>
      ))}
    </Skeleton>
  );
}

export function FormSkeleton({ rows = 5 }: { rows?: number }) {
  const palette = useShimmerPalette();
  return (
    <Skeleton style={styles.form}>
      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        {Array.from({ length: rows }, (_, index) => (
          <View key={index}>
            <SkeletonBlock width={index % 2 === 0 ? '30%' : '38%'} height={11} radius={5} />
            <SkeletonBlock width="100%" height={44} radius={radii.sm} style={{ marginTop: 8, marginBottom: index === rows - 1 ? 0 : 16 }} />
          </View>
        ))}
      </View>
      <SkeletonBlock width="100%" height={46} radius={radii.md} style={{ marginTop: 12 }} />
    </Skeleton>
  );
}

const styles = StyleSheet.create({
  block: {
    overflow: 'hidden',
  },
  page: {
    padding: 16,
  },
  list: {
    padding: 16,
    gap: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  rowInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  rowCopy: {
    flex: 1,
  },
  card: {
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
    marginBottom: 12,
  },
  matchVsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    marginTop: 16,
  },
  teamCol: {
    alignItems: 'center',
  },
  chipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
    overflow: 'hidden',
  },
  postFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingTop: 12,
  },
  gridRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 12,
  },
  gridCard: {
    flex: 1,
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
  },
  gridSpacer: {
    flex: 1,
  },
  profile: {
    padding: 16,
  },
  profileHeroCard: {
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    marginBottom: 12,
    overflow: 'hidden',
  },
  profileAvatarWrap: {
    alignItems: 'center',
    marginTop: -46,
  },
  profileAvatarRing: {
    padding: 4,
    borderRadius: 48,
  },
  profileIdentity: {
    alignItems: 'center',
    marginTop: 10,
  },
  profileActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 16,
  },
  statsStrip: {
    flexDirection: 'row',
    borderRadius: radii.md,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 14,
    marginBottom: 12,
  },
  statCell: {
    flex: 1,
    alignItems: 'center',
  },
  form: {
    padding: 16,
  },
});

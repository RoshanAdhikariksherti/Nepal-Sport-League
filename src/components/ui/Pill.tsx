import { forwardRef } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme/theme-context';

export type PillVariant =
  | 'default'
  | 'warn'
  | 'danger'
  | 'info'
  | 'muted'
  | 'live'
  | 'success';

type PillProps = {
  label: string;
  variant?: PillVariant;
  icon?: keyof typeof import('@expo/vector-icons').Ionicons.glyphMap;
  style?: StyleProp<ViewStyle>;
};

/**
 * Pill badge matching the demo's `.pill`. The `live` variant includes a
 * pulsing dot.
 */
export const Pill = forwardRef<View, PillProps>(function Pill(
  { label, variant = 'default', icon, style },
  ref,
) {
  const { colors, radii } = useTheme();

  const palette = (() => {
    switch (variant) {
      case 'default':
        return { bg: colors.primaryLight, fg: colors.primary };
      case 'warn':
        return { bg: colors.warningSoft, fg: colors.warning };
      case 'danger':
        return { bg: colors.dangerSoft, fg: colors.danger };
      case 'info':
        return { bg: colors.infoSoft, fg: colors.info };
      case 'muted':
        return { bg: colors.surface3 ?? colors.surfaceMuted, fg: colors.textSecondary };
      case 'live':
        return { bg: colors.dangerSoft, fg: colors.live };
      case 'success':
        return { bg: colors.successSoft, fg: colors.success };
    }
  })();

  return (
    <View
      ref={ref}
      style={[
        styles.pill,
        { backgroundColor: palette.bg, borderRadius: radii.pill },
        style,
      ]}
    >
      {variant === 'live' ? (
        <View style={[styles.pulseDot, { backgroundColor: colors.live }]} />
      ) : null}
      {icon ? (
        <View style={styles.iconWrap}>
          <Text style={{ fontSize: 10, color: palette.fg }}>{/* icon placeholder */}</Text>
        </View>
      ) : null}
      <Text
        numberOfLines={1}
        style={[styles.text, { color: palette.fg }]}
      >
        {label}
      </Text>
    </View>
  );
});

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  text: {
    fontSize: 10.5,
    fontWeight: '800',
    lineHeight: 13,
  },
  pulseDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  iconWrap: {
    width: 12,
    height: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

import { forwardRef } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';

import { useTheme } from '@/theme/theme-context';

export type StatusTone = 'success' | 'danger' | 'warn' | 'live' | 'info' | 'muted';

type StatusPillProps = {
  label: string;
  tone?: StatusTone;
  icon?: keyof typeof Ionicons.glyphMap;
  style?: StyleProp<ViewStyle>;
};

/**
 * Semantic status badge for match results / live states. Backgrounds use the
 * theme's translucent `*Soft` tokens (never raw hex) so the pill reads correctly
 * in BOTH light and dark themes. The `live` tone renders a pulsing dot.
 */
export const StatusPill = forwardRef<View, StatusPillProps>(function StatusPill(
  { label, tone = 'muted', icon, style },
  ref,
) {
  const { colors, radii } = useTheme();

  const palette: { bg: string; fg: string } = (() => {
    switch (tone) {
      case 'success':
        return { bg: colors.successSoft, fg: colors.success };
      case 'danger':
        return { bg: colors.dangerSoft, fg: colors.danger };
      case 'warn':
        return { bg: colors.warningSoft, fg: colors.warning };
      case 'live':
        return { bg: colors.dangerSoft, fg: colors.live };
      case 'info':
        return { bg: colors.infoSoft, fg: colors.info };
      case 'muted':
        return { bg: colors.surface3 ?? colors.surfaceMuted, fg: colors.textSecondary };
    }
  })();

  return (
    <View
      ref={ref}
      accessibilityRole="text"
      accessibilityLabel={label}
      style={[styles.pill, { backgroundColor: palette.bg, borderRadius: radii.pill }, style]}
    >
      {tone === 'live' ? <View style={[styles.dot, { backgroundColor: colors.live }]} /> : null}
      {icon ? <Ionicons name={icon} size={12} color={palette.fg} /> : null}
      <Text numberOfLines={1} style={[styles.text, { color: palette.fg }]}>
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
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
});

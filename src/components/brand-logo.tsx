/**
 * Brand logo mark for the NSL app.
 *
 * Renders the NSL logo PNG on top of a subtle themed glow so it reads well on
 * every theme (light and dark). All auth and entry screens use this instead of
 * a raw Ionicon so the real brand mark is shown consistently.
 */
import { Image, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/theme/theme-context';

const LOGO_SOURCE = require('@/assets/images/nsl-logo.png');

type BrandLogoProps = {
  /** Logo edge length in dp. */
  size?: number;
  /** Extra space below the mark. */
  marginBottom?: number;
  /** Optional caption under the logo. */
  caption?: string;
};

export function BrandLogo({ size = 96, marginBottom = 16, caption }: BrandLogoProps) {
  const { colors } = useTheme();

  return (
    <View style={[styles.wrap, { marginBottom }]}>
      <View style={styles.mark}>
        <View style={[styles.glow, { backgroundColor: colors.glow, borderRadius: size / 2 }]} />
        <Image
          source={LOGO_SOURCE}
          style={{ width: size, height: size }}
          resizeMode="contain"
          accessibilityLabel="Nepal Sport League logo"
        />
      </View>
      {caption ? <Text style={[styles.caption, { color: colors.cardText }]}>{caption}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    gap: 10,
  },
  mark: {
    position: 'relative',
  },
  glow: {
    position: 'absolute',
    width: '100%',
    height: '100%',
    opacity: 0.5,
  },
  caption: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
});

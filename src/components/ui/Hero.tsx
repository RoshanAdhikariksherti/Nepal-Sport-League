import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme/theme-context';

type HeroProps = {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
};

/**
 * Hero banner matching the demo's `.hero` — a gradient card with decorative
 * elements and light text.
 */
export function Hero({ eyebrow, title, subtitle, actions, style }: HeroProps) {
  const { colors, radii } = useTheme();

  return (
    <View style={[styles.heroWrap, style]}>
      <LinearGradient
        colors={[colors.brand900, colors.brand600, colors.brand500]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[styles.hero, { borderRadius: radii.xl }]}
      >
        {eyebrow ? (
          <Text style={{ color: colors.textAccent, fontSize: 10.5, fontWeight: '800', letterSpacing: 1.6, textTransform: 'uppercase' }}>
            {eyebrow}
          </Text>
        ) : null}
        {title ? (
          <Text style={{ color: colors.cardText, fontSize: 34, fontWeight: '800', letterSpacing: -0.5, marginVertical: 12, maxWidth: 320 }}>
            {title}
          </Text>
        ) : null}
        {subtitle ? (
          <Text style={{ color: colors.textSecondary, fontSize: 14, lineHeight: 24, maxWidth: 520 }}>
            {subtitle}
          </Text>
        ) : null}
        {actions ? <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>{actions}</View> : null}
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  heroWrap: {},
  hero: { padding: 32, position: 'relative', overflow: 'hidden' },
});

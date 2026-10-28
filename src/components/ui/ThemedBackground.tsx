import { LinearGradient } from 'expo-linear-gradient';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme/theme-context';

type ThemedBackgroundProps = {
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
};

/**
 * Full-bleed themed gradient background. Colors come from the active theme's
 * gradientStart/Mid/End tokens, so switching themes re-renders the gradient.
 * A solid background layer sits underneath as fallback (e.g. while the
 * gradient renders or if it ever fails).
 */
export function ThemedBackground({ children, style }: ThemedBackgroundProps) {
  const { colors } = useTheme();

  return (
    <View style={[styles.root, { backgroundColor: colors.gradientStart }, style]}>
      <LinearGradient
        colors={[colors.gradientStart, colors.gradientMid, colors.gradientEnd]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
